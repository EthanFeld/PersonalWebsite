"""
Local stand-in for the Qollab runtime, for testing the starter projects before uploading them.

What it imitates (from Qollab's docs, October 2026):
  * `backend` is pre-created and injected; the Select QPU dialog decides which one.
      - "builtin": Qiskit's BasicSimulator (Qollab's ideal "Built-in simulator", 24 qubits).
      - "ionq-aria-1" / "ionq-forte-1" / ...: IonQ's remote noise-model simulators. Here: Qiskit Aer with the
        depolarizing rates IonQ documents for its legacy models (IonQ's parameter r maps directly to Aer's
        depolarizing_error(r)), named like qiskit-ionq's backend ("ionq_simulator", options.noise_model).
        Like Qollab, it allows ONE run() call per code run (a list of circuits in that call is fine), and it
        rejects gates outside IonQ's QIS gate set (so projects must transpile first).
  * Python projects: main.py runs top to bottom, then the runtime calls main(**run_settings) itself.
  * `from js import sendFile` is available; files land in ./qollab_out/.
  * matplotlib's plt.show() is redirected to an SVG file in ./qollab_out/.

Usage:
  python qollab_local.py python <project_dir> builtin [shots=1000]
  python qollab_local.py python <project_dir> ionq-aria-1 [shots=500]
"""
import importlib, json, os, sys, types

IONQ_RATES = {"aria-1": (0.0133, 0.0005), "aria-2": (0.01856, 0.00066), "forte-1": (0.00495, 0.00027),
              "forte-enterprise-1": (0.00495, 0.00027)}   # forte-enterprise-1: no published rates; forte-1 legacy used
IONQ_QIS = {"ccx", "ch", "cp", "crx", "cry", "crz", "csx", "cx", "cy", "cz", "h", "id", "mcphase", "mcx", "measure", "p",
            "reset", "rx", "rxx", "ry", "ryy", "rz", "rzz", "s", "sdg", "swap", "sx", "sxdg", "t", "tdg", "x", "y", "z",
            "barrier", "PauliEvolution"}
IONQ_QUBITS = {"aria-1": 25, "aria-2": 25, "forte-1": 29, "forte-enterprise-1": 29}


class _Opts:
    def __init__(self, noise_model):
        self.noise_model = noise_model; self.shots = 1024


class FakeIonQSimulator:
    """Aer-backed stand-in for Qollab's IonQ remote noise-model simulator."""
    def __init__(self, noise_model="aria-1"):
        from qiskit_aer import AerSimulator
        from qiskit_aer.noise import NoiseModel, depolarizing_error
        p2, p1 = IONQ_RATES[noise_model]
        nm = NoiseModel()
        nm.add_all_qubit_quantum_error(depolarizing_error(p2, 2), ["cx", "rxx", "ryy", "rzz", "cz", "cy", "swap", "cp", "ch", "crx", "cry", "crz", "csx"])
        nm.add_all_qubit_quantum_error(depolarizing_error(p1, 1), ["rx", "ry", "h", "x", "y", "sx", "sxdg", "s", "sdg", "t", "tdg"])
        self._sim = AerSimulator(noise_model=nm); self.name = "ionq_simulator"; self.options = _Opts(noise_model)
        self.num_qubits = IONQ_QUBITS[noise_model]; self._used = False

    def run(self, circuits, shots=1024, **kw):
        if self._used:
            raise RuntimeError("only one job is allowed per code run")
        self._used = True
        circs = circuits if isinstance(circuits, (list, tuple)) else [circuits]
        for c in circs:
            if c.num_qubits > self.num_qubits:
                raise RuntimeError(f"NotEnoughQubits: {c.num_qubits} > {self.num_qubits}")
            bad = {i.operation.name for i in c.data} - IONQ_QIS
            if bad:
                raise RuntimeError(f"UnsupportedGate: {sorted(bad)} (transpile to IonQ's QIS gate set first)")
        return self._sim.run(circs if isinstance(circuits, (list, tuple)) else circs[0], shots=shots, seed_simulator=7)


def make_backend(kind):
    if kind == "builtin":
        from qiskit.providers.basic_provider import BasicSimulator
        return BasicSimulator()
    if kind.startswith("ionq-"):
        return FakeIonQSimulator(kind[len("ionq-"):])
    raise ValueError(kind)


def _install_js_shim(outdir):
    os.makedirs(outdir, exist_ok=True)
    js = types.ModuleType("js")
    def sendFile(name, content_type, data):
        mode = "wb" if isinstance(data, (bytes, bytearray)) else "w"
        with open(os.path.join(outdir, name), mode) as f:
            f.write(data)
        print(f"[sendFile] {name} ({content_type})")
    js.sendFile = sendFile; sys.modules["js"] = js
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    counter = {"n": 0}
    def show(*a, **k):
        counter["n"] += 1; path = os.path.join(outdir, f"figure_{counter['n']}.svg"); plt.savefig(path); plt.close("all")
        print(f"[plt.show] -> {path}")
    plt.show = show


def run_python_project(project_dir, backend, **settings):
    project_dir = os.path.abspath(project_dir); os.chdir(project_dir); sys.path.insert(0, project_dir)
    _install_js_shim(os.path.join(project_dir, "qollab_out"))
    src = open("main.py").read(); g = {"__name__": "__main__", "backend": backend}
    exec(compile(src, "main.py", "exec"), g)
    if "main" in g:                                   # Qollab calls main(**run settings) after the script finishes
        g["main"](**settings)


if __name__ == "__main__":
    mode, proj, kind = sys.argv[1], sys.argv[2], sys.argv[3]
    settings = dict(a.split("=", 1) for a in sys.argv[4:])
    settings = {k: (int(v) if v.isdigit() else v) for k, v in settings.items()}
    if mode == "python":
        run_python_project(proj, make_backend(kind), **settings)
