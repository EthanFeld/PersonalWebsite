# One Black Hole

**Team:** Ducks are surprisingly cool · **Team member:** Ethan Feldman

**Live demo:** [GitHub Pages](https://ethanfeld.github.io/PersonalWebsite/one-black-hole/) ·
[Qollab project](https://qollab.xyz/p/01a12cc3-cd06-763a-8cee-e0c6b25bcfab)

Mira drops a tiny quantum secret into a simulated black hole. Bo has saved earlier light and wants to recover it.
The player catches new light for Bo, releases particles one by one, combines them in a scanner, and opens a channel
to the surroundings. Four actions uncover four clues and unlock the ending. A short animated opening poses the
black-hole information question, explains why quantum circuits can probe it, and introduces this model's characters.

The same fixed scrambler is replayed in two setups: an old hole for recovery, then a young hole for evaporation.
The results describe this controlled quantum model, not observations of a real black hole.

For the circuit diagrams, estimators, and interpretation of every measurement, see the
**[Circuit guide](CIRCUITS.md)**.

## Run on Qollab

1. Create a **JavaScript project** and upload this folder with `index.html`, `main.js`, and `main.css` at its root.
   Keep the `blackhole/` and `data/` folders beside them.
2. Select the **built-in simulator** for the first run, then press Qollab's **Run**. The opening scene can start
   immediately from shipped data while the live calculation works in the background.
3. Select **Drop Mira's secret**, watch the opening, then select **Help Bo follow it**. Finish the four scenes in order.
4. When the live job completes, the page selects **This Qollab run** automatically if you have not chosen conditions
   or revealed a result yet. Otherwise, open **Change the simulation or inspect its run** and select it yourself.
   Choose Clear, Haze, or Fog to replay model conditions.

The live job submits the seven-qubit Page-curve circuits at `k=2,4,6` and the 13-qubit decoder with Bo catching the
last two qubits. All circuits go into **one** `backend.run` call because an IonQ code run allows only one job. Other
emission steps and decoder catch choices come from shipped predictions. The fourth scene's 19-qubit environment
uses shipped exact values and optional in-browser checks; it sends no second backend job.

| Backend | One live job | Typical result |
|---|---|---|
| Built-in simulator (ideal) | 150 Page-curve circuits (50 random settings × 3 steps, 200 shots) + 36 decoder circuits: 37,200 shots, ~5 s natively | I₂(N:R) at k = 6 ≈ 2.0 ± 0.15; decoder fidelity ≈ 0.85 |
| IonQ Aria 1 / Aria 2 | 60 + 36 circuits, 100 shots each: 9,600 shots | I₂ ≈ 1.8–1.9; fidelity ≈ 0.74 (P_EPR ≈ 0.15) |
| IonQ Forte 1 / Forte Enterprise 1 | same | fidelity ≈ 0.81 (P_EPR ≈ 0.23) |

Works in Chrome, Edge, Opera and Firefox 153+ (Qollab's in-browser Python needs JSPI; Safari is not supported).

## How play teaches the story

1. **Catch the light:** put one, two, or three fresh pieces in Bo's tray, or deliberately pick a wrong one. Run
   recovery and watch Mira's colored test secret return with varying reliability.
2. **Release the light:** tap the hole six times. Each tap lights a new piece and adds a point to a pair of trails.
   Open the notebook to compare with a version that does not scramble.
3. **Piece it together:** tap or drag sparks into Bo's scanner. Compare one spark with all six; the central
   illustration and signal score respond to the selected group. The notebook contains the full subset map.
4. **Open the leak:** set gentle haze or thick fog, open the side channel, then scrub or play through the release.
   See how the surroundings can gain mixing while carrying little secret signal in this model.

Player actions earn four clues and unlock the ending. Precise terms, full measurements, and optional exact and
finite-shot checks stay in collapsible notebooks for curious readers. Each scene also keeps a short, always-visible
explanation of what the model does and what its measurement means. A takeaway appears after each experiment, so
players can understand the result without opening a notebook.
Each scene places **Learn more about the original** before the playable experiment. It names the source thought
experiment or paper, defines the technical parts in plain language, and states how this circuit differs. The subset
scanner and environment leak are project-specific probes of the Hayden–Preskill and Page ideas, not separate
historic black-hole experiments.

The structure draws on [IBM Quantum's guided circuit lesson](https://quantum.cloud.ibm.com/learning/en/courses/use-a-qc-today/build-and-run-your-first-quantum-program)
and [Composer's inspect mode](https://quantum.cloud.ibm.com/docs/en/guides/composer): act on a system, then inspect
its state step by step. The physics follows the [Hayden–Preskill](https://arxiv.org/abs/0708.4025),
[Page](https://arxiv.org/abs/gr-qc/9305007), and [Yoshida–Kitaev](https://arxiv.org/abs/1710.03363)
ideas. The playable story and interface here are original to this project.

## Experiments and expected signals

| Chapter | Circuit | Pre-registered values (ideal / Forte model / Aria model) |
|---|---|---|
| 1 · Throw in a diary (old black hole) | Yoshida–Kitaev decoder on the scrambler: 6 black-hole qubits, Bob's 6 copies, Bob's reference = 13 qubits; 6 diary states × 3 readout bases | Bob holds the last two qubits: P_EPR 0.32 / 0.23 / 0.15, fidelity **0.85 / 0.81 / 0.74**, all above the classical 2/3. Last three: 0.94 / 0.93 / 0.86. Wrong qubit: 0.50 |
| 2 · Evaporate (young black hole) | 7 qubits: reference N Bell-paired with the diary; random two-qubit gates, one qubit emitted per step; Haar single-qubit rotations + Z readout | S₂(R) peaks at 2.31 (k = 4) and ends at **1.00 / 1.57 / 2.44**; I₂(N:R) ends at **2.00 / 1.94 / 1.81** bits |
| 3 · Information map | Same data: I₂(N:S) for every subset S of the radiation | k = 6: single qubits ≤ 0.28 bits, pairs ≤ 0.68, all six 2.00 |
| 4 · Open the environment | 19-qubit exact dilation of depolarizing noise (partial swaps into Bell-paired environment qubits), calibrated to each model's Page-curve end point | The environment ends with most of the missing purity but only **0.03 (haze) / 0.11 (fog)** bits of the diary |

### What is live and what is modeled

| Scene | Data shown immediately | Data from this Qollab run |
|---|---|---|
| 1 · Catch the light | Exact predictions for all four catch choices, plus labelled saved or local stand-in counts for the two-piece catch | Decoder fidelity and acceptance rate for the **two-piece catch only** |
| 2 · Release the light | Exact clear/haze/fog curves at all six steps; non-scrambling control | Randomized-measurement points at steps **2, 4, 6** |
| 3 · Piece it together | Exact information for every nonempty radiation subset | Optional sampled subset map at steps **2, 4, 6**, derived from the scene 2 measurements |
| 4 · Open the leak | Exact 19-qubit environment predictions for haze and fog | No backend job; optional exact recomputation and finite-shot sampling happen in the browser |

Exact predictions live in `data/exact.js`; labelled saved or local stand-in measurements live in `data/runs.js`.
The live job may become selected automatically before play begins; after a result is revealed, it waits for your
choice so the view does not change mid-experiment. See the
[Circuit guide](CIRCUITS.md#what-one-qollab-run-actually-submits) for the precise circuit and shot counts.

In Chapter 4, choose **Haze** or **Fog** and press **Recompute 19-qubit environment** to independently run the exact
Qiskit statevector calculation at k = 2, 4, 6 in the browser. The resulting table compares each value with the shipped
calculation. Press **Sample randomized measurements** for 50 random settings × 200 shots at each step, with bootstrap
error bars. The browser prepares the 19-qubit state, reduces it to the seven measured qubits, rotates each in a random
basis, and samples finite-shot outcomes. These two checks use the browser's simulator, not the selected Qollab backend;
neither makes an extra `backend.run` call.

The pixel-art **diary** in Chapter 1 is a visual legend for six test states, not a many-qubit text message.
Its colours fade to grey as recovery fidelity falls toward the classical 2/3 benchmark. Chapter 2 has a non-scrambling control (I₂ stays 0
until the diary itself leaves). Rényi-2 mutual information can go negative and is not monotone, so the map uses a
diverging scale.

**What is forced and what is learned.** At k = 6, S₂(R) = 1 (ideal), S₂(R ∪ E) = 1 and I₂(N:R) + I₂(N:E) = 2 are forced
by global purity: they check the emulator and the estimator. The content is the middle of the curves, the robust/fragile
split under noise (the diary signal survives while the Page curve's fall does not) and how little of the diary the
environment learns.

## How it uses Qollab

- **JS project:** `index.html`, `main.js`, `main.css`; `blackhole/core.py` is imported as
  `import * as bh from 'blackhole.core'` and called with `.callPromising(backend, …)`. It returns JSON strings.
- **One job per Run:** `live_job` packs every circuit into one `backend.run`. One run call takes one shot count, so the
  decoder circuits are repeated to reach their shot budget and merged afterwards. **Run again** works only on the
  built-in simulator.
- **Qubits:** 7 (Page curve) and 13 (decoder) fit every Qollab simulator (24 built-in, 25 Aria, 29 Forte). The
  19-qubit environment values are precomputed and shipped; the optional browser check recomputes selected steps.
- **Portable gate set:** random two-qubit unitaries are synthesized to `rx ry rz rxx ryy rzz cx h x sx s sdg`
  (IonQ's QIS rejects `unitary`). Two-qubit gates: Page circuits 28 / 43 / 46 at k = 2 / 4 / 6; decoder 98.
- **Estimator in the browser:** purities come from marginal count tensors with the factorized kernel
  (−2)^(−Hamming) = ⊗[[1, −½], [−½, 1]], so all 63 subsets at k = 6 take milliseconds; bootstrap error bars over settings.
- **Environment check and sampling:** `environment_check` evolves the 19-qubit pure state with the same scrambler and
  partial-swap leak used to create the shipped table. `environment_sampled` derives the seven-qubit measured state from
  it, samples randomized local measurements and bootstraps the entropy estimates. Both run in-browser on demand and
  make no `backend.run` call.
- **Banks:** each run's raw counts are offered as a download (`blackhole_run_<model>_<seed>.json`). Put several into
  `banks_raw/` and rerun `python tools/make_data.py`: runs are pooled per model and replace the local stand-in runs in
  `data/runs.js`. `data/exact.js` holds the predictions for exactly these circuits.

## Files

```
index.html  main.js  main.css   guided experiments, diary picture, Page-curve plot, information map, environment animation
CIRCUITS.md                   register maps, circuit diagrams, estimators, interpretation, and execution budget
blackhole/core.py               scrambler, Page-curve and decoder circuits, estimators, live job, 19-qubit environment checks
data/exact.js                   predictions: ideal and noise-model Page curves + maps, decoder (4 choices of Bob's qubits), environment
data/runs.js                    measured datasets per backend (local stand-ins until replaced by pooled Qollab IonQ runs)
tools/make_data.py              regenerates both data files (~17 min: the noisy 13-qubit decoder is sampled with Aer)
tools/qollab_local.py           local IonQ noise-model stand-in for data regeneration (not used by Qollab runtime)
```

To regenerate the shipped datasets locally, install `numpy`, `scipy`, `qiskit` and `qiskit-aer`, then run
`python tools/make_data.py` from this folder. Qollab's browser does not include Aer; this script is for offline work.

**Caveats.** Haze and fog predictions use IonQ's documented legacy depolarizing rates; IonQ says its current Forte-class
models are more complex, and IonQ compiles abstract gates before simulating, so measured IonQ runs are the reference.
With 20 random settings × 100 shots (the IonQ live size), single entropies carry ±0.3–0.4 bits; the pooled banks are
the precise version.

## Disclosure

- **Pre-existing material:** The black-hole project specification and companion reference script `page_curve_reference.py`
  predate this build. This project also retains supplied starter code in `blackhole/core.py`, `data/exact.js`,
  `data/runs.js`, `tools/make_data.py`, and `tools/qollab_local.py`.
- **Prior work:** arXiv:2607.12047 ran HaPPY-code experiments on IonQ Forte; the optional HaPPY chapter in our spec is
  a replay of that work and is not part of this starter.
- **AI assistance:** parts of the starter were drafted with Claude (Anthropic). OpenAI Codex added and tested the
  in-browser environment check and finite-shot sampler, and updated the project interface and documentation. All 
  work was human reviewed.
- This effort is supported via compute credits from Qollab and IonQ.

MIT License (see `LICENSE`).
