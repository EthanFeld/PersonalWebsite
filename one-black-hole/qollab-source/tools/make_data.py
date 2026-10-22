"""
Build the shipped data for One Black Hole (Qollab keeps nothing between runs, so everything the page shows before
or without a live job comes from these files).

  data/exact.js   EXACT: pre-registered predictions for the same circuits the page runs
                   - page.ideal / page.control: exact statevector S2(R_k), I2(N:R_k), information map, k = 1..6
                   - page['forte-1'|'aria-1']: exact density matrices with IonQ's documented legacy depolarizing rates
                     on the Qollab-portable circuits (local prediction; Forte-class models are more complex)
                   - decoder[D][model]: P_EPR, fidelity, Bloch vectors for D = {1}, {1,2}, {1,2,3}, {6}
                   - environment[haze|fog]: the 19-qubit dilation of Chapter 4b (exact)
  data/runs.js    RUNS: measured datasets per backend. Pooled from banks_raw/blackhole_run_<model>_<seed>.json
                   (files downloaded from Qollab runs: press Run on each IonQ simulator, keep the sendFile download),
                   otherwise one local stand-in run (Aer with the same legacy rates), labelled as such.

Run from the project folder:  python tools/make_data.py        (about 20 minutes, mostly the noisy 13-qubit decoder)
"""
import glob, itertools, json, os, sys, time
import numpy as np
sys.path.insert(0, "."); sys.path.insert(0, "tools")
import blackhole.core as bh
import qollab_local as Q
from qiskit import QuantumCircuit, transpile
from qiskit.circuit.library import UnitaryGate
from qiskit.quantum_info import DensityMatrix, Statevector, partial_trace
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel, depolarizing_error

MODELS = ["forte-1", "aria-1"]
plan = bh.scrambler_layers()


def noise_model(model):
    p2, p1 = Q.IONQ_RATES[model]; nm = NoiseModel()
    nm.add_all_qubit_quantum_error(depolarizing_error(p2, 2), ["cx", "rxx", "ryy", "rzz"])
    nm.add_all_qubit_quantum_error(depolarizing_error(p1, 1), ["rx", "ry", "h", "x", "sx", "s", "sdg"])
    return nm


def s2(rho, sub, n=7):
    r = partial_trace(rho, [q for q in range(n) if q not in sub]).data
    return float(-np.log2(np.real(np.trace(r @ r))))


def page_table(rho_of_k):
    out = {}
    for k in range(1, 7):
        rho = rho_of_k(k); R = bh.radiation(k); comp = [q for q in range(7) if q not in R]; SN = s2(rho, [0])
        info = {}
        for r in range(1, len(R) + 1):
            for S in itertools.combinations(sorted(R), r):
                info["".join(map(str, S))] = SN + s2(rho, list(S)) - s2(rho, [0] + list(S))
        out[str(k)] = dict(S2_R=s2(rho, R), I2=SN + s2(rho, R) - s2(rho, [0] + R), S2_N=SN,
                           global_purity=float(np.real(np.trace(rho.data @ rho.data))), gap=s2(rho, R) - s2(rho, comp), info=info)
    return out


def portable(k, scramble=True):
    return transpile(bh.evaporation_circuit(k, plan, scramble), basis_gates=bh.PORTABLE_BASIS, optimization_level=3, seed_transpiler=1)


def noisy_rho(k, model):
    qc = portable(k); qc.save_density_matrix()
    return DensityMatrix(AerSimulator(method="density_matrix", noise_model=noise_model(model)).run(qc).result().data()["density_matrix"])


def decoder_exact(D):
    """Ideal decoder statistics from the 13-qubit statevector (no sampling)."""
    base = bh._portable(bh.decoder_base(plan), level=3); res = {}
    for st, basis, qc in bh.decoder_circuits(D, base):
        body = qc.remove_final_measurements(inplace=False)
        p = Statevector(body).probabilities_dict()
        qubits = [q for d in D for q in (d - 1, 5 + d)] + [12]
        counts = {}
        for key, pr in p.items():
            bits = key[::-1]; out = "".join(bits[q] for q in qubits)[::-1]
            counts[out] = counts.get(out, 0) + pr
        res[(st, basis)] = counts
    return bh.decoder_analysis(res, D)


def decoder_noisy(D, model, shots=2000):
    base = bh._portable(bh.decoder_base(plan), level=3); dec = bh.decoder_circuits(D, base)
    sim = AerSimulator(noise_model=noise_model(model), max_parallel_experiments=0)
    r = sim.run([c for *_, c in dec], shots=shots, seed_simulator=11).result()
    return bh.decoder_analysis({(st, b): r.get_counts(i) for i, (st, b, _) in enumerate(dec)}, D)


def environment(thetas=(("haze", 0.219), ("fog", 0.357))):
    """Chapter 4b: after each step a random black-hole qubit leaks to a fresh environment qubit E_j by exp(-i theta SWAP);
    E_j starts Bell-paired with a purifier P_j, so the leak is exactly depolarizing. 19 qubits, pure overall."""
    nq = 19; env = list(range(7, 13)); pur = list(range(13, 19))
    swap = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], complex)
    def s2v(psi, sub):
        sub = list(sub); rest = [q for q in range(nq) if q not in sub]
        if len(sub) > len(rest): sub, rest = rest, sub
        ax = [nq - 1 - q for q in sub] + [nq - 1 - q for q in rest]
        M = np.transpose(psi, ax).reshape(2 ** len(sub), -1); rho = M @ M.conj().T
        return float(-np.log2(np.real(np.sum(np.abs(rho) ** 2))))
    out = {}
    for name, th in thetas:
        rows = {}
        for k in range(1, 7):
            qc = QuantumCircuit(nq); qc.h(0); qc.cx(0, 1); left = list(bh.BH0); rr = np.random.default_rng(11)
            for j in range(6): qc.h(pur[j]); qc.cx(pur[j], env[j])
            for j, step in enumerate(plan[:k]):
                for layer in step:
                    for a, b, U in layer: qc.append(UnitaryGate(U), [a, b])
                qc.append(UnitaryGate(np.cos(th) * np.eye(4) - 1j * np.sin(th) * swap), [int(rr.choice(left)), env[j]]); left = left[:-1]
            psi = Statevector(qc).data.reshape([2] * nq); R = bh.radiation(k); E = env[:k] + pur[:k]; SN = s2v(psi, [0])
            rows[str(k)] = dict(S2_R=s2v(psi, R), S2_RE=s2v(psi, R + E), S2_E=s2v(psi, E),
                                I2_NR=SN + s2v(psi, R) - s2v(psi, [0] + R), I2_NE=SN + s2v(psi, E) - s2v(psi, [0] + E))
        out[name] = dict(theta=th, rows=rows)
        print("environment", name, {k: round(v["I2_NE"], 3) for k, v in rows.items()}, flush=True)
    return out


def pooled_runs():
    runs = {}
    for model in ["builtin"] + MODELS:
        files = sorted(glob.glob(f"banks_raw/blackhole_run_{model}_*.json"))
        if files:
            raw = dict(D=[1, 2], page={}, decoder={})
            for f in files:
                r = json.load(open(f))["raw"]
                for k, lst in r["page"].items(): raw["page"].setdefault(k, []).extend(lst)
                for key, c in r["decoder"].items():
                    d = raw["decoder"].setdefault(key, {})
                    for b, n in c.items(): d[b] = d.get(b, 0) + n
            res = bh.analyze(raw); src = f"Qollab {'built-in simulator' if model == 'builtin' else 'IonQ ' + model + ' remote simulator'}, {len(files)} run(s) pooled"
        else:
            kind = "builtin" if model == "builtin" else f"ionq-{model}"
            res = json.loads(bh.live_job(Q.make_backend(kind), 50, 200, 400, seed=7))
            src = "built-in simulator (local run)" if model == "builtin" else f"local stand-in: Aer with IonQ's documented {model} rates"
        runs[model] = dict(page=res["page"], decoder=res["decoder"], source=src)
        print("runs", model, src, flush=True)
    return runs


if __name__ == "__main__":
    t0 = time.time(); os.makedirs("data", exist_ok=True)
    ideal = page_table(lambda k: DensityMatrix(Statevector(portable(k))))
    control = page_table(lambda k: DensityMatrix(Statevector(portable(k, scramble=False))))
    exact = dict(page=dict(ideal=ideal, control=control), decoder={}, environment=None,
                 meta=dict(rates={m: Q.IONQ_RATES[m] for m in MODELS}, seed=7,
                           two_qubit_gates={str(k): int(sum(v for g, v in portable(k).count_ops().items() if g in ("cx", "rxx", "ryy", "rzz"))) for k in range(1, 7)}))
    print("ideal", {k: (round(v["S2_R"], 2), round(v["I2"], 2)) for k, v in ideal.items()}, flush=True)
    for m in MODELS:
        exact["page"][m] = page_table(lambda k: noisy_rho(k, m))
        print(m, {k: (round(v["S2_R"], 2), round(v["I2"], 2), round(v["global_purity"], 2)) for k, v in exact["page"][m].items()}, flush=True)
    for D in [(1,), (1, 2), (1, 2, 3), (6,)]:
        key = ",".join(map(str, D)); exact["decoder"][key] = {"ideal": decoder_exact(D)}
        for m in MODELS:
            exact["decoder"][key][m] = decoder_noisy(D, m, shots=2000 if D == (1, 2) else 600)   # trajectories: ~7 ms/shot
        print("decoder", key, {m: (round(v["p_epr"], 3), round(v["fidelity"], 3)) for m, v in exact["decoder"][key].items()}, flush=True)
    exact["environment"] = environment()
    with open("data/exact.js", "w") as f:
        f.write("// Generated by tools/make_data.py: pre-registered predictions for the circuits this page runs.\n")
        f.write("export const EXACT = " + json.dumps(exact, separators=(",", ":")) + ";\n")
    runs = pooled_runs()
    with open("data/runs.js", "w") as f:
        f.write("// Generated by tools/make_data.py: measured datasets; RUNS[model].source says where each came from.\n")
        f.write("export const RUNS = " + json.dumps(runs, separators=(",", ":")) + ";\n")
    print("done in %.0f s" % (time.time() - t0), os.path.getsize("data/exact.js"), os.path.getsize("data/runs.js"))
