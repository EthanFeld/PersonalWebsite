"""
One Black Hole: quantum core, called from main.js as `import * as bh from 'blackhole.core'`.

One fixed random scrambler (seed 7) runs through every chapter:
  * Chapter 1, the decoder: Yoshida-Kitaev probabilistic decoder on that scrambler (13 qubits).
  * Chapters 2-3, evaporation: 7 qubits, qubit 0 = reference N Bell-paired with qubit 1 = the diary; qubits 1..6 are
    the black hole; after step k the radiation is qubits 6, 5, ..., 7-k. Randomized measurements give every
    subsystem's Renyi-2 purity from one dataset per step.

Qollab rules followed here: every circuit of a Run goes into ONE backend.run call (IonQ's remote simulators accept one
job per code run); circuits are transpiled to a gate set both the built-in simulator and IonQ's QIS accept; every
function the page calls returns a JSON string; the raw run is handed back through sendFile so IonQ runs can be banked.
"""
import itertools
import json
import numpy as np
from qiskit import QuantumCircuit, transpile
from qiskit.circuit.library import UnitaryGate
from qiskit.quantum_info import random_unitary

PORTABLE_BASIS = ["rx", "ry", "rz", "rxx", "ryy", "rzz", "cx", "h", "x", "sx", "s", "sdg"]
N_QUBITS, BH0 = 7, list(range(1, 7))
STATES = ["+z", "-z", "+x", "-x", "+y", "-y"]                     # the diary's six cardinal states
AXIS = {"+z": (0, 0, 1), "-z": (0, 0, -1), "+x": (1, 0, 0), "-x": (-1, 0, 0), "+y": (0, 1, 0), "-y": (0, -1, 0)}


# ---------------------------------------------------------------- the scrambler (same unitaries everywhere)
def scrambler_layers(steps=6, layers_per_step=2, seed=7):
    rng = np.random.default_rng(seed); plan = []; bh = list(BH0)
    for _ in range(steps):
        step = []
        for _ in range(layers_per_step):
            order = rng.permutation(bh)
            step.append([(int(order[i]), int(order[i + 1]), random_unitary(4, seed=int(rng.integers(1 << 30))).data)
                         for i in range(0, len(order) - 1, 2)])
        plan.append(step); bh = bh[:-1]                            # emit the highest-index qubit
    return plan


def radiation(k):
    return [7 - j for j in range(1, k + 1)]                        # qubits 6, 5, ... in emission order


def evaporation_circuit(k, plan, scramble=True):
    qc = QuantumCircuit(N_QUBITS); qc.h(0); qc.cx(0, 1)
    if scramble:                                                   # scramble=False: the non-scrambling control
        for step in plan[:k]:
            for layer in step:
                for a, b, U in layer:
                    qc.append(UnitaryGate(U), [a, b])
    return qc


def _portable(qc, level=1):
    return transpile(qc, basis_gates=PORTABLE_BASIS, optimization_level=level, seed_transpiler=1)


def page_circuits(ks, n_unitaries, seed, plan=None, scramble=True):
    """Randomized-measurement circuits: Haar single-qubit rotations (Rz then Ry; a final Rz would not change Z readout)."""
    plan = plan or scrambler_layers(); rng = np.random.default_rng(seed); out = []
    for k in ks:
        base = _portable(evaporation_circuit(k, plan, scramble), level=3)
        for u in range(n_unitaries):
            m = base.copy(); m.name = f"page-k{k}-u{u}"
            for q in range(N_QUBITS):
                m.rz(float(rng.uniform(0, 2 * np.pi)), q); m.ry(float(np.arccos(1 - 2 * rng.uniform())), q)
            m.measure_all()
            out.append((k, m))
    return out


# ---------------------------------------------------------------- randomized-measurement estimators
def _marginal(counts, subset, n=N_QUBITS):
    """Counts as a tensor over the bits of `subset` (axis j <-> subset[j])."""
    t = np.zeros([2] * len(subset))
    for key, c in counts.items():
        bits = key.replace(" ", "")[::-1]
        t[tuple(int(bits[q]) for q in subset)] += c
    return t


_F = np.array([[1.0, -0.5], [-0.5, 1.0]])                        # (-2)^(-Hamming) factorizes over qubits


def purity(counts, subset):
    """Brydges et al. estimator, Tr rho_A^2 = 2^|A| / (M(M-1)) * sum_{i != j} (-2)^(-D_A(s_i, s_j)), from counts."""
    t = _marginal(counts, subset); M = t.sum(); g = t
    for ax in range(len(subset)):
        g = np.moveaxis(np.tensordot(_F, g, axes=(1, ax)), 0, ax)
    return float(2 ** len(subset) * ((t * g).sum() - M) / (M * (M - 1)))


def page_analysis(per_k, n_boot=200, seed=0):
    """per_k: {k: [counts per unitary]}. Returns S2, I2 with bootstrap errors, purity witnesses and the information map."""
    rng = np.random.default_rng(seed); out = {}
    for k, runs in per_k.items():
        R = radiation(k); comp = [q for q in range(N_QUBITS) if q not in R]
        subsets = {"N": [0], "R": R, "NR": [0] + R, "comp": comp, "all": list(range(N_QUBITS))}
        for r in range(1, len(R) + 1):
            for S in itertools.combinations(sorted(R), r):
                subsets[f"S{''.join(map(str, S))}"] = list(S); subsets[f"NS{''.join(map(str, S))}"] = [0] + list(S)
        P = {name: np.array([purity(c, sub) for c in runs]) for name, sub in subsets.items()}
        s2 = lambda p: float(-np.log2(max(p, 1e-3)))
        def est(idx):
            m = {n: p[idx].mean() for n, p in P.items()}
            return s2(m["R"]), s2(m["N"]) + s2(m["R"]) - s2(m["NR"])
        S_R, I_NR = est(np.arange(len(runs)))
        boot = np.array([est(rng.integers(0, len(runs), len(runs))) for _ in range(n_boot)])
        m = {n: p.mean() for n, p in P.items()}
        info = {}
        for name in P:
            if name.startswith("S"):
                info[name[1:]] = s2(m["N"]) + s2(m[name]) - s2(m["N" + name])
        out[str(k)] = dict(S2_R=S_R, I2=I_NR, S2_R_err=float(boot[:, 0].std()), I2_err=float(boot[:, 1].std()),
                           S2_N=s2(m["N"]), global_purity=float(m["all"]), gap=s2(m["R"]) - s2(m["comp"]),
                           info=info, n_unitaries=len(runs))
    return out


# ---------------------------------------------------------------- Chapter 1: Yoshida-Kitaev decoder (13 qubits)
def decoder_base(plan=None):
    """u0..u5 = qubits 0..5 (black-hole qubits 1..6), Bob's u'0..u'5 = 6..11, Bob's reference R' = 12.
    u1..u5 start maximally entangled with u'1..u'5 (an old black hole); u'0 is Bell-paired with R'."""
    plan = plan or scrambler_layers(); qc = QuantumCircuit(13)
    for j in range(1, 6):
        qc.h(j); qc.cx(j, 6 + j)
    qc.h(6); qc.cx(6, 12)
    for step in plan:
        for layer in step:
            for a, b, U in layer:
                qc.append(UnitaryGate(U), [a - 1, b - 1])            # U on the black hole
                qc.append(UnitaryGate(U.conj()), [5 + a, 5 + b])     # U* on Bob's copy
    return qc


def _prep(state):
    qc = QuantumCircuit(13)
    if state == "-z": qc.x(0)
    if state in ("+x", "-x", "+y", "-y"):
        if state in ("-x",): qc.x(0)
        qc.h(0)
        if state == "+y": qc.s(0)
        if state == "-y": qc.sdg(0)
    return qc


def decoder_circuits(D=(1, 2), base=None):
    """6 diary states x 3 readout bases on R'. Bell-measure (u_d, u'_d) for d in D; keep shots where all read 00."""
    base = base if base is not None else _portable(decoder_base(), level=3); out = []
    for st in STATES:
        for basis in "xyz":
            qc = QuantumCircuit(13, 2 * len(D) + 1, name=f"dec-{st}-{basis}")
            qc.compose(_prep(st), inplace=True); qc.compose(base, inplace=True)
            for d in D:
                qc.cx(d - 1, 5 + d); qc.h(d - 1)
            if basis == "x": qc.h(12)
            if basis == "y": qc.sdg(12); qc.h(12)
            for j, d in enumerate(D):                                  # all measurements last: simulators can sample
                qc.measure(d - 1, 2 * j); qc.measure(5 + d, 2 * j + 1)
            qc.measure(12, 2 * len(D))
            out.append((st, basis, qc))
    return out


def decoder_analysis(results, D):
    """results: {(state, basis): counts}. Bloch vectors of R' after post-selection, P_EPR and fidelity per state."""
    nb = 2 * len(D); per = {}
    for st in STATES:
        r = []; acc = []
        for basis in "xyz":
            kept = e = tot = 0
            for key, c in results[(st, basis)].items():
                bits = key.replace(" ", "")[::-1]; tot += c
                if bits[:nb] == "0" * nb:
                    kept += c; e += c * (1 if bits[nb] == "0" else -1)
            r.append(e / kept if kept else 0.0); acc.append(kept / tot)
        f = 0.5 * (1 + float(np.dot(r, AXIS[st])))
        per[st] = dict(bloch=r, fidelity=f, p_epr=float(np.mean(acc)))
    F = float(np.mean([v["fidelity"] for v in per.values()])); P = float(np.mean([v["p_epr"] for v in per.values()]))
    return dict(D=list(D), states=per, fidelity=F, p_epr=P)


# ---------------------------------------------------------------- the one job of a Run
def _info(backend):
    name = str(getattr(backend, "name", "backend"))
    nm = getattr(getattr(backend, "options", None), "noise_model", None)
    ionq = "ionq" in name.lower()
    label = f"IonQ {nm} noise-model simulator" if ionq else ("Built-in simulator (ideal)" if "basic" in name.lower() else name)
    return dict(name=name, noise_model=str(nm) if nm else None, ionq=ionq, label=label,
                weather={"aria-1": "aria-1", "aria-2": "aria-1", "forte-1": "forte-1", "forte-enterprise-1": "forte-1"}.get(str(nm), "ideal"))


def backend_info(backend):
    return json.dumps(_info(backend))


def plan_size(backend):
    """Live-run size: the spec's 50 unitaries x 200 shots on the built-in simulator; smaller on IonQ's remote
    simulators, which simulate noise once per shot (the shipped banks carry the full-precision IonQ runs)."""
    i = _info(backend)
    return json.dumps(dict(n_unitaries=20, page_shots=100, decoder_shots=200) if i["ionq"]
                      else dict(n_unitaries=50, page_shots=200, decoder_shots=400))


def analyze(raw):
    """raw: {"page": {k: [counts per unitary]}, "decoder": {"state|basis": counts}, "D": [...]} -> chapter results.
    Also used offline to pool several Qollab runs (concatenate the page lists, add the decoder counts)."""
    per_k = {int(k): v for k, v in raw["page"].items()}
    dres = {tuple(key.split("|")): c for key, c in raw["decoder"].items()}
    return dict(page=page_analysis(per_k), decoder=decoder_analysis(dres, tuple(raw["D"])))


def environment_check(model):
    """Recompute the 19-qubit environment chapter in Qollab's browser.

    This is an exact statevector calculation, not a backend measurement. Keeping it
    separate from live_job also preserves the IonQ one-job-per-Run limit.
    """
    from qiskit.quantum_info import Statevector

    theta = {"haze": 0.219, "fog": 0.357}.get(str(model))
    if theta is None:
        raise ValueError("model must be 'haze' or 'fog'")

    n = 19
    env = list(range(7, 13))
    purifier = list(range(13, 19))
    swap = np.array([[1, 0, 0, 0], [0, 0, 1, 0],
                     [0, 1, 0, 0], [0, 0, 0, 1]], dtype=complex)
    leak = UnitaryGate(np.cos(theta) * np.eye(4) - 1j * np.sin(theta) * swap)

    prep = QuantumCircuit(n)
    prep.h(0)
    prep.cx(0, 1)
    for e, p in zip(env, purifier):
        prep.h(p)
        prep.cx(p, e)
    state = Statevector.from_instruction(prep)

    def entropy(subset):
        subset = list(subset)
        other = [q for q in range(n) if q not in subset]
        if len(subset) > len(other):
            subset, other = other, subset
        axes = [n - 1 - q for q in subset + other]
        amplitudes = np.transpose(state.data.reshape([2] * n), axes).reshape(2 ** len(subset), -1)
        reduced = amplitudes @ amplitudes.conj().T
        return float(-np.log2(max(np.real(np.sum(np.abs(reduced) ** 2)), 1e-12)))

    rows = {}
    left = list(BH0)
    rng = np.random.default_rng(11)
    for j, layers in enumerate(scrambler_layers()):
        step = QuantumCircuit(n)
        for layer in layers:
            for a, b, unitary in layer:
                step.append(UnitaryGate(unitary), [a, b])
        step.append(leak, [int(rng.choice(left)), env[j]])
        state = state.evolve(step)
        left = left[:-1]
        k = j + 1
        if k not in (2, 4, 6):
            continue
        radiation_qubits = radiation(k)
        environment_qubits = env[:k] + purifier[:k]
        sn = entropy([0])
        sr = entropy(radiation_qubits)
        se = entropy(environment_qubits)
        rows[str(k)] = dict(
            S2_R=sr,
            S2_RE=entropy(radiation_qubits + environment_qubits),
            S2_E=se,
            I2_NR=sn + sr - entropy([0] + radiation_qubits),
            I2_NE=sn + se - entropy([0] + environment_qubits),
        )
    return json.dumps(dict(model=model, theta=theta, method="exact in-browser 19-qubit statevector", rows=rows))


def environment_sampled(model, n_unitaries=50, shots=200, seed=2026):
    """Finite-shot randomized measurements of the explicit 19-qubit environment.

    A Qiskit statevector prepares the same pure circuit as environment_check.
    Each seven-qubit reduced state is rotated in random local bases and sampled
    with a multinomial draw. This avoids running many expensive 19-qubit
    circuits on the browser's built-in backend and makes no backend.run call.
    """
    from qiskit.quantum_info import Statevector

    theta = {"haze": 0.219, "fog": 0.357}.get(str(model))
    if theta is None:
        raise ValueError("model must be 'haze' or 'fog'")
    n_unitaries, shots, seed = int(n_unitaries), int(shots), int(seed)
    if n_unitaries < 2 or shots < 2:
        raise ValueError("use at least two random settings and two shots")

    n = 19
    env, purifier = list(range(7, 13)), list(range(13, 19))
    swap = np.array([[1, 0, 0, 0], [0, 0, 1, 0],
                     [0, 1, 0, 0], [0, 0, 0, 1]], dtype=complex)
    leak = UnitaryGate(np.cos(theta) * np.eye(4) - 1j * np.sin(theta) * swap)
    prep = QuantumCircuit(n)
    prep.h(0)
    prep.cx(0, 1)
    for e, p in zip(env, purifier):
        prep.h(p)
        prep.cx(p, e)
    state = Statevector.from_instruction(prep)

    rng = np.random.default_rng(seed)
    leak_rng = np.random.default_rng(11)
    left = list(BH0)
    layouts, raw = {}, {}
    for j, layers in enumerate(scrambler_layers()):
        step = QuantumCircuit(n)
        for layer in layers:
            for a, b, unitary in layer:
                step.append(UnitaryGate(unitary), [a, b])
        step.append(leak, [int(leak_rng.choice(left)), env[j]])
        state = state.evolve(step)
        left = left[:-1]
        k = j + 1
        if k not in (2, 4, 6):
            continue
        radiation_qubits = radiation(k)
        environment_qubits = env[:k] + purifier[:k]
        active = set(range(7)) | set(environment_qubits)
        cuts = {"N": [0], "R": radiation_qubits, "NR": [0] + radiation_qubits,
                "E": environment_qubits, "NE": [0] + environment_qubits,
                "RE": radiation_qubits + environment_qubits}
        if k >= 4:
            for name in ("E", "NE", "RE"):
                cuts[name] = sorted(active - set(cuts[name]))
        readout = sorted(set(q for subset in cuts.values() for q in subset))
        if len(readout) > 7:
            raise AssertionError("environment readout exceeds seven qubits")
        layouts[k] = dict(cuts=cuts, readout=readout)
        axes = [n - 1 - q for q in readout] + [n - 1 - q for q in range(n) if q not in readout]
        amplitudes = np.transpose(state.data.reshape([2] * n), axes).reshape(2 ** len(readout), -1)
        reduced = amplitudes @ amplitudes.conj().T
        raw[str(k)] = []
        for _ in range(n_unitaries):
            rotations = []
            for _ in readout:
                phi = float(rng.uniform(0, 2 * np.pi))
                angle = float(np.arccos(1 - 2 * rng.uniform()))
                rz = np.diag([np.exp(-0.5j * phi), np.exp(0.5j * phi)])
                ry = np.array([[np.cos(angle / 2), -np.sin(angle / 2)],
                               [np.sin(angle / 2), np.cos(angle / 2)]])
                rotations.append(ry @ rz)
            rotation = rotations[0]
            for single in rotations[1:]:
                rotation = np.kron(rotation, single)
            rotated = rotation @ reduced @ rotation.conj().T
            probabilities = np.clip(np.real(np.diag(rotated)), 0, None)
            probabilities /= probabilities.sum()
            draw = rng.multinomial(shots, probabilities)
            raw[str(k)].append({format(i, f"0{len(readout)}b")[::-1]: int(c)
                                for i, c in enumerate(draw) if c})

    rows = {}
    for k in (2, 4, 6):
        layout = layouts[k]
        bit_of = {q: bit for bit, q in enumerate(layout["readout"])}
        purities = {name: np.array([purity(counts, [bit_of[q] for q in subset]) for counts in raw[str(k)]])
                    for name, subset in layout["cuts"].items()}

        def estimate(indices):
            p = {name: float(values[indices].mean()) for name, values in purities.items()}
            s = {name: float(-np.log2(max(value, 1e-3))) for name, value in p.items()}
            return np.array([s["R"], s["RE"], s["E"],
                             s["N"] + s["R"] - s["NR"],
                             s["N"] + s["E"] - s["NE"]])

        values = estimate(np.arange(n_unitaries))
        boot_rng = np.random.default_rng(seed + k)
        bootstrap = np.array([estimate(boot_rng.integers(0, n_unitaries, n_unitaries)) for _ in range(200)])
        names = ("S2_R", "S2_RE", "S2_E", "I2_NR", "I2_NE")
        rows[str(k)] = {name: float(value) for name, value in zip(names, values)}
        rows[str(k)].update({name + "_err": float(error) for name, error in zip(names, bootstrap.std(axis=0))})

    out = dict(model=model, theta=theta, method="in-browser 19-qubit statevector with finite-shot randomized measurements", seed=seed,
               n_unitaries=n_unitaries, shots=shots, circuits=3 * n_unitaries, total_shots=3 * n_unitaries * shots,
               rows=rows)
    try:
        from js import sendFile
        sendFile(f"blackhole_environment_sample_{model}_{seed}.json", "application/json", json.dumps(dict(out, raw=raw)))
    except Exception:
        pass
    return json.dumps(out)


def live_job(backend, n_unitaries=50, page_shots=200, decoder_shots=400, seed=2026):
    """Chapter 2-3 Page curve at k = 2, 4, 6 plus the Chapter 1 decoder with D = {1, 2}, all in ONE backend.run.
    One run call takes one shot count, so decoder circuits are repeated to reach decoder_shots (merged afterwards)."""
    plan = scrambler_layers(); ks = [2, 4, 6]; D = (1, 2)
    n_unitaries, shots, decoder_shots = int(n_unitaries), int(page_shots), int(decoder_shots)
    page = page_circuits(ks, n_unitaries, int(seed), plan)
    dec = decoder_circuits(D, _portable(decoder_base(plan), level=3))
    reps = max(1, round(decoder_shots / shots))
    circuits = [c for _, c in page] + [c for _, _, c in dec for _ in range(reps)]
    result = backend.run(circuits, shots=shots).result()
    raw = dict(D=list(D), page={str(k): [] for k in ks}, decoder={})
    for i, (k, _) in enumerate(page):
        raw["page"][str(k)].append(result.get_counts(i))
    i0 = len(page)
    for j, (st, basis, _) in enumerate(dec):
        merged = {}
        for r in range(reps):
            for key, c in result.get_counts(i0 + j * reps + r).items():
                merged[key] = merged.get(key, 0) + c
        raw["decoder"][f"{st}|{basis}"] = merged
    two_q = lambda c: int(sum(v for g, v in c.count_ops().items() if g in ("cx", "rxx", "ryy", "rzz")))
    out = dict(info=_info(backend), seed=int(seed), shots=dict(page=shots, decoder=shots * reps, unitaries=n_unitaries),
               two_qubit_gates=dict(page={str(k): two_q(page[ks.index(k) * n_unitaries][1]) for k in ks}, decoder=two_q(dec[0][2])),
               circuits=len(circuits), total_shots=len(circuits) * shots, **analyze(raw))
    text = json.dumps(out)
    try:                                   # hand back the raw counts too, so several IonQ runs can be pooled into the banks
        from js import sendFile
        sendFile(f"blackhole_run_{out['info']['noise_model'] or 'builtin'}_{int(seed)}.json", "application/json",
                 json.dumps(dict(out, raw=raw)))
    except Exception:
        pass
    return text
