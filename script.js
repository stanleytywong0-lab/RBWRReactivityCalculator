const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;   
const GAME_SCALING = 0.00025;

// Cross Geometry (Top-Down 2D View — 24 active rods)
const MASK = [
  [0,0,1,1,0,0],
  [0,1,1,1,1,0],
  [1,1,1,1,1,1],
  [1,1,1,1,1,1],
  [0,1,1,1,1,0],
  [0,0,1,1,0,0]
];
const ROWS = 6, COLS = 6;
const ACTIVE_IDX = {};
const ACTIVE_COORDS = [];
let cellCount = 0;

for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    if (MASK[r][c]) {
      ACTIVE_IDX[`${r},${c}`] = cellCount;
      ACTIVE_COORDS.push({r, c, idx: cellCount});
      cellCount++;
    }
  }
}

const NUM_CELLS = 24;
const MAX_PER_CELL = 1000000000000 / NUM_CELLS;
const IDLE_PER_CELL = 1000 / NUM_CELLS;

// Tuned per-cell neutron yield (replaces the PDF's 2.0 example constant)
const BASE_SF_MULT = 3.518;

function gameMinToRealSec(gm) { return gm * 60.0 / GAME_SECONDS_PER_REAL_SECOND; }
function realSecToGameMin(rs) { return rs * GAME_SECONDS_PER_REAL_SECOND / 60.0; }
function getVal(id) { return parseFloat(document.getElementById(id).value); }

function showError(msg) {
  const el = document.getElementById('errorMsg');
  el.textContent = msg;
  el.classList.add('visible');
}
function hideError() { document.getElementById('errorMsg').classList.remove('visible'); }

function validateRange(value, min, max, name) {
  if (isNaN(value)) return `${name} is empty. Please enter a number.`;
  if (value < min || value > max) return `${name} must be between ${min} and ${max}.`;
  return null;
}

// ══════════════════════════════════════════════
// Neighbor Precomputation (2D Surface, active-only)
// ══════════════════════════════════════════════
const NEIGHBORS = Array(NUM_CELLS).fill(null).map(() => ({ list: [], missing_weight: 0 }));

for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    if (!MASK[r][c]) continue;
    const list = [];
    const addIfActive = (nr, nc, w) => {
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && MASK[nr][nc]) {
        list.push({ r: nr, c: nc, w: w, idx: ACTIVE_IDX[`${nr},${nc}`] });
      }
    };
    addIfActive(r-1, c, 1/6);
    addIfActive(r+1, c, 1/6);
    addIfActive(r, c-1, 1/6);
    addIfActive(r, c+1, 1/6);
    addIfActive(r-1, c-1, 1/12);
    addIfActive(r-1, c+1, 1/12);
    addIfActive(r+1, c-1, 1/12);
    addIfActive(r+1, c+1, 1/12);

    let total_weight = 0;
    list.forEach(n => total_weight += n.w);
    const missing_weight = 1.0 - total_weight;
    const idx = ACTIVE_IDX[`${r},${c}`];
    NEIGHBORS[idx] = { list, missing_weight };
  }
}

// ══════════════════════════════════════════════
// RBMK Rod Groups Mapping (2D cross positions)
// ══════════════════════════════════════════════
const RBMK_GROUPS = [];
for (let i = 0; i < NUM_CELLS; i++) {
  const {r, c} = ACTIVE_COORDS[i];
  let group = 'None';
  if ((r===2||r===3) && (c===2||c===3)) group = 'Center';
  else if ((r===1||r===4) && (c===1||c===4)) group = 'Corner';
  else if (((r===1||r===4) && (c===2||c===3)) || ((r===2||r===3) && (c===1||c===4))) group = 'MiddleRing';
  else if ((r===0 && (c===2||c===3)) || (r===5 && (c===2||c===3)) || ((r===2||r===3) && (c===0||c===5))) group = 'OuterEdge';
  RBMK_GROUPS.push(group);
}

// ══════════════════════════════════════════════
// Reactor Type Physics
// ══════════════════════════════════════════════
function onReactorTypeChange() {
  const type = document.getElementById('reactorType').value;
  const natEl = document.getElementById('natCircOut');
  const recircWarn = document.getElementById('rmkRecircWarning');
  
  if (type === 'Stable') natEl.textContent = "Natural Circulation: Minimal";
  else if (type === 'Classic') natEl.textContent = "Natural Circulation: Moderate";
  else if (type === 'Self-Circulating') natEl.textContent = "Natural Circulation: High";
  else if (type === 'RBMK') natEl.textContent = "Natural Circulation: Variable";

  recircWarn.style.display = (type === 'RBMK') ? 'block' : 'none';
}

// ══════════════════════════════════════════════
// UI Helpers
// ══════════════════════════════════════════════
function toggleSimMode() {
  const mode = document.querySelector('input[name="simMode"]:checked').value;
  document.getElementById('speedPanel').style.display = mode === 'dynamic' ? 'block' : 'none';
}

function onTimeUnitChange() {
  const unit = document.getElementById('timeUnit').value;
  document.getElementById('scheduleLabel').textContent = 
    `Power Schedule (${unit === 'real' ? 'real-min' : 'game-min'} @ APRM %)`;
  document.querySelectorAll('.schedule-row input[type="number"]').forEach((input, index) => {
    if (index % 2 === 0) input.placeholder = unit === 'real' ? 'real-min' : 'game-min';
  });
  updateRealTimePreview();
}

function updateRealTimePreview() {
  const unit = document.getElementById('timeUnit').value;
  const label = document.getElementById('durLabel');
  const mins = getVal('minutes');
  
  if (unit === 'real') {
    label.textContent = '(real-min)';
    if (!isNaN(mins) && mins > 0) {
      const gameMins = realSecToGameMin(mins * 60);
      document.getElementById('realTimeOut').textContent = `≈ ${gameMins.toFixed(1)} game-min simulated`;
    } else {
      document.getElementById('realTimeOut').textContent = '≈ — game-min';
    }
  } else {
    label.textContent = '(game-min)';
    if (!isNaN(mins) && mins > 0) {
      const rs = gameMinToRealSec(mins);
      document.getElementById('realTimeOut').textContent = `≈ ${rs.toFixed(1)} real-sec (${(rs/60).toFixed(2)} real-min)`;
    } else {
      document.getElementById('realTimeOut').textContent = '≈ — real-sec';
    }
  }
}

function updatePreviews() {
  const aprm = getVal('aprm');
  const temp = getVal('temp');
  const type = document.getElementById('reactorType').value;

  if (!isNaN(aprm)) {
    const baseVoid = type === 'RBMK' ? 1.0 + 0.3 * (aprm/100) : 1.0 - (type === 'Stable' ? 0.4 : type === 'Self-Circulating' ? 0.2 : 0.3) * (aprm/100);
    document.getElementById('baseVoidOut').textContent = `Base Void Coeff: ${baseVoid.toFixed(4)}`;
  } else {
    document.getElementById('baseVoidOut').textContent = 'Base Void Coeff: —';
  }
  if (!isNaN(temp)) {
    const d = calcWaterDensity(temp);
    document.getElementById('densityOut').textContent = `Water Density: ${d.toFixed(1)} kg/m³`;
  } else {
    document.getElementById('densityOut').textContent = 'Water Density: —';
  }
}

['aprm','recirc','temp'].forEach(id => {
  document.getElementById(id).addEventListener('input', updatePreviews);
});
document.getElementById('minutes').addEventListener('input', updateRealTimePreview);

// ══════════════════════════════════════════════
// Reset & Save System
// ══════════════════════════════════════════════
function clearInputs() {
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('baseVoidOut').textContent = 'Base Void Coeff: —';
  document.getElementById('densityOut').textContent = 'Water Density: —';
  hideError();
}

function resetAll() {
  clearInputs();
  document.getElementById('snapshotPanel').classList.remove('visible');
  document.getElementById('transientPanel').classList.remove('visible');
  document.getElementById('transientResults').classList.remove('visible');
  document.getElementById('transientResults').innerHTML = '';
  document.getElementById('saveBanner').style.display = 'none';
  
  if (window.liveInterval) clearInterval(window.liveInterval);
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  document.getElementById('reactorType').value = 'Classic';
  onReactorTypeChange();
  document.getElementById('aprm').value = '57.69';
  document.getElementById('recirc').value = '37';
  document.getElementById('temp').value = '287';
  document.getElementById('rods').value = '72.03';
  document.getElementById('fuel').value = '69.13';
  document.getElementById('xenon').value = '14.6';
  
  updatePreviews();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function saveResult() {
  if (!SNAPSHOT || !SNAPSHOT.agg_sf) return;
  const saveData = {
    timestamp: new Date().toLocaleString(),
    inputs: {
      type: document.getElementById('reactorType').value,
      aprm: document.getElementById('aprm').value,
      recirc: document.getElementById('recirc').value,
      temp: document.getElementById('temp').value,
      rods: document.getElementById('rods').value,
      fuel: document.getElementById('fuel').value,
      xenon: document.getElementById('xenon').value
    }
  };
  localStorage.setItem('rbwr_save', JSON.stringify(saveData));
  document.getElementById('saveBanner').style.display = 'block';
  document.getElementById('saveDateText').textContent = `Saved on: ${saveData.timestamp}`;
  alert('Calculation saved to your browser!');
}

function loadSave() {
  const saved = localStorage.getItem('rbwr_save');
  if (!saved) return;
  const data = JSON.parse(saved);
  if(data.inputs.type) document.getElementById('reactorType').value = data.inputs.type;
  document.getElementById('aprm').value = data.inputs.aprm;
  document.getElementById('recirc').value = data.inputs.recirc;
  document.getElementById('temp').value = data.inputs.temp;
  document.getElementById('rods').value = data.inputs.rods;
  document.getElementById('fuel').value = data.inputs.fuel;
  document.getElementById('xenon').value = data.inputs.xenon;
  
  onReactorTypeChange();
  updatePreviews();
  calculateSnapshot();
  document.getElementById('saveBanner').style.display = 'none';
}

function deleteSave() {
  localStorage.removeItem('rbwr_save');
  document.getElementById('saveBanner').style.display = 'none';
}

function checkSaveOnLoad() {
  const saved = localStorage.getItem('rbwr_save');
  if (saved) {
    const data = JSON.parse(saved);
    document.getElementById('saveBanner').style.display = 'block';
    document.getElementById('saveDateText').textContent = `Saved on: ${data.timestamp}`;
  }
}

// ══════════════════════════════════════════════
// Math Engine
// ══════════════════════════════════════════════
function calcWaterDensity(t) {
  return -0.000004467711 * t**3 - 0.000560288485 * t**2 - 0.429148844451 * t + 1010.035413387815;
}

function stepGrid(neutrons, iodine, xenon, type, recirc, rods, density, fuel, dt = 1.0) {
  const next_neutrons = new Float64Array(NUM_CELLS);
  const void_acc = new Float64Array(NUM_CELLS);
  const sf_arr = new Float64Array(NUM_CELLS);

  // 1. LOCAL Per-Cell Void (2D Surface)
  const recirc_frac = recirc / 100.0;
  for (let i = 0; i < NUM_CELLS; i++) {
    const local_frac = neutrons[i] / MAX_PER_CELL;
    let base = (type === 'RBMK') ? (1 + 0.3 * local_frac) : (1 - 0.3 * local_frac);
    
    let vc;
    if (type === 'Stable') vc = base + (1 - base) * Math.min(1, recirc_frac * 1.2);
    else if (type === 'Classic') vc = base + (1 - base) * recirc_frac;
    else if (type === 'Self-Circulating') vc = base + (1 - base) * (recirc_frac * 0.8);
    else vc = base; // RBMK
    
    void_acc[i] = Math.min(1.0, vc);
  }

  // 2. 2D Neutron Transfer (50% cut, 1/6 orth, 1/12 diag, 60% reflection)
  for (let i = 0; i < NUM_CELLS; i++) {
    const n = neutrons[i];
    const transfer = n * 0.5;
    next_neutrons[i] += n - transfer;
    
    let out_weight = 0;
    NEIGHBORS[i].list.forEach(nb => {
      next_neutrons[nb.idx] += transfer * nb.w;
      out_weight += nb.w;
    });
    
    const missing = 1.0 - out_weight;
    const reflected = transfer * missing * 0.6;
    next_neutrons[i] += reflected;
  }

  // 3. Reactivity & Power Update (Uniform Rods)
  const rod_term_base = 0.2 + (rods * 0.8 / 100.0);
  
  for (let i = 0; i < NUM_CELLS; i++) {
    let rod_term = rod_term_base; 
    
    if (type === 'RBMK' && rods >= 60 && rods <= 80) {
      const grp = RBMK_GROUPS[i];
      if (grp === 'OuterEdge') rod_term *= 0.2;
      else if (grp === 'MiddleRing') rod_term *= 0.8;
      else if (grp === 'Corner') rod_term *= 1.2;
      else if (grp === 'Center') rod_term *= 0.5;
    }

    const xenon_term = 1.0 - (xenon[i] / 4.5);
    
    // Tuned per-cell yield constant (3.518) — emergent from cross geometry
    let local_sf = BASE_SF_MULT * rod_term * (density / 1000) * (fuel / 100) * xenon_term * void_acc[i];
    
    if (type === 'RBMK') {
      local_sf -= (recirc / 100.0) * 1.5;
    }
    local_sf = Math.max(0.0001, local_sf);
    sf_arr[i] = local_sf;

    next_neutrons[i] = Math.max(0, local_sf * (next_neutrons[i] + IDLE_PER_CELL));
  }

  // 4. Xenon / Iodine Update
  for (let i = 0; i < NUM_CELLS; i++) {
    const p_frac = next_neutrons[i] / MAX_PER_CELL;
    
    iodine[i] += p_frac * GAME_SCALING;
    const decay = iodine[i] * GAME_SCALING;
    iodine[i] -= decay;
    xenon[i] += decay;
    xenon[i] -= (2.0/3.0) * xenon[i] * GAME_SCALING;
    xenon[i] -= p_frac * xenon[i] * GAME_SCALING;
    
    iodine[i] = Math.max(0, Math.min(4.5, iodine[i]));
    xenon[i] = Math.max(0, Math.min(4.5, xenon[i]));
  }

  return { next_neutrons, void_acc, sf_arr };
}

function reactorPeriod(sf) {
  if (sf <= 0) return NaN;
  if (Math.abs(sf - 1.0) < 1e-9) return Infinity;
  return 1.0 / Math.log(sf);
}

function criticalityCategory(sf) {
  if (sf > 1.05)  return { label: 'STRONGLY SUPERCRITICAL', cls: 'super', sym: '🔺🔺' };
  if (sf > 1.02)  return { label: 'SUPERCRITICAL', cls: 'super', sym: '🔺' };
  if (sf > 0.98)  return { label: 'CRITICAL (stable)', cls: 'critical', sym: '✅' };
  if (sf > 0.90)  return { label: 'SUBCRITICAL', cls: 'sub', sym: '🔻' };
  return { label: 'DEEPLY SUBCRITICAL', cls: 'deep-sub', sym: '🔻🔻' };
}

// ══════════════════════════════════════════════
// Snapshot Logic
// ══════════════════════════════════════════════
let SNAPSHOT = {};

function calculateSnapshot() {
  hideError();
  const type = document.getElementById('reactorType').value;
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const rods = getVal('rods');
  const fuel = getVal('fuel');
  const xenonPct = getVal('xenon');

  const errs = [
    validateRange(aprm, 0, 100, 'APRM'),
    validateRange(recirc, 0, 100, 'Recirculation'),
    validateRange(temp, 20, 360, 'Temperature'),
    validateRange(rods, 0, 100, 'Rods'),
    validateRange(fuel, 0, 100, 'Fuel'),
    validateRange(xenonPct, 0, 100, 'Xenon'),
  ].filter(e => e !== null);

  if (errs.length) { showError(errs[0]); return; }

  const density = calcWaterDensity(temp);
  const xenon01 = xenonPct / 100.0 * 4.5;
  const iodine01 = 0; 

  let neutrons = new Float64Array(NUM_CELLS).fill((aprm / 100) * MAX_PER_CELL);
  let iodine = new Float64Array(NUM_CELLS).fill(iodine01);
  let xenon = new Float64Array(NUM_CELLS).fill(xenon01);

  const old_total = neutrons.reduce((a, b) => a + b, 0);
  const res = stepGrid(neutrons, iodine, xenon, type, recirc, rods, density, fuel, 1.0);
  
  const total_neutrons = res.next_neutrons.reduce((a, b) => a + b, 0);
  const avg_cell_sf = res.sf_arr.reduce((a, b) => a + b, 0) / NUM_CELLS;
  
  // Net multiplication factor (accounts for cross-shape leakage)
  const net_mult = total_neutrons / old_total;
  const agg_sf = net_mult;
  
  let period = Infinity;
  if (old_total > 0 && total_neutrons > 0) {
      period = 1.0 / Math.log(net_mult);
  }
  
  const cat = criticalityCategory(agg_sf);
  
  let rate = 0;
  if (isFinite(period) && period !== 0) {
    rate = aprm / period;
  }

  SNAPSHOT = { type, aprm, recirc, temp, rods, fuel, xenonPct, xenon01,
               density, agg_sf, avg_cell_sf, period, cat, rate, neutrons: res.next_neutrons };

  const warnEl = document.getElementById('typeWarning');
  const rmkRodWarn = document.getElementById('rmkRodWarning');
  const rmkChecklist = document.getElementById('rmkChecklist');
  
  warnEl.style.display = 'block';
  if (type === 'Stable') {
    warnEl.textContent = "✅ Highly resistant to xenon/pressure fluctuations.";
    warnEl.style.background = 'rgba(62,207,142,0.15)';
    warnEl.style.color = 'var(--green)';
    warnEl.style.border = '1px solid var(--green)';
    rmkRodWarn.style.display = 'none';
    rmkChecklist.style.display = 'none';
  } else if (type === 'Classic') {
    warnEl.textContent = "⚖️ Balanced. Standard real-world BWR response.";
    warnEl.style.background = 'rgba(77,166,255,0.15)';
    warnEl.style.color = 'var(--accent)';
    warnEl.style.border = '1px solid var(--accent)';
    rmkRodWarn.style.display = 'none';
    rmkChecklist.style.display = 'none';
  } else if (type === 'Self-Circulating') {
    warnEl.textContent = "⚠️ Prone to thermal-hydraulic oscillations if recirculation is mismatched with power. Keep rod adjustments symmetrical.";
    warnEl.style.background = 'rgba(240,180,41,0.15)';
    warnEl.style.color = 'var(--yellow)';
    warnEl.style.border = '1px solid var(--yellow)';
    rmkRodWarn.style.display = 'none';
    rmkChecklist.style.display = 'none';
  } else if (type === 'RBMK') {
    warnEl.textContent = "🚨 DANGER: Positive void coefficient. Beware the Rod Inverse Effect (60-80% rods) and Inverse Recirculation (Increasing recirc drives power DOWN).";
    warnEl.style.background = 'rgba(231,76,60,0.15)';
    warnEl.style.color = 'var(--red)';
    warnEl.style.border = '1px solid var(--red)';
    
    rmkChecklist.style.display = 'block';
    rmkRodWarn.style.display = (rods >= 60 && rods <= 80) ? 'block' : 'none';
  }

  document.getElementById('factorTable').innerHTML = `
    <tr><td>Net Multiplication</td><td>${net_mult.toFixed(4)} (includes leakage)</td></tr>
    <tr><td>Avg Cell SF</td><td>${avg_cell_sf.toFixed(4)} (per-cell average)</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${(density/1000).toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${(fuel/100).toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenonPct.toFixed(1)}% / 4.5 = ${(1 - xenon01/4.5).toFixed(4)}</td></tr>
  `;

  document.getElementById('sfValue').textContent = (agg_sf * 100).toFixed(1) + '%';
  document.getElementById('sfValue').style.color = cat.cls === 'critical' ? 'var(--green)'
    : cat.cls === 'super' ? 'var(--red)' : 'var(--yellow)';

  const badge = document.getElementById('statusBadge');
  badge.className = 'status ' + cat.cls;
  badge.textContent = `${cat.sym}  ${cat.label}`;

  const pEl = document.getElementById('periodInfo');
  if (isFinite(period) && !isNaN(period)) {
    const dir = period > 0 ? 'doubling' : 'halving';
    pEl.innerHTML = `Reactor Period: <b>${period > 0 ? '+' : ''}${period.toFixed(2)} s</b> per e-fold`;
  } else if (period === Infinity) {
    pEl.innerHTML = `Reactor Period: <b>infinite</b> (stable)`;
  } else {
    pEl.textContent = '';
  }

  const rEl = document.getElementById('rateInfo');
  if (isFinite(rate)) {
    const color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
    rEl.innerHTML = `APRM Rate of Change: <span style="color:${color}"><b>${rate > 0 ? '+' : ''}${rate.toFixed(2)}% / sec</b></span>`;
  } else {
    rEl.textContent = '';
  }

  const gridEl = document.getElementById('gridDisplay');
  gridEl.innerHTML = '';
  
  // 1. First pass: find true min/max across active cells
  let min_pct = Infinity;
  let max_pct = -Infinity;
  
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (MASK[r][c]) {
        const idx = ACTIVE_IDX[`${r},${c}`];
        const p_frac = res.next_neutrons[idx] / MAX_PER_CELL;
        const p_pct = Math.min(100, p_frac * 100);
        if (p_pct < min_pct) min_pct = p_pct;
        if (p_pct > max_pct) max_pct = p_pct;
      }
    }
  }
  
  // 2. Color stops for a smooth diverging map (blue -> neutral -> red)
  const blue    = [37, 99, 235];   // low power  (edges)
  const neutral = [128, 128, 128]; // mid power
  const red     = [239, 68, 68];   // high power (center)
  
  const lerp = (a, b, t) => Math.round(a + (b - a) * t);
  const mix  = (c1, c2, t) =>
    `rgb(${lerp(c1[0], c2[0], t)}, ${lerp(c1[1], c2[1], t)}, ${lerp(c1[2], c2[2], t)})`;
  
  // 3. Second pass: render with continuous interpolation (no hard threshold)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!MASK[r][c]) {
        gridEl.innerHTML += `<div class="grid-cell" style="visibility: hidden;"></div>`;
      } else {
        const idx = ACTIVE_IDX[`${r},${c}`];
        const p_frac = res.next_neutrons[idx] / MAX_PER_CELL;
        const p_pct = Math.min(100, p_frac * 100);
  
        let color = 'var(--panel)';
  
        if (max_pct > min_pct) {
          // t = 0 at coldest (edge) -> 1 at hottest (center)
          const t = (p_pct - min_pct) / (max_pct - min_pct);
  
          // Smoothly blend blue->neutral for the low half, neutral->red for the high half
          color = (t < 0.5)
            ? mix(blue, neutral, t / 0.5)
            : mix(neutral, red, (t - 0.5) / 0.5);
        } else {
          color = 'rgb(128, 128, 128)'; // fallback if all cells identical
        }
  
        gridEl.innerHTML += `<div class="grid-cell" style="background: ${color};">${p_pct.toFixed(1)}%</div>`;
      }
    }
  }
  
  document.getElementById('snapshotImprovements').innerHTML =
    buildImprovementsHTML(agg_sf, recirc, type, rods);

  document.getElementById('snapshotPanel').classList.add('visible');
  document.getElementById('snapshotPanel').scrollIntoView({ behavior: 'smooth' });
}

function buildImprovementsHTML(sf, recirc, type, rods) {
  let html = `<div class="improvement"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    if (recirc > 0 && type === 'RBMK') {
      html += `<li>Recirc ${recirc.toFixed(0)}% → Lower: INCREASES reactivity</li>`;
    } else if (recirc < 100 && type !== 'RBMK') {
      html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: Adds reactivity</li>`;
    }
    html += `</ul></div>`;
    return html;
  }

  html += sf < 1
    ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>`
    : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;

  html += `<ul>`;

  if (recirc > 0 && type === 'RBMK') {
    html += `<li><b>1. Recirculation (RBMK):</b> Lowering recirculation INCREASES reactivity (Inverse Effect)</li>`;
  } else if (recirc < 100 && type !== 'RBMK') {
    html += `<li><b>1. Recirculation:</b> Increasing recirculation adds reactivity</li>`;
  }

  if (type === 'RBMK' && rods >= 60 && rods <= 80) {
      html += `<li><b>2. Control rods (RBMK):</b> Pulling PAST 80% will REMOVE the penalty and add reactivity.</li>`;
  } else {
      if (sf < 1.0 && rods < 100) {
        html += `<li><b>2. Control rods:</b> Pulling rods further out adds reactivity</li>`;
      }
  }

  html += `</ul></div>`;
  return html;
}

// ══════════════════════════════════════════════
// Transient Logic
// ══════════════════════════════════════════════
function showTransientPanel() {
  document.getElementById('transientPanel').classList.add('visible');
  document.getElementById('transientPanel').scrollIntoView({ behavior: 'smooth' });
}
function hideTransientPanel() {
  document.getElementById('transientPanel').classList.remove('visible');
}

document.querySelectorAll('input[name="behavior"]').forEach(r => {
  r.addEventListener('change', (e) => {
    document.getElementById('schedulePanel').style.display = e.target.value === 'intervene' ? 'block' : 'none';
    if (e.target.value === 'intervene' && document.querySelectorAll('.schedule-row').length === 0) {
      addScheduleRow();
    }
  });
});

function addScheduleRow() {
  const unit = document.getElementById('timeUnit').value;
  const placeholderText = unit === 'real' ? 'real-min' : 'game-min';
  
  const container = document.getElementById('scheduleRows');
  const row = document.createElement('div');
  row.className = 'schedule-row';
  row.style.cssText = 'display:flex;gap:8px;margin-bottom:8px;align-items:center;';
  row.innerHTML = `
    <input type="number" placeholder="${placeholderText}" value="10" min="0.1" max="600" step="0.1"
      style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">@</span>
    <input type="number" placeholder="APRM %" value="80" min="0" max="100" step="0.1"
      style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">%</span>
    <button class="secondary" style="padding:8px 12px;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(row);
}

let activeCharts = [];
let liveInterval = null;

function runTransient() {
  if (!SNAPSHOT.agg_sf) { showError('Please run the snapshot calculation first.'); return; }

  const iodinePct = getVal('iodine');
  const inputMins = getVal('minutes');
  const unit = document.getElementById('timeUnit').value;
  let gameMins = unit === 'real' ? realSecToGameMin(inputMins * 60) : inputMins;

  const errs = [validateRange(iodinePct, 0, 100, 'Iodine'), validateRange(gameMins, 0.1, 6000, 'Duration')].filter(e => e !== null);
  if (errs.length) { showError(errs[0]); return; }

  const behavior = document.querySelector('input[name="behavior"]:checked').value;
  const handsOff = behavior === 'handsoff';
  const simMode = document.querySelector('input[name="simMode"]:checked').value;
  
  let powers = [];
  if (handsOff) {
    const nSteps = Math.floor(gameMins * 60);
    for (let i = 0; i < nSteps; i++) powers.push(SNAPSHOT.aprm / 100.0);
  } else {
    const rows = document.querySelectorAll('.schedule-row');
    if (rows.length === 0) { showError('Add at least one schedule segment.'); return; }
    rows.forEach(row => {
      const inputs = row.querySelectorAll('input');
      let mins = parseFloat(inputs[0].value);
      const pct = parseFloat(inputs[1].value);
      if (isNaN(mins) || isNaN(pct)) return;
      if (unit === 'real') mins = realSecToGameMin(mins * 60);
      const nSteps = Math.floor(mins * 60);
      for (let i = 0; i < nSteps; i++) powers.push(pct / 100.0);
    });
  }

  if (powers.length === 0) { showError('No simulation steps generated.'); return; }

  if (liveInterval) clearInterval(liveInterval);
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  const iodine01 = iodinePct / 100.0 * 4.5;

  if (simMode === 'static') {
    const history = simulateStatic(iodine01, SNAPSHOT.xenon01, powers, SNAPSHOT.type, SNAPSHOT.recirc, SNAPSHOT.rods, SNAPSHOT.density, SNAPSHOT.fuel);
    renderStaticResults(history, SNAPSHOT, gameMins, handsOff);
    document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
  } else {
    const speed = parseFloat(document.querySelector('input[name="simSpeed"]:checked').value);
    renderDynamicUI(gameMins, handsOff);
    startDynamicSimulation(iodine01, SNAPSHOT.xenon01, powers, gameMins, speed, handsOff, SNAPSHOT.type, SNAPSHOT.recirc, SNAPSHOT.rods, SNAPSHOT.density, SNAPSHOT.fuel);
  }
}

function simulateStatic(iodine0, xenon0, powers, type, recirc, rods, density, fuel) {
  let neutrons = new Float64Array(NUM_CELLS).fill(powers[0] * MAX_PER_CELL);
  let iodine = new Float64Array(NUM_CELLS).fill(iodine0);
  let xenon = new Float64Array(NUM_CELLS).fill(xenon0);
  const history = [];
  
  for (let step = 0; step < powers.length; step++) {
    const target_aprm = powers[step];
    const current_total = neutrons.reduce((a, b) => a + b, 0);
    const current_aprm = current_total / (MAX_PER_CELL * NUM_CELLS);
    if (current_aprm > 0) {
        const scale = target_aprm / current_aprm;
        for (let i = 0; i < NUM_CELLS; i++) neutrons[i] *= scale;
    }

    const total_before = target_aprm * MAX_PER_CELL * NUM_CELLS;
    const res = stepGrid(neutrons, iodine, xenon, type, recirc, rods, density, fuel, 1.0);
    neutrons = res.next_neutrons;
    
    const total_n = neutrons.reduce((a, b) => a + b, 0);
    const net_mult = total_n / total_before;
    const agg_sf = net_mult;
    
    history.push({ t: step, agg_sf, total_n, iodine: Array.from(iodine), xenon: Array.from(xenon) });
  }
  return history;
}

function startDynamicSimulation(iodine0, xenon0, powers, totalGameMins, speed, handsOff, type, recirc, rods, density, fuel) {
  let step = 0;
  let neutrons = new Float64Array(NUM_CELLS).fill((powers[0]) * MAX_PER_CELL);
  let iodine = new Float64Array(NUM_CELLS).fill(iodine0);
  let xenon = new Float64Array(NUM_CELLS).fill(xenon0);
  
  const labels = [];
  const iodineData = [], xenonData = [], periodData = [];
  const ctxIodine = document.getElementById('liveChartIodine').getContext('2d');
  const ctxXenon = document.getElementById('liveChartXenon').getContext('2d');
  const ctxPeriod = document.getElementById('liveChartPeriod').getContext('2d');

  const getChartOptions = (yLabel) => ({
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false } },
    scales: {
      x: { title: { display: true, text: 'Time (game-min)' }, ticks: { maxTicksLimit: 10 } },
      y: { title: { display: true, text: yLabel } }
    }
  });

  const chartI = new Chart(ctxIodine, { type: 'line', data: { labels, datasets: [{ label: 'Iodine', data: iodineData, borderColor: '#a78bfa', borderWidth: 2, pointRadius: 0 }] }, options: getChartOptions('Iodine (%)') });
  const chartX = new Chart(ctxXenon, { type: 'line', data: { labels, datasets: [{ label: 'Xenon', data: xenonData, borderColor: '#3ecf8e', borderWidth: 2, pointRadius: 0 }] }, options: getChartOptions('Xenon (%)') });
  const chartP = new Chart(ctxPeriod, { type: 'line', data: { labels, datasets: [{ label: 'Period', data: periodData, borderColor: '#f0b429', borderWidth: 2, pointRadius: 0 }] }, options: getChartOptions('Period (s)') });
  
  activeCharts.push(chartI, chartX, chartP);

  const tickRateMs = 100;
  const gameSecPerTick = (tickRateMs / 1000) * GAME_SECONDS_PER_REAL_SECOND * speed;

  liveInterval = setInterval(() => {
    if (step >= powers.length) {
      clearInterval(liveInterval);
      document.getElementById('liveClock').textContent = "COMPLETE";
      return;
    }

    const stepsToSimulate = Math.max(1, Math.floor(gameSecPerTick));
    let res;
    for (let i = 0; i < stepsToSimulate; i++) {
        if (step >= powers.length) break;
        
        if (handsOff) {
            const target_aprm = powers[step];
            const current_total = neutrons.reduce((a, b) => a + b, 0);
            const current_aprm = current_total / (MAX_PER_CELL * NUM_CELLS);
            if (current_aprm > 0) {
                const scale = target_aprm / current_aprm;
                for (let j = 0; j < NUM_CELLS; j++) neutrons[j] *= scale;
            }
        }
        
        const total_before = neutrons.reduce((a, b) => a + b, 0);
        res = stepGrid(neutrons, iodine, xenon, type, recirc, rods, density, fuel, 1.0);
        neutrons = res.next_neutrons;
        const total_after = neutrons.reduce((a, b) => a + b, 0);
        const net_mult = total_after / total_before;
        
        const currentGameMin = step / 60;
        if (labels.length === 0 || currentGameMin >= parseFloat(labels[labels.length - 1]) + 0.1) {
            labels.push(currentGameMin.toFixed(1));
            const avg_iodine = iodine.reduce((a, b) => a + b, 0) / NUM_CELLS;
            const avg_xenon = xenon.reduce((a, b) => a + b, 0) / NUM_CELLS;
            iodineData.push(avg_iodine / 4.5 * 100);
            xenonData.push(avg_xenon / 4.5 * 100);
            
            const per = reactorPeriod(net_mult);
            periodData.push(isFinite(per) ? Math.max(-200, Math.min(200, per)) : 200);
        }
        step++;
    }

    if (!res) {
      res = stepGrid(neutrons, iodine, xenon, type, recirc, rods, density, fuel, 1.0);
      neutrons = res.next_neutrons;
    }
    
    const total_n = neutrons.reduce((a, b) => a + b, 0);
    const current_aprm = (total_n / (MAX_PER_CELL * NUM_CELLS)) * 100;
    const last_net_mult = window._lastNetMult || 1.0;
    const period = reactorPeriod(last_net_mult);
    const rate = current_aprm / period;
    
    const currentGameMin = step / 60;
    document.getElementById('liveClock').textContent = 
        `${currentGameMin.toFixed(1)} / ${totalGameMins.toFixed(1)} game-min`;

    document.getElementById('liveAPRM').textContent = current_aprm.toFixed(1) + '%';
    document.getElementById('livePeriod').textContent = isFinite(period) ? period.toFixed(1) + 's' : '∞';
    
    const rateEl = document.getElementById('liveRate');
    if (isFinite(rate)) {
        rateEl.textContent = (rate > 0 ? '+' : '') + rate.toFixed(2) + '%/s';
        rateEl.style.color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else {
        rateEl.textContent = '0.00%/s';
        rateEl.style.color = 'var(--muted)';
    }

    chartI.update(); chartX.update(); chartP.update();

  }, tickRateMs);
}

// ══════════════════════════════════════════════
// Result Rendering
// ══════════════════════════════════════════════
function renderDynamicUI(totalMins, handsOff) {
  const container = document.getElementById('transientResults');
  container.innerHTML = `
    <div class="panel" style="border-color: var(--accent);">
      <h2>Live Dynamic Simulation</h2>
      ${handsOff ? '<div style="color:var(--purple);font-size:0.8rem;margin-bottom:10px;">HANDS-OFF MODE</div>' : ''}
      
      <div class="live-clock" id="liveClock">0.0 / ${totalMins.toFixed(1)} game-min</div>
      
      <div class="live-stats">
        <div class="live-stat-box">
          <div class="label" style="font-size:0.75rem;color:var(--muted);">APRM</div>
          <div class="val" id="liveAPRM" style="color:var(--accent);">-</div>
        </div>
        <div class="live-stat-box">
          <div class="label" style="font-size:0.75rem;color:var(--muted);">Reactor Period</div>
          <div class="val" id="livePeriod" style="color:var(--yellow);">-</div>
        </div>
        <div class="live-stat-box">
          <div class="label" style="font-size:0.75rem;color:var(--muted);">APRM Rate</div>
          <div class="val" id="liveRate" style="color:var(--red);">-</div>
        </div>
      </div>

      <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div>
      <div class="graph-container"><canvas id="liveChartIodine"></canvas></div>

      <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div>
      <div class="graph-container"><canvas id="liveChartXenon"></canvas></div>

      <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s) (Capped at ±200s)</div>
      <div class="graph-container"><canvas id="liveChartPeriod"></canvas></div>
      
      <div class="btn-row" style="margin-top:16px; border-top: 1px solid var(--border); padding-top: 16px;">
        <button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset</button>
      </div>
    </div>
  `;
  container.classList.add('visible');
  document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
}

function renderStaticResults(history, snap, minutes, handsOff) {
  const container = document.getElementById('transientResults');
  let html = '';

  html += `<div class="panel">
    <h2>Simulation Graphs</h2>
    <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div>
    <div class="graph-container"><canvas id="chartIodine"></canvas></div>
    <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div>
    <div class="graph-container"><canvas id="chartXenon"></canvas></div>
    <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s) — Positive = Rising, Negative = Falling</div>
    <div class="graph-container"><canvas id="chartPeriod"></canvas></div>
  </div>`;

  const realSec = gameMinToRealSec(minutes);
  html += `<div class="panel">
    <h2>Transient Results (Timetable Log)</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;color:var(--muted);margin-bottom:8px;">
      Simulation: <b>${minutes.toFixed(1)} game-min</b> (you wait ~${realSec.toFixed(1)} real-sec / ${(realSec/60).toFixed(2)} real-min)
      ${handsOff ? ' · <span style="color:var(--purple);">HANDS-OFF</span>' : ''}
    </div>
    <table class="log">
      <thead><tr>
        <th>Time</th><th>Power</th><th>Iodine</th><th>Xenon</th>
        <th>Rate</th><th>Reactivity</th>
      </tr></thead><tbody>`;

  const reportEvery = Math.max(1, Math.floor(history.length / 16));
  for (let i = 0; i < history.length; i++) {
    if (i % reportEvery === 0 || i === history.length - 1) {
      const h = history[i];
      const sf = h.agg_sf;
      const per = reactorPeriod(sf);
      const h_power = (h.total_n / (MAX_PER_CELL * NUM_CELLS)) * 100;
      const rate = isFinite(per) && per !== 0 ? h_power / per : 0;
      
      const avg_iodine = h.iodine.reduce((a, b) => a + b, 0) / NUM_CELLS / 4.5 * 100;
      const avg_xenon = h.xenon.reduce((a, b) => a + b, 0) / NUM_CELLS / 4.5 * 100;
      
      const rateStr = isFinite(rate) ? ((rate > 0 ? '+' : '') + rate.toFixed(2) + '%/s') : '0.00%/s';
      const rateClr = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');

      html += `<tr>
        <td>${(h.t/60).toFixed(1)}m</td>
        <td>${h_power.toFixed(1)}%</td>
        <td>${avg_iodine.toFixed(1)}%</td>
        <td>${avg_xenon.toFixed(1)}%</td>
        <td style="color:${rateClr};">${rateStr}</td>
        <td style="color:${sf >= 1 ? 'var(--red)' : 'var(--yellow)'};font-weight:600;">${(sf*100).toFixed(1)}%</td>
      </tr>`;
    }
  }
  html += `</tbody></table></div>`;

  const first = history[0];
  const last = history[history.length - 1];
  const finalSf = last.agg_sf;
  const finalCat = criticalityCategory(finalSf);
  
  const avg_xe_first = first.xenon.reduce((a,b)=>a+b,0)/NUM_CELLS/4.5*100;
  const avg_xe_last = last.xenon.reduce((a,b)=>a+b,0)/NUM_CELLS/4.5*100;

  html += `<div class="panel">
    <h2>Transient Summary</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;margin-bottom:12px;">
      Game time: <b>${(last.t/60).toFixed(1)} game-min</b> ·
      Real-life wait: <b>~${gameMinToRealSec(last.t/60).toFixed(1)} real-sec</b>
    </div>
    <table class="factor-table">
      <tr><td></td><td><b>Start</b></td><td><b>End</b></td><td><b>Change</b></td></tr>
      <tr><td>Xenon</td><td>${avg_xe_first.toFixed(1)}%</td>
          <td>${avg_xe_last.toFixed(1)}%</td>
          <td style="color:${avg_xe_last>avg_xe_first?'var(--red)':'var(--yellow)'};">${(avg_xe_last-avg_xe_first).toFixed(1)}%</td></tr>
      <tr><td>Reactivity</td><td>${(first.agg_sf*100).toFixed(1)}%</td>
          <td>${(finalSf*100).toFixed(1)}%</td>
          <td style="color:${finalSf>first.agg_sf?'var(--red)':'var(--yellow)'};">${((finalSf-first.agg_sf)*100).toFixed(1)}%</td></tr>
    </table>
    <div class="status ${finalCat.cls}">Final: ${finalCat.sym} ${finalCat.label}</div>
  </div>`;

  html += `<div class="panel" style="text-align: center;">
    <button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset Calculator & Start Over</button>
  </div>`;

  container.innerHTML = html;
  container.classList.add('visible');

  const labels = [], iodineData = [], xenonData = [], periodData = [];
  const stepSize = Math.max(1, Math.floor(history.length / 200)); 
  
  for (let i = 0; i < history.length; i += stepSize) {
    labels.push((history[i].t / 60).toFixed(1));
    iodineData.push(history[i].iodine.reduce((a,b)=>a+b,0) / NUM_CELLS / 4.5 * 100);
    xenonData.push(history[i].xenon.reduce((a,b)=>a+b,0) / NUM_CELLS / 4.5 * 100);
    const p = reactorPeriod(history[i].agg_sf);
    periodData.push(isFinite(p) ? Math.max(-500, Math.min(500, p)) : 500);
  }

  const getChartOptions = (yLabel) => ({
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { title: { display: true, text: 'Time (game-min)' } },
      y: { title: { display: true, text: yLabel } }
    }
  });

  activeCharts.push(new Chart(document.getElementById('chartIodine').getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: iodineData, borderColor: '#a78bfa', borderWidth: 2, fill: true, backgroundColor: 'rgba(167,139,250,0.1)', pointRadius: 0 }] }, options: getChartOptions('Iodine (%)')
  }));
  activeCharts.push(new Chart(document.getElementById('chartXenon').getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: xenonData, borderColor: '#3ecf8e', borderWidth: 2, fill: true, backgroundColor: 'rgba(62,207,142,0.1)', pointRadius: 0 }] }, options: getChartOptions('Xenon (%)')
  }));
  activeCharts.push(new Chart(document.getElementById('chartPeriod').getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: periodData, borderColor: '#f0b429', borderWidth: 2, fill: true, backgroundColor: 'rgba(240,180,41,0.1)', pointRadius: 0 }] }, options: getChartOptions('Period (s)')
  }));
}

onReactorTypeChange();
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
