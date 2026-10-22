# Circuit guide: One Black Hole

This guide describes the circuits implemented in [`blackhole/core.py`](blackhole/core.py) and the offline predictions built by [`tools/make_data.py`](tools/make_data.py). It assumes familiarity with density matrices, entanglement, and quantum channels. The diagrams are **logical circuit schematics**: a box labelled `U_k` contains the two layers of two-qubit gates generated for that step, rather than their many transpiled native gates. Time runs left to right.

The four playable experiments use three circuit families. Experiment 1 uses a 13-qubit postselected decoder. Experiments 2 and 3 share seven-qubit evaporation and randomized-measurement circuits; the scanner in experiment 3 is classical analysis of the same measurements. Experiment 4 uses a separate 19-qubit environment dilation, computed in the browser on demand, plus shipped noise-model predictions. None simulates spacetime geometry or measures a real black hole.

## Registers, symbols, and the common scrambler

| Symbol | Qubits | Meaning |
|---|---:|---|
| `N` | 0 | Reference qubit, initially Bell-paired with the diary; never acted on by the scrambler |
| `M` | 1 | Diary, the input qubit in the young-hole replay |
| `B` | 1–6 | Six-qubit black-hole register; `M` is one of these six |
| `R_k` | 6, 5, …, 7−k | First `k` emitted qubits, in emission order |
| `H_k` | 1, …, 6−k | Qubits still inside after step `k` |
| `S` | Any subset of `R_k` | Group tested by Bo's scanner |
| `E_j`, `P_j` | 7–12, 13–18 | Environment qubit and its Bell-paired purifier for leak step `j` |

One seeded plan (`seed=7`) supplies the scrambling gates in all families. At each of six steps, `scrambler_layers` draws two layers. Each layer randomly pairs the qubits still in `B` and applies an independent Haar-random two-qubit unitary to each pair. An unpaired qubit is idle in that layer. After the two layers, the highest-index remaining qubit is declared emitted and is never acted on by later scrambling layers. **Emission is a change of partition, not a gate, measurement, or particle-production simulation.** At step 6 only one black-hole qubit remains, so that step has no two-qubit scrambling gate.

```text
time -------------------------------------------------------------------------->

B = {q1,q2,q3,q4,q5,q6}
      [U1: two random-pair layers] -- q6 -> R1
      [U2 on q1..q5]               -- q5 -> R2
      [U3 on q1..q4]               -- q4 -> R3
      [U4 on q1..q3]               -- q3 -> R4
      [U5 on q1..q2]               -- q2 -> R5
      [U6 on q1; no pair gate]     -- q1 -> R6
```

The logical two-qubit unitaries are transpiled before a backend run to `rx ry rz rxx ryy rzz cx h x sx s sdg`. The same fixed plan is reused in two **different initial states**: an old hole entangled with Bo's early radiation for experiment 1, and a young hole Bell-paired with a reference for experiments 2–4. These are comparisons of the same dynamics, not consecutive phases of one physical run.

## Experiment 1 — Hayden–Preskill recovery with a Yoshida–Kitaev decoder

### Why run it

Hayden and Preskill ask whether a diary qubit added to an old, already entangled black hole can be reconstructed from early radiation plus a small amount of new Hawking radiation. The project implements the **probabilistic, postselected** Yoshida–Kitaev decoder. Varying the captured set `D` tests which emitted qubits make recovery possible. It does not implement Yoshida–Kitaev's deterministic Grover-assisted variant.

### Circuit

The 13 physical qubits are `u0..u5` for the hole, `u'0..u'5` for Bo's copy, and `R'` for the output reference. `u0` receives one of six input states. Five Bell pairs `u_j-u'_j` for `j=1..5` model the old hole's entanglement with early radiation. A sixth Bell pair `u'_0-R'` supplies the decoder's output port. `U` acts on the hole; its complex conjugate `U*` acts on Bo's six qubits, using the **same** gate plan.

```text
Bell-pair preparations (repeat the first pair for j=1..5):
u_j    |0> --H--●--          u'_0  |0> --H--●--
u'_j   |0> -----⊕--          R'    |0> -----⊕--

Logical decoder after preparation, time ------------------------------------->
u0 = diary  |psi_s> -----┐
u1..u5     Bell halves --┤ U  ├--- u_D ----[Bell measure]-- accept 00
u'0        Bell half  ---┐
u'1..u'5   Bell halves --┤ U* ├--- u'_D ---[Bell measure]-- accept 00
R'         Bell half  --------------------------------[X/Y/Z basis]-- M_Z

One Bell-basis measurement for each d in D:
u_(d-1)  -----------------------●--H--M_Z
u'_(d-1) -----------------------⊕-----M_Z
                                CX
Keep a shot only when both measured bits are 00 for every d in D.
```

The diagram folds repeated Bell-pair preparation and the many internal `U` gates into labelled blocks. In code, Bell pairs use `H` then `CX`; the Bell-basis readout uses `CX` then `H` then two Z measurements. `U*` is the **complex conjugate**, not simply `U†`: the conjugate representation is what preserves a maximally entangled pair under `U ⊗ U*`. Postselection on `00` for each selected pair heralds the teleportation event.

The live backend job fixes `D={1,2}`, the last two emitted qubits in this register convention. The interface also offers `{1}`, `{1,2,3}`, and `{6}`; these other choices use shipped predictions rather than new live decoder jobs. `{6}` is an early, poor-choice control. The decoder produces **six input states** (`±X`, `±Y`, `±Z`) and **three output readout bases** (`X`, `Y`, `Z`), hence 18 logical circuits per choice of `D`. Readout of `R'` reconstructs its Bloch vector `r_s` conditional on accepted Bell outcomes. For an input with Bloch vector `a_s`, the pure-state fidelity is

```text
F_s = (1 + r_s · a_s)/2,       F = average over the six states of F_s.
P_EPR = mean fraction of shots accepted by the Bell postselection.
```

`F=1` means perfect conditional recovery. The displayed `2/3` benchmark is the optimal average fidelity of a classical measure-and-prepare qubit channel for this test ensemble. Comparing a postselected branch with that bound requires attention to input-dependent acceptance; the ideal decoder's `P_EPR` is input-independent, and the code reports acceptance per input and on average. A high conditional fidelity with a vanishingly rare accepted event is a different result from frequent, reliable recovery. The six-state average tests the channel on the cardinal axes; it does not establish a full fault-tolerant decoder.

## Experiment 2 — young-hole evaporation and the Page curve

### Why run it

Page's entropy argument concerns an initially pure quantum system split into a remaining hole and emitted radiation. If their joint evolution is unitary, the radiation's entanglement entropy rises early and falls as the hole empties. The turning region is the Page time. This project tests that pattern in a finite random circuit and simultaneously tracks when the diary's correlations appear in the radiation. The original Page curve concerns **von Neumann entropy**; the measured proxy here is **second Rényi entropy**.

### State-preparation and measurement circuit

`N=q0` and `M=q1` begin in `|Φ+> = (|00>+|11>)/√2`; `q2..q6` begin in `|0>`. The Bell pair makes `N` a reference that tags the diary's quantum information. For each `k`, the circuit prepares a fresh copy, applies `U1..Uk`, then independently rotates **all seven qubits** into random local bases and measures them in Z. The emitted set `R_k` is selected only when the counts are analysed.

```text
time ------------------------------------------------------------------------->

N = q0   |0> --H--+--------------------------------------Rz(phi_0)--Ry(t_0)--M_Z
M = q1   |0> -----X--[U1]--[U2]-- ... --[Uk]-----------Rz(phi_1)--Ry(t_1)--M_Z
q2       |0> --------[U1]--[U2]-- ... --[active?]------Rz(phi_2)--Ry(t_2)--M_Z
 ...
q6       |0> --------[U1]--emit; no later U-----------Rz(phi_6)--Ry(t_6)--M_Z

                    ^ At the end of each Ut, highest active q enters R_t.
                    ^ No wire is discarded or measured at that point.
```

For each random setting, `phi` is uniform in `[0,2π)` and `cos(t)` is uniform in `[-1,1]`. `Rz` followed by `Ry` supplies a Haar-random single-qubit measurement basis; an additional final Z rotation would not affect a Z-basis measurement. Repeated shots at that setting provide bit-string counts. The same bit strings can be marginalized to any subsystem `A`, so no circuit is rerun for each entropy.

### What is estimated

For reduced density matrix `ρ_A = Tr_not-A(ρ)`, purity is `P_A = Tr(ρ_A²)` and `S₂(A) = −log₂ P_A`. The randomized-measurement estimator used in `purity` is, for `m` shots in one setting,

```text
P_A(setting) = 2^|A| / [m(m−1)]
             × Σ_(i≠j) (−2)^(−d_H(s_i|A, s_j|A)),

P_A = average of P_A(setting) over random local bases.
I₂(N:R_k) = S₂(N) + S₂(R_k) − S₂(N ∪ R_k).
```

`d_H` is Hamming distance between the two outcome strings restricted to `A`. Code computes the pair sum from marginal count tensors using the factorized kernel `[[1,−1/2],[−1/2,1]]` on each qubit, avoiding explicit enumeration of all shot pairs. It bootstraps **random settings**, not individual shots, 200 times to estimate uncertainty. The white curve is `S₂(R_k)`; the red curve is `I₂(N:R_k)`. Their values answer different questions: the former concerns mixedness of radiation alone, while the latter concerns its correlation with the diary reference.

Because `N` is not emitted, the ideal circuit ends at `S₂(R_6)=S₂(N)=1`, not zero. Ideal global purity also forces `I₂(N:R_6)=2`. Those endpoints are consistency checks; the shape at intermediate `k` is the informative part. The optional **non-scrambling control** replaces every `U_t` by identity, leaving the Bell-paired diary at `q1` until its final emission. That control is shipped as an exact prediction; it is not part of the one live backend job.

## Experiment 3 — subset information map

### Why run it

Recovery from radiation is a statement about **correlations**, not the appearance of a readable diary in one output qubit. This experiment examines all subsets `S ⊆ R_k`: if small subsets show little correlation with `N` but larger groups show more, the input is distributed across the radiation. This is a diagnostic motivated by Hayden–Preskill and quantum error-correcting-code ideas, not a separate historic scanner experiment.

### Circuit and classical analysis

There is **no additional quantum circuit**. The seven-qubit circuit and the randomized bit strings are exactly those from experiment 2. For every nonempty subset `S`, analysis reuses marginal counts for `N`, `S`, and `N∪S`:

```text
N,M,q2..q6 -- Bell(N,M) -- [U1..Uk] -- local random bases -- M_Z(all)
                                                                 |
                                                                 v
                                                      same seven-bit outcomes
                                                       /       |        \
                                               marginal N  marginal S  marginal N∪S
                                                       \       |        /
                                                        S₂(N), S₂(S), S₂(N∪S)
                                                                 |
                                                                 v
                                             I₂(N:S) = S₂(N)+S₂(S)−S₂(N∪S)
```

At `k=6` there are `2^6−1=63` nonempty subsets. The exact map in `data/exact.js` is computed from reduced density matrices of this same circuit. Where sampled data exist for `k=2,4,6`, the notebook can use randomized-measurement estimates instead. A full `I₂(N:R_6)=2` is the correlation expected when one qubit is maximally entangled with its reference; **it is not two classical message bits**. The Rényi-2 combination above need not be nonnegative or monotone for every quantum state, and finite-shot estimates can exceed their exact range.

## Experiment 4 — explicit environment and noise

### Why run it

The ideal Page experiment keeps the total state pure; a noisy backend gives a mixed visible state. To ask where lost purity might reside, this project extends the model with explicit environment qubits. It distinguishes `S₂(R)` or `S₂(E)`—how mixed a subsystem looks—from `I₂(N:R)` or `I₂(N:E)`—how much of the diary reference's correlation it holds. This is a **chosen channel model**, not a unique account of black-hole dynamics or the detailed current IonQ noise process.

### The 19-qubit dilation

In addition to `N` and six hole qubits, prepare six Bell pairs `(P_j,E_j)`. After each scrambling step, choose one still-active hole qubit `a_j` using a fixed second seed (`11`) and apply the partial swap `V_θ = exp(−i θ SWAP)` between `a_j` and the fresh `E_j`; then declare the highest-index hole qubit emitted. Purifiers `P_j` are never acted on again.

```text
time -------------------------------------------------------------------------->

N        |0> --H--●-------------------------------------------------------------
M        |0> -----⊕--[U1]--[U2]-- ... --[U6]---- (emission partitions as above)
B rest   |0> --------[U1]--[U2]-- ... -----------------------------------------

At every step j, on a selected still-active hole wire and one fresh Bell pair:
a_j in B   ... --[U_j]------[ V_theta ]------ (may be emitted now or later)
P_j        |0> --H--●------------------------ (purifier, left untouched)
E_j        |0> -----⊕----[ V_theta ]-------- (outside register)

Bell preparation above is H(P_j), then CX(P_j,E_j).
V_theta = cos(theta) I - i sin(theta) SWAP acts on (a_j,E_j).
```

The first panel of the diagram suppresses the individual pair gates inside `U_j`. The Bell-pair preparation is `H(P_j); CX(P_j,E_j)`. Because the reduced initial state of `E_j` is `I/2`, tracing out `E_j` and `P_j` after its partial swap gives the one-qubit depolarizing map

```text
ρ -> cos²(theta) ρ + sin²(theta) I/2.
```

The entire 19-qubit state remains pure. Here **`E` in a reported entropy or mutual information means the used environment qubits plus their purifiers**, not only the six `E_j` wires. Haze uses `θ=0.219`; fog uses `θ=0.357`. These strengths were selected to match the respective shipped noise-model **final radiation entropy**; they do not make every intermediate value or every microscopic error channel identical.

`environment_check` evolves this statevector and computes reduced purities exactly at `k=2,4,6`. `environment_sampled` starts from that same statevector, reduces it to at most seven relevant measured qubits (using complementary cuts for large subsystems), applies local random rotations, and draws finite-shot counts. It then uses the same purity estimator and 200 bootstrap resamples. Neither function sends a second Qollab `backend.run` job. Shipped exact values for `k=1..6` come from `tools/make_data.py`.

At `k=6`, global purity implies `S₂(R∪E)=S₂(N)=1` and `I₂(N:R)+I₂(N:E)=2`; these are checks of bookkeeping, **not independent evidence** that the environment learned little. The experiment's substantive result is the intermediate trajectory and the relative sizes of `I₂(N:R)` and `I₂(N:E)` in this particular dilation.

### How haze and fog differ from the explicit environment

The shipped Page and decoder predictions for haze/fog are separately generated by `tools/make_data.py` using Qiskit Aer density-matrix or shot simulation with legacy depolarizing errors after transpiled portable one- and two-qubit gates. The 19-qubit environment dilation is a **separate effective model** fitted to an endpoint of those curves. The optional environment calculation is in-browser; the selected Qollab backend only runs the seven- and 13-qubit live circuits.

## What one Qollab Run actually submits

`live_job` concatenates the circuits below and calls `backend.run(circuits, shots=page_shots)` **once**. The backend's single shot count is why decoder circuits are duplicated when they need more shots. Results from duplicates are merged before fidelity analysis.

| Backend profile | Page circuits | Decoder circuits submitted | Shot count per submitted circuit | Total shots |
|---|---:|---:|---:|---:|
| Built-in ideal simulator | `3 steps × 50 random settings = 150` | `6 states × 3 bases × 2 copies = 36` | 200 | 37,200 |
| IonQ simulator profile | `3 steps × 20 random settings = 60` | `6 states × 3 bases × 2 copies = 36` | 100 | 9,600 |

The measured steps are `k=2,4,6`; other points shown in the playable graph use shipped predictions. Only `D={1,2}` is live in the decoder. The full subset map can be estimated from the Page circuits' same counts. `data/runs.js` contains labelled saved or local stand-in measurements for immediate display; `data/exact.js` contains analytic statevector/density-matrix predictions. Choosing **This run** after completion selects the just-executed backend results where available. The downloadable raw-count JSON supports independent reanalysis and pooling.

## Sources and interpretation

- [Page, *Average Entropy of a Subsystem* (1993)](https://arxiv.org/abs/gr-qc/9305007) and [*Information in Black Hole Radiation* (1993)](https://arxiv.org/abs/hep-th/9306083): subsystem entropy and information in evaporation.
- [Hayden and Preskill, *Black holes as mirrors* (2007)](https://arxiv.org/abs/0708.4025): recovery from early plus new radiation under rapid scrambling and unitary evolution.
- [Yoshida and Kitaev, *Efficient decoding for the Hayden–Preskill protocol* (2017)](https://arxiv.org/abs/1710.03363): postselected and deterministic decoding constructions; this project uses the postselected one.
- [Brydges et al., *Probing entanglement entropy via randomized measurements* (2018)](https://arxiv.org/abs/1806.05747): experimental randomized-measurement route to subsystem Rényi entropies.

For numerical predictions, exact gate order, and chosen noise rates, the repository code is authoritative. The black-hole language is an analogy for a controlled qubit model.
