const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;
const GAME_SCALING = 0.00025;

// ══════════════════════════════════════════════
// Per-Mode Calibration Multipliers (CRITICAL)
// ══════════════════════════════════════════════
const MODE_CONSTANTS = {
  'Stable': 1.25,
  'Classic': 1.406,
  'Self-Circulating': 2.05,
  'RBMK': 1.0
};

// ══════════════════════════════════════════════
// Per-Mode Void & Pressure Physics Parameters
// ══════════════════════════════════════════════
const VOID_PARAMS = {
  'Stable':           { voidSlope: 0.4, voidEff: 1.2 },
  'Classic':          { voidSlope: 0.3, voidEff: 1.0 },
  'Self-Circulating': { voidSlope: 0.2, voidEff: 0.8 },
  'RBMK':             { voidSlope: 0.3, voidEff: 0.0 }
};

const PRESSURE_EFF = {
  'Stable': -0.15,
  'Classic': 0.0,
  'Self-Circulating': -0.25,
  'RBMK': 0.0
};

const PRESSURE_BASE_KPA = 7100;
const PRESSURE_RANGE_KPA = 10000;

function normalizePressure(kPa) {
  return (kPa - PRESSURE_BASE_KPA) / PRESSURE_RANGE_KPA;
}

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
// Reactor Type Change: Hide Steam Pressure in Classic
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

  const pressureField = document.getElementById('pressureField');
  if (pressureField) {
    pressureField.style.display = (type === 'Classic') ? 'none' : 'flex';
  }
}

// ══════════════════════════════════════════════
// 1D Physics
// ══════════════════════════════════════════════
function calcWaterDensity(t) {
  return -0.000004467711 * t**3 - 0.000560288485 * t**2 - 0.429148844451 * t + 1010.035413387815;
}

function calcVoidCoeff(aprmPct, recircPct, type) {
  const aprmFrac = aprmPct / 100.0;
  const recircFrac = recircPct / 100.0;
  const vp = VOID_PARAMS[type] || VOID_PARAMS.Classic;

  if (type === 'RBMK') {
    return 1.0 + 0.3 * aprmFrac; // Positive void coefficient
  }

  const base = 1.0 - vp.voidSlope * aprmFrac;
  return Math.min(1.0, base + (1.0 - base) * (recircFrac * vp.voidEff));
}

function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, pressure) {
  const rodTerm = 0.2 + (rods * 0.8 / 100.0);
  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - xenon01;

  const calibration = MODE_CONSTANTS[type] !== undefined ? MODE_CONSTANTS[type] : MODE_CONSTANTS.Classic;

  // Steam pressure effect only for non-Classic, non-RBMK modes.
  // At 7100 kPa baseline, pressureTerm = 1.0 (neutral).
  let pressureTerm = 1.0;
  if (type !== 'Classic' && type !== 'RBMK') {
    const pEff = PRESSURE_EFF[type] !== undefined ? PRESSURE_EFF[type] : 0.0;
    const pNorm = normalizePressure(pressure);
    pressureTerm = 1.0 + pEff * pNorm;
  }

  const rawSF = 2.0 * rodTerm * densityTerm * fuelTerm * xenonTerm * voidCoeff * pressureTerm;
  const sf = rawSF * calibration;
  return Math.max(0.0001, sf);
}

function reactorPeriod(sf) {
  if (sf <= 0) return NaN;
  if (Math.abs(sf - 1.0) < 1e-9) return Infinity;
  return 1.0 / Math.log(sf);
}

function realLifeEstimate(sf) {
  if (sf <= 0) return null;
  if (Math.abs(sf - 1.0) < 1e-9) return { period: Infinity, halfLife: Infinity, dir: 'stable' };
  const period = 1.0 / Math.log(sf);
  const halfLife = Math.abs(period) * Math.log(2);
  return { period, halfLife, dir: period > 0 ? 'doubling' : 'halving' };
}

function criticalityCategory(sf) {
  if (sf > 1.05)  return { label: 'STRONGLY SUPERCRITICAL', cls: 'super', sym: '🔺🔺' };
  if (sf > 1.02)  return { label: 'SUPERCRITICAL', cls: 'super', sym: '🔺' };
  if (sf > 0.98)  return { label: 'CRITICAL (stable)', cls: 'critical', sym: '✅' };
  if (sf > 0.90)  return { label: 'SUBCRITICAL', cls: 'sub', sym: '🔻' };
  return { label: 'DEEPLY SUBCRITICAL', cls: 'deep-sub', sym: '🔻🔻' };
}

// ══════════════════════════════════════════════
// Input Previews
// ══════════════════════════════════════════════
function updatePreviews() {
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const pressure = getVal('pressure');
  const type = document.getElementById('reactorType').value;
  const vp = VOID_PARAMS[type] || VOID_PARAMS.Classic;

  if (!isNaN(aprm)) {
    const baseVoid = type === 'RBMK' ? 1.0 + 0.3 * (aprm/100) : 1.0 - vp.voidSlope * (aprm/100);
    document.getElementById('baseVoidOut').textContent = `Base Void Coeff: ${baseVoid.toFixed(4)}`;

    if (!isNaN(recirc)) {
      const vc = calcVoidCoeff(aprm, recirc, type);
      document.getElementById('voidOut').textContent = `Void Coeff: ${vc.toFixed(4)}`;
    }
  } else {
    document.getElementById('baseVoidOut').textContent = 'Base Void Coeff: —';
  }

  if (!isNaN(temp)) {
    const d = calcWaterDensity(temp);
    document.getElementById('densityOut').textContent = `Water Density: ${d.toFixed(1)} kg/m³`;
  } else {
    document.getElementById('densityOut').textContent = 'Water Density: —';
  }

  if (document.getElementById('pressureOut')) {
    const pOut = document.getElementById('pressureOut');
    if (type === 'Classic') {
      pOut.textContent = 'Not used in Classic mode';
    } else if (isNaN(pressure)) {
      pOut.textContent = 'RBMK Base: 7100 kPa';
    } else {
      const pEff = PRESSURE_EFF[type] !== undefined ? PRESSURE_EFF[type] : 0.0;
      const pNorm = normalizePressure(pressure);
      const coeff = 1.0 + pEff * pNorm;
      pOut.textContent = `Pressure Coeff: ${coeff.toFixed(4)} (base 7100 kPa)`;
    }
  }
}

['aprm', 'recirc', 'temp', 'pressure'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updatePreviews);
});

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
document.getElementById('minutes').addEventListener('input', updateRealTimePreview);

// ══════════════════════════════════════════════
// Reset & Save System
// ══════════════════════════════════════════════
function clearInputs() {
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('baseVoidOut').textContent = 'Base Void Coeff: —';
  document.getElementById('voidOut').textContent = 'Void Coeff: —';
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
  document.getElementById('pressure').value = '7100';
  document.getElementById('rods').value = '72.03';
  document.getElementById('fuel').value = '69.13';
  document.getElementById('xenon').value = '14.6';

  updatePreviews();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function saveResult() {
  if (!SNAPSHOT || !SNAPSHOT.sf) return;
  const saveData = {
    timestamp: new Date().toLocaleString(),
    inputs: {
      type: document.getElementById('reactorType').value,
      aprm: document.getElementById('aprm').value,
      recirc: document.getElementById('recirc').value,
      temp: document.getElementById('temp').value,
      pressure: document.getElementById('pressure').value,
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
  if (data.inputs.type) document.getElementById('reactorType').value = data.inputs.type;
  document.getElementById('aprm').value = data.inputs.aprm;
  document.getElementById('recirc').value = data.inputs.recirc;
  document.getElementById('temp').value = data.inputs.temp;
  if (data.inputs.pressure) document.getElementById('pressure').value = data.inputs.pressure;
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
// Snapshot Logic (1D)
// ══════════════════════════════════════════════
let SNAPSHOT = {};

function calculateSnapshot() {
  hideError();
  const type = document.getElementById('reactorType').value;
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const pressure = getVal('pressure') || 7100;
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
  const voidCoeff = calcVoidCoeff(aprm, recirc, type);
  const xenon01 = xenonPct / 100.0;

  const sf = calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, pressure);
  const period = reactorPeriod(sf);
  const cat = criticalityCategory(sf);

  let rate = 0;
  if (isFinite(period) && period !== 0) {
    rate = aprm / period;
  }

  SNAPSHOT = { type, aprm, recirc, temp, pressure, rods, fuel, xenonPct, xenon01,
               density, voidCoeff, sf, period, cat, rate };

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
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(2)}×0.8/100 = ${(0.2 + rods*0.8/100).toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${(density/1000).toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${(fuel/100).toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${(1 - xenon01).toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (${type})</td></tr>
    <tr><td>Calibration</td><td>× ${MODE_CONSTANTS[type]}</td></tr>
  `;

  document.getElementById('sfValue').textContent = (sf * 100).toFixed(1) + '%';
  document.getElementById('sfValue').style.color = cat.cls === 'critical' ? 'var(--green)'
    : cat.cls === 'super' ? 'var(--red)' : 'var(--yellow)';

  const badge = document.getElementById('statusBadge');
  badge.className = 'status ' + cat.cls;
  badge.textContent = `${cat.sym}  ${cat.label}`;

  const pEl = document.getElementById('periodInfo');
  if (isFinite(period) && !isNaN(period)) {
    const dir = period > 0 ? 'doubling' : 'halving';
    pEl.innerHTML = `Reactor Period: <b>${period > 0 ? '+' : ''}${period.toFixed(2)} s</b> per e-fold
      (power ${dir} every ${(Math.abs(period) * Math.log(2)).toFixed(2)} s)`;
  } else if (period === Infinity) {
    pEl.innerHTML = `Reactor Period: <b>infinite</b> (stable)`;
  } else {
    pEl.textContent = '';
  }

  const rEl = document.getElementById('rateInfo');
  if (isFinite(rate)) {
    const color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
    rEl.innerHTML = `APRM Rate of Change: <span style="color:${color}"><b>${rate > 0 ? '+' : ''}${rate.toFixed(3)}% / sec</b></span>`;
  } else {
    rEl.textContent = '';
  }

  const rl = realLifeEstimate(sf);
  const rlEl = document.getElementById('realLifeInfo');
  if (rl) {
    if (rl.dir === 'stable') {
      rlEl.textContent = 'Real-life (physics): power is stable.';
    } else {
      rlEl.textContent = `Real-life (physics): power ${rl.dir} every ${rl.halfLife.toFixed(2)} s (e-fold period ${rl.period > 0 ? '+' : ''}${rl.period.toFixed(2)} s).`;
    }
  }

  document.getElementById('snapshotImprovements').innerHTML =
    buildImprovementsHTML(sf, recirc, type, rods);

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
    html += `<li><b>1. Recirculation (RBMK):</b> Lowering recirculation INCREASES reactivity</li>`;
  } else if (recirc < 100 && type !== 'RBMK') {
    html += `<li><b>1. Recirculation:</b> Increasing recirculation adds reactivity</li>`;
  }

  if (type === 'RBMK' && rods >= 60 && rods <= 80) {
    html += `<li><b>2. Control rods (RBMK):</b> Pulling PAST 80% will REMOVE the penalty</li>`;
  } else if (sf < 1.0 && rods < 100) {
    html += `<li><b>2. Control rods:</b> Pulling rods further out adds reactivity</li>`;
  }
  html += `</ul></div>`;
  return html;
}

// ══════════════════════════════════════════════
// Transient Logic (1D Iodine/Xenon loop)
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

function simulate1D(iodine0, xenon0, powers, type, recirc, rods, density, fuel, pressure) {
  let iodine = iodine0;
  let xenon = xenon0;
  const history = [];

  for (let step = 0; step < powers.length; step++) {
    const power = powers[step];
    iodine += power * GAME_SCALING;
    const iodineDecay = iodine * GAME_SCALING;
    iodine -= iodineDecay;
    xenon += iodineDecay;
    xenon -= (2.0 / 3.0) * xenon * GAME_SCALING;
    xenon -= power * xenon * GAME_SCALING;

    iodine = Math.max(0, Math.min(1, iodine));
    xenon = Math.max(0, Math.min(1, xenon));

    const vc = calcVoidCoeff(power * 100, recirc, type);
    const sf = calcSomeFactors(rods, density, fuel, xenon, vc, type, pressure);
    history.push({ t: step, power, iodine, xenon, sf });
  }
  return history;
}

function runTransient() {
  if (!SNAPSHOT.sf) { showError('Please run the snapshot calculation first.'); return; }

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

  const iodine01 = iodinePct / 100.0;

  if (simMode === 'static') {
    const history = simulate1D(iodine01, SNAPSHOT.xenon01, powers, SNAPSHOT.type, SNAPSHOT.recirc, SNAPSHOT.rods, SNAPSHOT.density, SNAPSHOT.fuel, SNAPSHOT.pressure);
    renderStaticResults(history, SNAPSHOT, gameMins, handsOff);
    document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
  } else {
    const speed = parseFloat(document.querySelector('input[name="simSpeed"]:checked').value);
    renderDynamicUI(gameMins, handsOff);
    startDynamicSimulation(iodine01, SNAPSHOT.xenon01, powers, gameMins, speed, handsOff);
  }
}

function startDynamicSimulation(iodine0, xenon0, powers, totalGameMins, speed, handsOff) {
  let step = 0;
  let iodine = iodine0;
  let xenon = xenon0;

  const labels = [], iodineData = [], xenonData = [], periodData = [];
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
    let curSf = 1.0;

    for (let i = 0; i < stepsToSimulate; i++) {
      if (step >= powers.length) break;
      const power = powers[step];

      iodine += power * GAME_SCALING;
      const decay = iodine * GAME_SCALING;
      iodine -= decay;
      xenon += decay;
      xenon -= (2.0/3.0) * xenon * GAME_SCALING;
      xenon -= power * xenon * GAME_SCALING;
      iodine = Math.max(0, Math.min(1, iodine));
      xenon = Math.max(0, Math.min(1, xenon));

      const vc = calcVoidCoeff(power * 100, SNAPSHOT.recirc, SNAPSHOT.type);
      curSf = calcSomeFactors(SNAPSHOT.rods, SNAPSHOT.density, SNAPSHOT.fuel, xenon, vc, SNAPSHOT.type, SNAPSHOT.pressure);

      const currentGameMin = step / 60;
      if (labels.length === 0 || currentGameMin >= parseFloat(labels[labels.length - 1]) + 0.1) {
        labels.push(currentGameMin.toFixed(1));
        iodineData.push(iodine * 100);
        xenonData.push(xenon * 100);
        const per = reactorPeriod(curSf);
        periodData.push(isFinite(per) ? Math.max(-200, Math.min(200, per)) : 200);
      }
      step++;
    }

    const per = reactorPeriod(curSf);
    const curPowerPct = (step < powers.length ? powers[step] : powers[powers.length - 1]) * 100;
    const rate = curPowerPct / per;

    document.getElementById('liveClock').textContent =
      `${(step/60).toFixed(1)} / ${totalGameMins.toFixed(1)} game-min`;

    document.getElementById('liveAPRM').textContent = curPowerPct.toFixed(1) + '%';
    document.getElementById('livePeriod').textContent = isFinite(per) ? per.toFixed(1) + 's' : '∞';

    const rateEl = document.getElementById('liveRate');
    if (isFinite(rate)) {
      rateEl.textContent = (rate > 0 ? '+' : '') + rate.toFixed(3) + '%/s';
      rateEl.style.color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else {
      rateEl.textContent = '0.000%/s';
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
      <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s)</div>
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
    <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s)</div>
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
      const per = reactorPeriod(h.sf);
      const rate = isFinite(per) && per !== 0 ? (h.power * 100) / per : 0;
      const rateStr = isFinite(rate) ? ((rate > 0 ? '+' : '') + rate.toFixed(3) + '%/s') : '0.000%/s';
      const rateClr = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');

      html += `<tr>
        <td>${(h.t/60).toFixed(1)}m</td>
        <td>${(h.power*100).toFixed(1)}%</td>
        <td>${(h.iodine*100).toFixed(1)}%</td>
        <td>${(h.xenon*100).toFixed(1)}%</td>
        <td style="color:${rateClr};">${rateStr}</td>
        <td style="color:${h.sf >= 1 ? 'var(--red)' : 'var(--yellow)'};font-weight:600;">${(h.sf*100).toFixed(1)}%</td>
      </tr>`;
    }
  }
  html += `</tbody></table></div>`;

  const first = history[0];
  const last = history[history.length - 1];
  const finalCat = criticalityCategory(last.sf);

  html += `<div class="panel">
    <h2>Transient Summary</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;margin-bottom:12px;">
      Game time: <b>${(last.t/60).toFixed(1)} game-min</b> ·
      Real-life wait: <b>~${gameMinToRealSec(last.t/60).toFixed(1)} real-sec</b>
    </div>
    <table class="factor-table">
      <tr><td></td><td><b>Start</b></td><td><b>End</b></td><td><b>Change</b></td></tr>
      <tr><td>Xenon</td><td>${(snap.xenon01*100).toFixed(1)}%</td>
          <td>${(last.xenon*100).toFixed(1)}%</td>
          <td style="color:${last.xenon>snap.xenon01?'var(--red)':'var(--yellow)'};">${((last.xenon-snap.xenon01)*100).toFixed(1)}%</td></tr>
      <tr><td>Reactivity</td><td>${(snap.sf*100).toFixed(1)}%</td>
          <td>${(last.sf*100).toFixed(1)}%</td>
          <td style="color:${last.sf>snap.sf?'var(--red)':'var(--yellow)'};">${((last.sf-snap.sf)*100).toFixed(1)}%</td></tr>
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
    iodineData.push(history[i].iodine * 100);
    xenonData.push(history[i].xenon * 100);
    const p = reactorPeriod(history[i].sf);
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

function onTimeUnitChange() {
  const unit = document.getElementById('timeUnit').value;
  document.getElementById('scheduleLabel').textContent =
    `Power Schedule (${unit === 'real' ? 'real-min' : 'game-min'} @ APRM %)`;
  document.querySelectorAll('.schedule-row input[type="number"]').forEach((input, index) => {
    if (index % 2 === 0) input.placeholder = unit === 'real' ? 'real-min' : 'game-min';
  });
  updateRealTimePreview();
}

function toggleSimMode() {
  const mode = document.querySelector('input[name="simMode"]:checked').value;
  document.getElementById('speedPanel').style.display = mode === 'dynamic' ? 'block' : 'none';
}

// Init
onReactorTypeChange();
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
