// One Black Hole: Qollab JS project entry point.
// Qollab injects `backend` (the simulator chosen in Select QPU) and runs this module in a sandboxed iframe.
// The page draws from the shipped data at once, then makes this Run's ONE live job (Page curve at k = 2, 4, 6 plus the
// Chapter 1 decoder, all in one backend.run call inside blackhole/core.py). IonQ backends allow one job per Run.
import * as bh from 'blackhole.core';
import { EXACT } from './data/exact.js';
import { RUNS } from './data/runs.js';

const $ = (id) => document.getElementById(id);
const state = { ch: '1', src: 'ideal', D: '1,2', control: false, measured: false, mapk: 6, envk: 6,
  live: null, info: null, anim: 1, envChecks: {}, envBusy: false, envSamples: {}, sampleBusy: false,
  completed: new Set(), decoderRevealed: false, pagek: 0, pageInspect: 0,
  selection: new Set(), mapCells: [], mapSawSingle: false, mapSawAll: false,
  envOpened: false, userSelectedSource: false, recoveredFidelity: null, finalModel: null };

// ------------------------------------------------------------ data selection
const predKey = () => (state.src === 'live' ? (state.info ? state.info.weather : 'ideal') : state.src);
const runKey = () => (predKey() === 'ideal' ? 'builtin' : predKey());
const measured = () => (state.src === 'live' && state.live ? state.live : RUNS[runKey()]);
const measuredLabel = () => (state.src === 'live' && state.live ? `this run · ${state.info.label}` : RUNS[runKey()].source);
const predLabel = () => ({ ideal: 'exact (ideal)', 'forte-1': 'Forte-model prediction', 'aria-1': 'Aria-model prediction' })[predKey()];
const fmt = (x, d = 2) => (x === undefined || x === null || Number.isNaN(x) ? '–' : Number(x).toFixed(d));

// ------------------------------------------------------------ chapter 1: the diary picture
const FONT = {
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'], I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};
const LETTER_STATE = { D: '+x', I: '+y', A: '-x', R: '-y', Y: '+z' };
const PALETTE = { '+z': [236, 233, 226], '-z': [18, 20, 26], '+x': [224, 90, 71], '-x': [64, 184, 170], '+y': [224, 166, 74], '-y': [90, 130, 230] };
const AXIS = { '+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0] };
const GRAY = [120, 120, 120];
const PIX = []; (() => {                                  // 31 x 9 grid: "DIARY" on a -z background
  const word = 'DIARY'; const cols = 31, rows = 9;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) PIX.push({ r, c, s: '-z' });
  [...word].forEach((ch, li) => FONT[ch].forEach((line, r) => [...line].forEach((b, c) => {
    if (b === '1') PIX[(r + 1) * cols + 1 + li * 6 + c].s = LETTER_STATE[ch];
  })));
})();
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(rng) { return Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng()); }

function decoderData() {
  if (state.D === '1,2') {
    const m = measured().decoder; return { d: m, label: measuredLabel(), pred: EXACT.decoder['1,2'][predKey()] };
  }
  return { d: EXACT.decoder[state.D][predKey()], label: `${predLabel()} (live runs measure “last two”)`, pred: EXACT.decoder[state.D][predKey()] };
}
function pixelColor(p, d, rng) {
  const st = d.states[p.s]; const a = AXIS[p.s];
  const v = st.bloch[0] * a[0] + st.bloch[1] * a[1] + st.bloch[2] * a[2];        // r . a = 2F - 1 for this state
  const vp = Math.max(-1, Math.min(1, v + Math.sqrt(Math.max(0, 1 - v * v) / 40) * gauss(rng)));   // one pixel = ~40 kept shots
  return PALETTE[p.s].map((x, i) => Math.round(Math.max(0, Math.min(255, GRAY[i] + vp * (x - GRAY[i])))));
}
function drawDiary() {
  const cv = $('diary'), g = cv.getContext('2d'); const { d } = decoderData(); const rng = mulberry32(1234);
  const size = 20, ox = 0, oy = 10, cx = cv.width / 2, cy = cv.height / 2, t = state.anim;
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, cv.width, cv.height);
  const ease = (x) => x * x * (3 - 2 * x);
  if (t < 1) {                                              // the black hole that swallows and returns the pixels
    const pulse = t > 0.4 && t < 0.6 ? 1 - Math.abs(t - 0.5) * 10 : 0;
    const glow = g.createRadialGradient(cx, cy, 10, cx, cy, 60 + 30 * pulse);
    glow.addColorStop(0, 'rgba(224,166,74,0.55)'); glow.addColorStop(1, 'rgba(224,166,74,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, 90, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.arc(cx, cy, 22, 0, 2 * Math.PI); g.fill();
  }
  for (const p of PIX) {
    const col = state.decoderRevealed ? pixelColor(p, d, rng) : PALETTE[p.s];
    let x = ox + p.c * size, y = oy + p.r * size, s = size - 1, c = col;
    if (t < 0.5) { const e = ease(t / 0.5); x += (cx - x) * e; y += (cy - y) * e; s *= 1 - 0.9 * e; c = PALETTE[p.s]; }
    else if (t < 1) { const e = ease((1 - t) / 0.5); x += (cx - x) * e; y += (cy - y) * e; s *= 1 - 0.9 * e; }
    g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.fillRect(x, y, s, s);
  }
}
function throwDiary() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { state.anim = 1; drawDiary(); return; }
  const t0 = performance.now();
  const step = (now) => { state.anim = Math.min(1, (now - t0) / 2400); drawDiary(); if (state.anim < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function readout1() {
  const { d, label, pred } = decoderData();
  $('r-F').textContent = `${fmt(d.fidelity, 3)}${d !== pred ? ` (predicted ${fmt(pred.fidelity, 3)})` : ''} ${d.fidelity > 2 / 3 ? '> 2/3' : '≤ 2/3'}`;
  $('r-P').textContent = `${fmt(d.p_epr, 3)}${d !== pred ? ` (predicted ${fmt(pred.p_epr, 3)})` : ''}`;
  $('r-src1').textContent = label;
}

// ------------------------------------------------------------ chapter 2: Page curve + diary signal
function drawPage() {
  const cv = $('page'), g = cv.getContext('2d'); const W = cv.width, H = cv.height, L = 52, R = 18, T = 18, B = 42;
  const X = (k) => L + (k / 6) * (W - L - R), Y = (b) => H - B - (b / 3) * (H - T - B);
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, W, H); g.font = '12px system-ui, sans-serif';
  g.strokeStyle = '#2b2f39'; g.fillStyle = '#a9a59c'; g.lineWidth = 1;
  for (let b = 0; b <= 3; b++) { g.beginPath(); g.moveTo(L, Y(b)); g.lineTo(W - R, Y(b)); g.stroke(); g.fillText(`${b}`, L - 16, Y(b) + 4); }
  for (let k = 0; k <= 6; k++) g.fillText(`${k}`, X(k) - 3, H - B + 16);
  g.fillText('pieces of light released', W / 2 - 85, H - 8);
  g.save(); g.translate(14, H / 2 + 20); g.rotate(-Math.PI / 2); g.fillText('bits', 0, 0); g.restore();
  const series = (key, field) => [0, 1, 2, 3, 4, 5, 6].map((k) => (k === 0 ? 0 : EXACT.page[key][String(k)][field]));
  const line = (vals, color, dash, width) => { g.strokeStyle = color; g.setLineDash(dash); g.lineWidth = width; g.beginPath();
    vals.slice(0, state.pagek + 1).forEach((v, k) => (k ? g.lineTo(X(k), Y(v)) : g.moveTo(X(k), Y(v)))); g.stroke(); g.setLineDash([]); };
  const pk = predKey(); const pS = series(pk, 'S2_R');
  const peak = pS.indexOf(Math.max(...pS));
  if (state.pagek >= peak) {
    g.strokeStyle = 'rgba(224,166,74,0.5)'; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(X(peak), T); g.lineTo(X(peak), H - B); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#e0a64a'; g.fillText('turning point', X(peak) + 4, T + 12);
  }
  if (pk !== 'ideal') { line(series('ideal', 'S2_R'), 'rgba(232,230,225,0.35)', [], 1.5); line(series('ideal', 'I2'), 'rgba(224,90,71,0.35)', [], 1.5); }
  line(pS, '#e8e6e1', pk === 'ideal' ? [] : [7, 5], 2); line(series(pk, 'I2'), '#e05a47', pk === 'ideal' ? [] : [7, 5], 2);
  if (state.control) { line(series('control', 'I2'), '#7f8ea3', [2, 4], 2); g.fillStyle = '#7f8ea3'; g.fillText('without mixing: secret stays hidden until its own piece leaves', X(1.1), Y(0.25)); }
  const m = measured().page;
  for (const k of Object.keys(m)) {
    if (+k > state.pagek) continue;
    const v = m[k];
    [['S2_R', 'S2_R_err', '#e8e6e1'], ['I2', 'I2_err', '#e05a47']].forEach(([f, e, c]) => {
      g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(+k), Y(v[f] - v[e])); g.lineTo(X(+k), Y(v[f] + v[e])); g.stroke();
      g.beginPath(); g.arc(X(+k), Y(v[f]), 4.5, 0, 2 * Math.PI); g.fill();
    });
  }
  g.fillStyle = '#e8e6e1'; g.fillRect(L + 10, T + 6, 14, 3); g.fillText('How mixed the released light looks', L + 30, T + 11);
  g.fillStyle = '#e05a47'; g.fillRect(L + 10, T + 24, 14, 3); g.fillText('How much secret the light carries', L + 30, T + 29);
  g.fillStyle = '#a9a59c'; g.fillText(`lines: model${pk !== 'ideal' ? ' (faint: clear version)' : ''} · dots: sampled data`, L + 10, T + 47);
  g.strokeStyle = '#73d9d3'; g.lineWidth = 1.5; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(state.pageInspect), T); g.lineTo(X(state.pageInspect), H - B); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#73d9d3'; g.fillText(`k = ${state.pageInspect}`, Math.min(W - 68, X(state.pageInspect) + 5), H - B - 9);
}
function readout2() {
  const m = measured().page, p = EXACT.page[predKey()];
  const m4 = m['4'], m6 = m['6'];
  $('r-peak').textContent = m4 ? `${fmt(m4.S2_R)} ± ${fmt(m4.S2_R_err)} at k = 4 (pred ${fmt(p['4'].S2_R)})` : '–';
  $('r-i6').textContent = m6 ? `${fmt(m6.I2)} ± ${fmt(m6.I2_err)} bits (pred ${fmt(p['6'].I2)})` : '–';
  $('r-gap').textContent = m6 ? `${fmt(m6.gap, 2)} (pred ${fmt(p['6'].gap)}; 0 if the state is pure)` : '–';
  $('r-src2').textContent = measuredLabel();
}

// ------------------------------------------------------------ chapter 3: information map
function subsets(k) {
  const R = Array.from({ length: k }, (_, j) => 6 - j);         // qubit 6 is emitted first
  const out = []; for (let mask = 1; mask < 1 << k; mask++) out.push(R.filter((_, j) => mask & (1 << j)));
  return out;
}
function drawMap() {
  const cv = $('map'), g = cv.getContext('2d'); const W = cv.width, H = cv.height; const k = state.mapk;
  const useMeasured = state.measured && measured().page[String(k)];
  const info = useMeasured ? measured().page[String(k)].info : EXACT.page[predKey()][String(k)].info;
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, W, H); g.font = '11px system-ui, sans-serif';
  const rows = {}; subsets(k).forEach((S) => (rows[S.length] = rows[S.length] || []).push(S));
  state.mapCells = [];
  const rowH = Math.min(44, (H - 60) / k), L = 70;
  const color = (v) => (v >= 0 ? `rgb(${Math.round(40 + 200 * Math.min(1, v / 2))},${Math.round(40 + 80 * Math.min(1, v / 2))},${Math.round(45 + 20 * Math.min(1, v / 2))})`
    : `rgb(40,${Math.round(60 + 80 * Math.min(1, -v / 0.5))},${Math.round(70 + 170 * Math.min(1, -v / 0.5))})`);
  for (let r = 1; r <= k; r++) {
    const cells = rows[r].sort((a, b) => a.join() < b.join() ? 1 : -1); const cw = (W - L - 70) / cells.length; const y = 30 + (r - 1) * rowH;
    let mx = -Infinity;
    cells.forEach((S, i) => {
      const key = [...S].sort().join(''); const v = info[key]; mx = Math.max(mx, v);
      const x = L + i * cw + 1, w = cw - 2, h = rowH - 4;
      state.mapCells.push({ x, y, w, h, S });
      g.fillStyle = color(v); g.fillRect(x, y, w, h);
      if (key === [...state.selection].sort().join('')) { g.strokeStyle = '#f5f1e9'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2); }
      if (cw >= 28) { g.fillStyle = v > 1.1 ? '#0b0d11' : '#e8e6e1'; g.fillText(fmt(v, 2), L + i * cw + cw / 2 - 12, y + rowH / 2 + 2); }
    });
    g.fillStyle = '#a9a59c'; g.fillText(`|S| = ${r}`, 10, y + rowH / 2 + 2); g.fillText(`max ${fmt(mx, 2)}`, W - 64, y + rowH / 2 + 2);
  }
  g.fillStyle = '#a9a59c';
  g.fillText(`k = ${k}: rows are sets S of emitted qubits, I₂(N:S) in bits (${useMeasured ? `measured, ${measured().page[String(k)].n_unitaries} random settings: ` + measuredLabel() : predLabel()})`, 10, 16);
  g.fillText(`blue: negative (Rényi-2 artefact or noise) · dark: no diary · bright: the diary${useMeasured ? ' · few settings: expect ±0.3 bits or more per cell' : ''}`, 10, H - 10);
}

// ------------------------------------------------------------ chapter 4: open the environment
function envRows() {
  const pk = predKey();
  if (pk === 'ideal') {
    const p = EXACT.page.ideal; const rows = {};
    for (let k = 1; k <= 6; k++) { const v = p[String(k)]; rows[String(k)] = { S2_R: v.S2_R, S2_RE: v.S2_R, S2_E: 0, I2_NR: v.I2, I2_NE: 0 }; }
    return { theta: 0, rows, name: 'ideal (no leak)' };
  }
  const e = EXACT.environment[pk === 'forte-1' ? 'haze' : 'fog'];
  return { ...e, name: pk === 'forte-1' ? 'haze (Forte-matched leak)' : 'fog (Aria-matched leak)' };
}
function drawEnv() {
  const cv = $('env'), g = cv.getContext('2d'); const W = cv.width, H = cv.height; const k = state.envk; const E = envRows(); const v = E.rows[String(k)];
  g.fillStyle = '#0b0d11'; g.fillRect(0, 0, W, H); g.font = '12px system-ui, sans-serif';
  const cloud = (x, y, s, rgb, label) => {
    const r = 18 + 26 * s; const gr = g.createRadialGradient(x, y, 2, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},0.75)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#e8e6e1'; g.fillText(label, x - 40, y + r + 14);
  };
  const bhR = 14 + 8 * (6 - k);                                   // remaining black hole
  g.fillStyle = '#000'; g.strokeStyle = '#e0a64a'; g.lineWidth = 2; g.beginPath(); g.arc(90, H / 2, bhR, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.fillStyle = '#a9a59c'; g.fillText(`hole: ${6 - k} piece${6 - k === 1 ? '' : 's'} left`, 40, H / 2 + bhR + 18);
  cloud(270, 95, v.S2_R, '232,230,225', `released light (${k} pieces)`); cloud(270, 235, v.S2_E, '90,130,230', 'surroundings');
  for (let j = 0; j < k; j++) { const a = (j / Math.max(1, k)) * 2 * Math.PI; g.fillStyle = '#e8e6e1'; g.beginPath(); g.arc(270 + 22 * Math.cos(a), 95 + 22 * Math.sin(a), 3, 0, 2 * Math.PI); g.fill(); }
  const bar = (x, y, val, max, rgb, label) => {
    g.fillStyle = '#2b2f39'; g.fillRect(x, y, 200, 12); g.fillStyle = `rgb(${rgb})`; g.fillRect(x, y, 200 * Math.max(0, Math.min(1, val / max)), 12);
    g.fillStyle = '#e8e6e1'; g.fillText(`${label}: ${fmt(val)} bits`, x, y - 4);
  };
  bar(430, 60, v.S2_R, 4, '232,230,225', 'mixing in light'); bar(430, 105, v.I2_NR, 2, '224,90,71', 'secret signal in light');
  bar(430, 200, v.S2_E, 4, '90,130,230', 'mixing outside'); bar(430, 245, v.I2_NE, 2, '224,90,71', 'secret signal outside');
  g.fillStyle = '#a9a59c'; g.fillText(`${E.name} · exact small-system model`, 10, 18);
  $('env-note').textContent = E.theta
    ? `After ${k} release${k === 1 ? '' : 's'}, the surroundings hold some of the extra mixing. Secret signal: ${fmt(v.I2_NE)} outside and ${fmt(v.I2_NR)} in released light, on a 0–2 scale.`
    : 'With no added leak, nothing reaches the surroundings. Choose haze or fog to open the side channel.';
  renderEnvCheck();
  renderEnvironmentSample();
}

function environmentModel() {
  return { 'forte-1': 'haze', 'aria-1': 'fog' }[predKey()];
}

function renderEnvCheck() {
  const model = environmentModel(), result = model && state.envChecks[model];
  $('check-env').disabled = !model || state.envBusy;
  if (!state.envBusy) $('env-status').textContent = !model
    ? 'Choose haze or fog to run the exact statevector check in this browser.'
    : result ? `${model} recomputed from the 19-qubit circuit in this browser.`
      : `Ready to recompute ${model} at k = 2, 4, 6. This can take a minute.`;
  const box = $('env-results');
  box.replaceChildren();
  if (!result) return;
  const table = document.createElement('table');
  const head = document.createElement('tr');
  ['k', 'S₂(R)', 'S₂(R ∪ E)', 'S₂(E)', 'I₂(N:R)', 'I₂(N:E)', 'max |Δ| vs shipped'].forEach((label) => {
    const th = document.createElement('th'); th.textContent = label; head.append(th);
  });
  table.append(head);
  for (const k of ['2', '4', '6']) {
    const row = result.rows[k], expected = EXACT.environment[model].rows[k];
    const fields = ['S2_R', 'S2_RE', 'S2_E', 'I2_NR', 'I2_NE'];
    const difference = Math.max(...fields.map((field) => Math.abs(row[field] - expected[field])));
    const tr = document.createElement('tr');
    [k, ...fields.map((field) => fmt(row[field], 3)), fmt(difference, 4)].forEach((value) => {
      const td = document.createElement('td'); td.textContent = value; tr.append(td);
    });
    table.append(tr);
  }
  box.append(table);
}

async function runEnvironment() {
  const model = environmentModel();
  if (!model || state.envBusy) return;
  state.envBusy = true;
  $('env-status').textContent = `Recomputing ${model}: 19-qubit statevector, k = 2, 4, 6…`;
  $('check-env').disabled = true;
  try {
    state.envChecks[model] = JSON.parse(String(await bh.environment_check.callPromising(model)));
  } catch (err) {
    $('env-status').textContent = `Environment check failed: ${err}`;
    console.error(err);
  } finally {
    state.envBusy = false;
    $('check-env').disabled = !environmentModel();
    if (state.envChecks[model]) renderEnvCheck();
  }
}

function renderEnvironmentSample() {
  const model = environmentModel(), result = model && state.envSamples[model];
  $('sample-env').disabled = !model || state.sampleBusy;
  if (!state.sampleBusy) $('sample-env-status').textContent = !model
    ? 'Choose haze or fog to sample the 19-qubit environment.'
    : result ? `${result.circuits} random settings × ${result.shots} shots sampled in this browser; ±1σ over settings.`
      : '50 random settings × 200 shots at k = 2, 4, 6; simulated from the 19-qubit statevector.';
  const box = $('sample-env-results');
  box.replaceChildren();
  if (!result) return;
  const table = document.createElement('table');
  const head = document.createElement('tr');
  ['k', 'S₂(R)', 'S₂(R ∪ E)', 'S₂(E)', 'I₂(N:R)', 'I₂(N:E)'].forEach((label) => {
    const th = document.createElement('th'); th.textContent = label; head.append(th);
  });
  table.append(head);
  for (const k of ['2', '4', '6']) {
    const row = result.rows[k], tr = document.createElement('tr');
    [k, ...['S2_R', 'S2_RE', 'S2_E', 'I2_NR', 'I2_NE'].map((field) =>
      `${fmt(row[field])} ± ${fmt(row[field + '_err'])}`)].forEach((value) => {
      const td = document.createElement('td'); td.textContent = value; tr.append(td);
    });
    table.append(tr);
  }
  box.append(table);
}

async function runEnvironmentSample() {
  const model = environmentModel();
  if (!model || state.sampleBusy) return;
  state.sampleBusy = true;
  $('sample-env-status').textContent = `Sampling ${model}: 150 random settings, 30,000 finite shots…`;
  $('sample-env').disabled = true;
  try {
    const seed = Math.floor(Math.random() * 1e9);
    state.envSamples[model] = JSON.parse(String(await bh.environment_sampled.callPromising(model, 50, 200, seed)));
    renderEnvironmentSample();
  } catch (err) {
    $('sample-env-status').textContent = `Sampling failed: ${err}`;
    console.error(err);
  } finally {
    state.sampleBusy = false;
    $('sample-env').disabled = !environmentModel();
    if (state.envSamples[model]) renderEnvironmentSample();
  }
}

// ------------------------------------------------------------ the playable story
const PROMPTS = {
  '1': 'Catch fresh light for Bo, then try to rebuild Mira’s secret.',
  '2': 'Tap the hole six times. Watch the trail change after every release.',
  '3': 'Put one spark in the scanner, then gather all six.',
  '4': 'Set how much the surroundings touch the system, then open the side channel.'
};
function feedback(id, message, tone = '') {
  const el = $(id); el.textContent = message; el.dataset.tone = tone;
}
function markComplete(chapter) {
  state.completed.add(String(chapter));
  updateJourney();
}
function updateJourney() {
  const count = state.completed.size;
  $('mission-count').textContent = `${count} / 4 clues found`;
  $('progress-fill').style.width = `${25 * count}%`;
  document.querySelectorAll('.tabs button').forEach((button) => {
    const chapter = Number(button.dataset.ch);
    button.disabled = chapter > 1 && !state.completed.has(String(chapter - 1));
    button.title = button.disabled ? 'Finish the previous scene to unlock this one' : '';
    button.classList.toggle('complete', state.completed.has(button.dataset.ch));
    button.setAttribute('aria-selected', String(button.dataset.ch === state.ch));
    button.tabIndex = button.dataset.ch === state.ch ? 0 : -1;
  });
  document.querySelectorAll('[data-next]').forEach((button) => { button.disabled = !state.completed.has(String(+button.dataset.next - 1)); });
  $('show-finale').disabled = count !== 4 || !state.envOpened;
  $('mission-prompt').textContent = !$('finale').hidden ? 'Story complete. Replay any scene to explore another choice.'
    : count === 4 && !state.envOpened ? 'All clues found. Choose haze or fog and reopen the side channel to see the ending.'
      : count === 4 ? 'All clues found. Open the ending in scene 04.'
    : state.ch === '4' && state.completed.has('4') ? 'Clue found. Visit any unfinished scene to unlock the ending.'
      : state.completed.has(state.ch) ? 'Clue found. Continue, or try another choice here.'
        : PROMPTS[state.ch];
}
function switchChapter(chapter, scroll = true) {
  if (+chapter > 1 && !state.completed.has(String(+chapter - 1))) return;
  state.ch = String(chapter);
  render();
  if (scroll) document.querySelector(`.chapter[data-ch="${state.ch}"]`).scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function setSource(value, chosenByUser = true) {
  state.src = value;
  if (chosenByUser) state.userSelectedSource = true;
  const radio = document.querySelector(`input[name="src"][value="${value}"]`);
  if (radio) radio.checked = true;
  if (chosenByUser) {
    $('finale').hidden = true;
    state.decoderRevealed = false; state.anim = 1; $('decoder-result').hidden = true;
    feedback('decoder-feedback', 'Conditions changed. Run Bo’s recovery again to test this version.');
    const model = { 'forte-1': 'haze', 'aria-1': 'fog' }[predKey()];
    if (state.envOpened && model) state.finalModel = model;
    if (!model) { state.envOpened = false; feedback('environment-feedback', 'Choose haze or fog to reopen the side channel.'); }
  }
  render();
}
function renderCatch() {
  document.querySelectorAll('[data-catch]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.catch === state.D)));
  const tray = { '1': '✦', '1,2': '✦ ✦', '1,2,3': '✦ ✦ ✦', '6': '✧' };
  $('catch-tray').querySelector('strong').textContent = tray[state.D];
}
function renderPageInteraction() {
  $('page-stage-number').textContent = `${state.pagek} / 6`;
  $('emit').disabled = state.pagek >= 6;
  $('page-result').hidden = state.pagek < 6;
  document.querySelectorAll('#emission-track span').forEach((spark, index) => spark.classList.toggle('lit', index < state.pagek));
  if (state.pageInspect === 0) {
    $('page-stage-fact').textContent = 'No light has escaped yet. Tap the hole to begin.';
    return;
  }
  const k = state.pageInspect, current = EXACT.page[predKey()][String(k)];
  const before = k === 1 ? 0 : EXACT.page[predKey()][String(k - 1)].S2_R;
  const movement = current.S2_R >= before ? 'more mixed' : 'less mixed';
  const secret = current.I2 < .5 ? 'The secret is still hard to find.' : current.I2 < 1.5 ? 'A trace of the secret is appearing.' : 'The secret is strongly present in the released light.';
  const why = movement === 'less mixed'
    ? 'The hole is shrinking, and more of the shared pattern is now outside.'
    : 'The released light still has quantum links to parts beyond it.';
  $('page-stage-fact').textContent = `After ${k} release${k === 1 ? '' : 's'}, the light looks ${movement} than a moment ago. ${why} ${secret}`;
  if (state.pagek === 6) {
    const values = [1, 2, 3, 4, 5, 6].map((step) => EXACT.page[predKey()][String(step)].S2_R);
    const turned = values[5] < Math.max(...values.slice(0, 5)) - .1;
    $('page-result').querySelector('strong').textContent = turned ? 'The trail turns around.' : 'The secret survives a messy trail.';
    $('page-result').querySelector('p').textContent = turned
      ? 'At first, each release makes the light look more mixed. As the hole empties, the light becomes less mixed because more of the shared pattern is outside. This rise and fall is the Page curve in our small model; the red line shows the secret reaching the light.'
      : 'Contact with the surroundings keeps the light looking mixed. The red line still rises: the radiation can carry a strong link to Mira’s secret even when its white mixing line stays high.';
  }
}
function mapInformation() {
  const k = String(state.mapk);
  return state.measured && measured().page[k] ? measured().page[k].info : EXACT.page[predKey()][k].info;
}
function renderDetector() {
  const box = $('radiation-chips'); box.replaceChildren();
  for (let j = 0; j < state.mapk; j++) {
    const q = 6 - j, button = document.createElement('button');
    button.type = 'button'; button.dataset.qubit = String(q); button.draggable = true;
    button.setAttribute('aria-pressed', String(state.selection.has(q)));
    button.title = 'Tap or drag into Bo’s scanner';
    button.innerHTML = `✦ Spark ${j + 1}<small>${j === 0 ? 'first out' : j === 5 ? 'last out' : 'released light'}</small>`;
    box.append(button);
  }
  const selected = [...state.selection].sort(), key = selected.join(''), info = selected.length ? mapInformation()[key] : 0;
  $('selected-info').textContent = fmt(info);
  $('selected-fill').style.width = `${Math.max(0, Math.min(100, 50 * info))}%`;
  $('scanner-pieces').textContent = selected.length ? Array.from({ length: selected.length }, () => '✦').join(' ') : 'Drop or tap a spark';
  document.querySelectorAll('.scanner-sparks i').forEach((spark, index) => spark.classList.toggle('active', index < selected.length));
  document.querySelector('.scanner-stage').classList.toggle('full', selected.length === 6);
  $('scanner-story').textContent = selected.length === 6 ? 'Six pieces together reveal the shared pattern.'
    : selected.length === 1 ? 'One piece gives Bo only a faint clue.'
      : selected.length ? `${selected.length} pieces begin to form a pattern.` : 'Add a spark to start looking for the pattern.';
  if (selected.length === 1) state.mapSawSingle = true;
  if (state.mapk === 6 && selected.length === 6) state.mapSawAll = true;
  if (state.mapSawSingle && state.mapSawAll) markComplete(3);
  $('map-result').hidden = !(state.mapSawSingle && state.mapSawAll);
  const samplingNote = info > 2 || info < 0 ? ' Sampling can push this estimate outside the exact 0–2 range.' : '';
  const message = !selected.length ? 'Start with one spark. Then gather all six.'
    : selected.length === 1 ? `One spark gives a weak signal: ${fmt(info)}. Try adding more.${samplingNote}`
      : selected.length === 6 ? `Together, the six sparks score ${fmt(info)}. The secret lives in their shared pattern.${samplingNote}`
        : `${selected.length} sparks together score ${fmt(info)}. Add more and watch the reading.${samplingNote}`;
  feedback('selection-note', message, selected.length === 6 ? 'correct' : '');
}
function renderEnvironmentStage() {
  $('env-reveal').hidden = !state.envOpened;
  $('env-locked').hidden = state.envOpened;
  $('env-result').hidden = !state.envOpened;
  $('env-advanced').hidden = !state.envOpened;
  document.querySelectorAll('[data-weather]').forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.weather === predKey())));
}
function render() {
  document.querySelectorAll('.chapter').forEach((section) => { section.hidden = section.dataset.ch !== state.ch; });
  updateJourney();
  if (state.ch === '1') { drawDiary(); readout1(); renderCatch(); }
  if (state.ch === '2') { drawPage(); readout2(); renderPageInteraction(); }
  if (state.ch === '3') { drawMap(); renderDetector(); }
  if (state.ch === '4') { drawEnv(); renderEnvironmentStage(); }
}

$('intro-drop').addEventListener('click', () => {
  $('intro-drop').disabled = true;
  $('intro-scene').classList.add('intro-launched');
  $('intro-caption').textContent = 'The secret goes in. Its pattern spreads. New light escapes: can Bo recover it?';
  const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2600;
  setTimeout(() => { $('intro-continue').hidden = false; $('intro-continue').focus(); }, delay);
});
$('intro-continue').addEventListener('click', () => {
  $('intro').hidden = true; $('game').hidden = false;
  switchChapter(1, false);
  window.scrollTo({ top: 0, behavior: 'instant' });
});
document.querySelectorAll('.tabs button').forEach((button) => button.addEventListener('click', () => switchChapter(button.dataset.ch, false)));
document.querySelectorAll('.tabs button').forEach((button) => button.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const next = (Number(button.dataset.ch) + (event.key === 'ArrowRight' ? 0 : 2)) % 4 + 1;
  const target = document.querySelector(`.tabs button[data-ch="${next}"]`);
  if (!target.disabled) { switchChapter(next, false); target.focus(); }
}));
document.querySelectorAll('[data-next]').forEach((button) => button.addEventListener('click', () => switchChapter(button.dataset.next)));
document.querySelectorAll('input[name=src]').forEach((el) => el.addEventListener('change', () => setSource(el.value)));
function setCatch(choice) {
  if (!['1', '1,2', '1,2,3', '6'].includes(choice)) return;
  state.D = choice; state.decoderRevealed = false; state.anim = 1;
  $('decoder-result').hidden = true;
  feedback('decoder-feedback', 'Bo’s tray is set. Run his recovery to test this group.');
  render();
}
$('catch-bank').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-catch]'); if (button) setCatch(button.dataset.catch);
});
document.querySelectorAll('[data-catch]').forEach((button) => { button.draggable = true; });
$('catch-bank').addEventListener('dragstart', (event) => {
  const button = event.target.closest('button[data-catch]'); if (!button) return;
  event.dataTransfer.setData('text/plain', button.dataset.catch);
  event.dataTransfer.effectAllowed = 'copy';
});
$('catch-tray').addEventListener('dragover', (event) => { event.preventDefault(); event.currentTarget.classList.add('drag-over'); });
$('catch-tray').addEventListener('dragleave', (event) => event.currentTarget.classList.remove('drag-over'));
$('catch-tray').addEventListener('drop', (event) => {
  event.preventDefault(); event.currentTarget.classList.remove('drag-over');
  setCatch(event.dataTransfer.getData('text/plain'));
});
$('throw').addEventListener('click', () => {
  state.decoderRevealed = true; throwDiary(); readout1(); $('decoder-result').hidden = false;
  const { d } = decoderData(), success = d.fidelity > 2 / 3 && state.D !== '6';
  $('decoder-plain').textContent = success ? 'Bo can rebuild Mira’s secret.' : 'This catch is not enough.';
  $('decoder-meaning').textContent = success
    ? 'Mixing spread the secret out. Bo combines these new pieces with the early light he saved, then reverses enough of the mixing to rebuild the quantum state. The colors return, though not perfectly.'
    : 'This catch and Bo’s early light do not give his recovery circuit enough of the right pattern. The returned colors fade. Try the newest two or three pieces.';
  feedback('decoder-feedback', `Recovery score: ${fmt(d.fidelity, 3)} out of 1. ${success ? 'Bo has the right pieces.' : 'Bo needs a better catch.'}`, success ? 'correct' : 'surprise');
  if (success) { state.recoveredFidelity = d.fidelity; markComplete(1); }
});
$('emit').addEventListener('click', () => {
  if (state.pagek >= 6) return;
  const before = state.pagek ? EXACT.page[predKey()][String(state.pagek)].S2_R : 0;
  const after = EXACT.page[predKey()][String(state.pagek + 1)].S2_R;
  state.pagek++; state.pageInspect = state.pagek;
  const change = after >= before ? 'more mixed' : 'less mixed';
  feedback('page-feedback', `Spark ${state.pagek} escaped. The light now looks ${change}. ${state.pagek === 6 ? 'You have the full trail.' : 'Tap again to release the next spark.'}`, state.pagek === 6 ? 'correct' : '');
  if (state.pagek === 6) markComplete(2);
  render();
});
$('reset-emission').addEventListener('click', () => {
  state.pagek = 0; state.pageInspect = 0;
  feedback('page-feedback', 'Replay reset. Tap the hole to release the first spark.');
  render();
});
$('page').addEventListener('click', (event) => {
  const canvas = $('page'), rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * canvas.width / rect.width;
  state.pageInspect = Math.max(0, Math.min(state.pagek, Math.round((x - 52) / (canvas.width - 70) * 6)));
  render();
});
$('control').addEventListener('change', (event) => { state.control = event.target.checked; render(); });
$('measured').addEventListener('change', (event) => { state.measured = event.target.checked; render(); });
$('mapk').addEventListener('input', (event) => {
  state.mapk = +event.target.value; $('mapk-v').textContent = event.target.value;
  state.selection = new Set([...state.selection].filter((q) => q >= 7 - state.mapk));
  render();
});
$('radiation-chips').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-qubit]'); if (!button) return;
  const q = +button.dataset.qubit;
  state.selection.has(q) ? state.selection.delete(q) : state.selection.add(q);
  render();
});
$('radiation-chips').addEventListener('dragstart', (event) => {
  const button = event.target.closest('button[data-qubit]'); if (!button) return;
  event.dataTransfer.setData('text/plain', button.dataset.qubit);
  event.dataTransfer.effectAllowed = 'copy';
});
$('scanner-target').addEventListener('dragover', (event) => { event.preventDefault(); event.currentTarget.classList.add('drag-over'); });
$('scanner-target').addEventListener('dragleave', (event) => event.currentTarget.classList.remove('drag-over'));
$('scanner-target').addEventListener('drop', (event) => {
  event.preventDefault(); event.currentTarget.classList.remove('drag-over');
  const q = Number(event.dataTransfer.getData('text/plain'));
  if (q >= 1 && q <= 6) { state.selection.add(q); render(); }
});
$('select-all').addEventListener('click', () => { state.selection = new Set(Array.from({ length: state.mapk }, (_, j) => 6 - j)); render(); });
$('clear-selection').addEventListener('click', () => { state.selection.clear(); render(); });
$('map').addEventListener('click', (event) => {
  const canvas = $('map'), rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * canvas.width / rect.width, y = (event.clientY - rect.top) * canvas.height / rect.height;
  const cell = state.mapCells.find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
  if (cell) { state.selection = new Set(cell.S); render(); }
});
document.querySelectorAll('[data-weather]').forEach((button) => button.addEventListener('click', () => {
  setSource(button.dataset.weather);
  feedback('environment-feedback', `${button.dataset.weather === 'forte-1' ? 'Gentle haze' : 'Thick fog'} selected. Open the side channel to see what reaches the surroundings.`);
}));
$('open-hatch').addEventListener('click', () => {
  const model = environmentModel();
  if (!model) { feedback('environment-feedback', 'Choose gentle haze or thick fog first.', 'surprise'); return; }
  state.envOpened = true; state.finalModel = model; state.envk = 6; $('envk').value = '6'; $('envk-v').textContent = '6';
  const values = EXACT.environment[model].rows['6'];
  feedback('environment-feedback', `Secret signal outside: ${fmt(values.I2_NE)} out of 2. In released light: ${fmt(values.I2_NR)}. The outside makes things messier without learning much of the secret in this model.`, 'correct');
  markComplete(4); render();
});
$('envk').addEventListener('input', (event) => { state.envk = +event.target.value; $('envk-v').textContent = event.target.value; render(); });
$('play').addEventListener('click', () => {
  clearTimeout(state.playTimer);
  $('play').disabled = true;
  let k = 1;
  const tick = () => {
    state.envk = k; $('envk').value = k; $('envk-v').textContent = k; render();
    if (++k <= 6) state.playTimer = setTimeout(tick, 800);
    else $('play').disabled = false;
  };
  tick();
});
$('show-finale').addEventListener('click', () => {
  if (state.completed.size !== 4 || !state.envOpened) return;
  const model = state.finalModel || 'haze', values = EXACT.environment[model].rows['6'];
  $('final-fidelity').textContent = fmt(state.recoveredFidelity, 3);
  $('final-light-label').textContent = `Secret signal in light · ${model} test`;
  $('final-outside-label').textContent = `Secret signal outside · ${model} test`;
  $('final-radiation').textContent = `${fmt(values.I2_NR)} / 2`;
  $('final-environment').textContent = `${fmt(values.I2_NE)} / 2`;
  $('finale').hidden = false;
  updateJourney();
  $('finale').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('revisit').addEventListener('click', () => switchChapter(1));
$('check-env').addEventListener('click', runEnvironment);
$('sample-env').addEventListener('click', runEnvironmentSample);
$('rerun').addEventListener('click', () => runLive());
render();

// ------------------------------------------------------------ the one live job of this Run
async function runLive() {
  const status = $('status');
  try {
    state.info = JSON.parse(String(await bh.backend_info.callPromising(backend)));
    const size = JSON.parse(String(await bh.plan_size.callPromising(backend)));
    const seed = Math.floor(Math.random() * 1e9);
    status.textContent = `Running one job on ${state.info.label}: Page curve at k = 2, 4, 6 (${size.n_unitaries} random measurement`
      + ` settings each, ${size.page_shots} shots) and the 13-qubit decoder (${size.decoder_shots} shots per setting)…`;
    $('rerun').disabled = true;
    const t0 = performance.now();
    state.live = JSON.parse(String(await bh.live_job.callPromising(backend, size.n_unitaries, size.page_shots, size.decoder_shots, seed)));
    const live = $('src-live'); live.disabled = false;
    if (!state.userSelectedSource && !state.decoderRevealed && state.pagek === 0 && !state.envOpened) {
      live.checked = true; state.src = 'live'; state.measured = true; $('measured').checked = true;
    }
    const p6 = state.live.page['6'], dec = state.live.decoder;
    status.textContent = `Live: ${state.info.label} · ${state.live.circuits} circuits, ${state.live.total_shots.toLocaleString()} shots in one job`
      + ` (${((performance.now() - t0) / 1000).toFixed(0)} s) · I₂(N:R) at k = 6: ${fmt(p6.I2)} ± ${fmt(p6.I2_err)} · decoder fidelity ${fmt(dec.fidelity, 3)}`;
    console.log(`live job on ${state.info.label}: seed ${seed}; S2(R) k=2,4,6 = ${['2', '4', '6'].map((k) => fmt(state.live.page[k].S2_R)).join(', ')};`
      + ` I2 = ${['2', '4', '6'].map((k) => fmt(state.live.page[k].I2)).join(', ')}; decoder F = ${fmt(dec.fidelity, 3)}, P_EPR = ${fmt(dec.p_epr, 3)}`);
    $('rerun').disabled = state.info.ionq;
    render();
  } catch (err) {
    status.textContent = `Live job failed (${err}). The chapters still show the shipped data.`;
    console.log(String(err));
  }
}
await runLive();
