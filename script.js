const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;
const GAME_SCALING = 0.00025;

const MODE_CONSTANTS = {
  'Stable': 1.43,
  'Classic': 1.406,
  'Self-Circulating': 2.05,
  'RBMK': 1.0
};

const LIVE_API_URL = 'https://rbwr.hotment.dev/api/public/servers';

// ══════════════════════════════════════════════
// State flags
// ══════════════════════════════════════════════
let liveUpdateInterval = null;
let liveUpdateActive = false;
let lastUpdatedAt = null;
let lastUpdatedInterval = null;
let previousAPRM = null;
let currentLiveJobId = null;
let currentLiveUnit = 'Unit1';
let isLiveRefresh = false;

let dynamicSimRunning = false;
let currentDynamicSpeed = 1;
let currentTransientHandsOff = true;
let currentTransientGameMins = 30;
let stopwatchStopped = false;

let staticTransientActive = false;
let staticTransientGameMins = 30;
let staticTransientHandsOff = true;

let lockedFields = { aprm: false, xenon: false, iodine: false, pressure: false, fuel: false };

// Fuel Auto-Burn State
let fuelBurnEnabled = false;
let fuelBurnInterval = null;
let fuelBurnMultiplier = 0.54; // Default from API

// Operator Activity & Behavioral Tracking
let prevRod = null;
let prevRecirc1 = null;
let prevRecirc2 = null;
let isReactorTouched = false;
let purePhysicsAPRMRate = 0;

let aprmHistory = [];
let behaviorVerdict = '—';
let behaviorConfidence = 0;

// Type Detection Toggle State
let typeDetectionEnabled = true;

// Global sim state (for graph continuity)
let simIodine = 0, simXenon = 0, simStep = 0;
let simLabels = [], simIodineData = [], simXenonData = [], simPeriodData = [];
let simChartI = null, simChartX = null, simChartP = null;
let simPowers = [];
let simInfMode = false;

let activeCharts = [];
let liveInterval = null;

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
// UI Mode Toggle
// ══════════════════════════════════════════════
function switchInputMode(mode) {
  const manualSection = document.getElementById('manualInputSection');
  const autoSection = document.getElementById('autoInputSection');
  const btnManual = document.getElementById('btnManual');
  const btnAuto = document.getElementById('btnAuto');

  if (mode === 'manual') {
    manualSection.style.display = 'block';
    autoSection.style.display = 'none';
    btnManual.style.background = 'var(--accent)';
    btnManual.style.color = 'white';
    btnAuto.style.background = 'var(--panel-2)';
    btnAuto.style.color = 'var(--text)';
    stopLiveUpdates();
    stopFuelBurnSimulation();
  } else {
    manualSection.style.display = 'none';
    autoSection.style.display = 'block';
    btnAuto.style.background = 'var(--accent)';
    btnAuto.style.color = 'white';
    btnManual.style.background = 'var(--panel-2)';
    btnManual.style.color = 'var(--text)';
  }
}

// ══════════════════════════════════════════════
// Field Lock System & Type Override
// ══════════════════════════════════════════════
function toggleFieldLock(field) {
  lockedFields[field] = !lockedFields[field];
  const btn = document.getElementById(`lockBtn_${field}`);
  const card = document.getElementById(`cardContainer_${field}`);
  const editInput = document.getElementById(`edit_${field}`);
  
  if (btn) {
    btn.textContent = lockedFields[field] ? '🔒' : '🔓';
    btn.title = lockedFields[field] ? 'Locked: Manual Input Active' : 'Unlocked: Syncing with API';
  }
  
  if (card) {
    if (lockedFields[field]) {
      card.classList.add('locked');
      const currentVal = document.getElementById(field).value;
      if (editInput) {
        editInput.value = currentVal;
        editInput.focus();
      }
    } else {
      card.classList.remove('locked');
    }
  }

  if (field === 'fuel') {
    const burnContainer = document.getElementById('fuelBurnContainer');
    if (burnContainer) {
      if (lockedFields.fuel) {
        burnContainer.style.display = 'flex'; 
      } else {
        burnContainer.style.display = 'none'; 
        if (fuelBurnEnabled) {
          toggleFuelBurn();
        }
      }
    }
  }
}

function applyCardEdit(field) {
  const editInput = document.getElementById(`edit_${field}`);
  const mainInput = document.getElementById(field);
  let val = parseFloat(editInput.value);
  
  if (isNaN(val)) return;

  mainInput.value = val;
  updatePreviews();
  
  isLiveRefresh = true; 
  calculateSnapshot();
  isLiveRefresh = false;
}

function applyTypeOverride() {
  const override = document.getElementById('autoTypeOverride').value;
  if (override === 'Auto') {
    if (currentLiveJobId) loadServerState(currentLiveJobId, currentLiveUnit, true);
  } else {
    document.getElementById('reactorType').value = override;
    onReactorTypeChange();
    updatePreviews();
    isLiveRefresh = true;
    calculateSnapshot();
    isLiveRefresh = false;

    const typeEl = document.getElementById('liveDetectedType');
    if (typeEl) {
      typeEl.textContent = `Detected Reactor Type: ${override} (Forced)`;
      if (override === 'RBMK') typeEl.style.color = 'var(--red)';
      else if (override === 'Self-Circulating') typeEl.style.color = 'var(--yellow)';
      else if (override === 'Stable') typeEl.style.color = 'var(--green)';
      else typeEl.style.color = 'var(--accent)';
    }
  }
}

// ══════════════════════════════════════════════
// Type Detection Toggle
// ══════════════════════════════════════════════
function toggleTypeDetection() {
  typeDetectionEnabled = !typeDetectionEnabled;
  const btn = document.getElementById('typeDetectToggleBtn');
  
  if (typeDetectionEnabled) {
    btn.textContent = '🔍 Detect: ON';
    btn.style.background = 'var(--green)';
    btn.style.color = 'white';
    // Immediately run a detection cycle to unfreeze
    if (currentLiveJobId) loadServerState(currentLiveJobId, currentLiveUnit, true);
  } else {
    btn.textContent = '🔍 Detect: OFF (Frozen)';
    btn.style.background = 'var(--yellow)';
    btn.style.color = 'black';
    
    const behEl = document.getElementById('liveBehaviorText');
    if (behEl) behEl.textContent = 'Detection Paused';
  }
}

// ══════════════════════════════════════════════
// Fuel Auto-Burn Simulation
// ══════════════════════════════════════════════
function toggleFuelBurn() {
  fuelBurnEnabled = !fuelBurnEnabled;
  const btn = document.getElementById('fuelBurnBtn');
  
  if (fuelBurnEnabled) {
    btn.textContent = '🔥 Fuel Auto-Burn: ON';
    btn.style.background = 'var(--orange)';
    btn.style.color = 'white';
    btn.style.borderColor = 'var(--orange)';
    startFuelBurnSimulation();
  } else {
    btn.textContent = '🔥 Fuel Auto-Burn: OFF';
    btn.style.background = 'var(--panel-2)';
    btn.style.color = 'var(--text)';
    btn.style.borderColor = 'var(--border)';
    stopFuelBurnSimulation();
  }
}

function startFuelBurnSimulation() {
  fuelBurnInterval = setInterval(() => {
    simulateFuelBurn();
  }, 1000);
}

function stopFuelBurnSimulation() {
  if (fuelBurnInterval) {
    clearInterval(fuelBurnInterval);
    fuelBurnInterval = null;
  }
}

function simulateFuelBurn() {
  const fuelInput = document.getElementById('fuel');
  
  let currentFuel = parseFloat(fuelInput.value);
  if (isNaN(currentFuel)) return;
  if (currentFuel <= 0) return;
  
  const burnRatePerHour = fuelBurnMultiplier * (100 / 11);
  const burnPerRealSecond = burnRatePerHour / 3600;
  
  currentFuel -= burnPerRealSecond;
  currentFuel = Math.max(0, currentFuel);
  
  fuelInput.value = currentFuel.toFixed(2);
  
  const cardFuel = document.getElementById('cardFuel');
  if (cardFuel) cardFuel.textContent = currentFuel.toFixed(2) + '%';
  
  updatePreviews();
  isLiveRefresh = true;
  calculateSnapshot();
  isLiveRefresh = false;
  
  const burnInfo = document.getElementById('fuelBurnInfo');
  if (burnInfo) burnInfo.textContent = `Burn rate: -${burnRatePerHour.toFixed(2)}% / hr (real time)`;
}

function updateFuelBurnMultiplier(newMultiplier) {
  fuelBurnMultiplier = newMultiplier;
}

// ══════════════════════════════════════════════
// Behavioral (Oscillation & Drop) Analysis
// ══════════════════════════════════════════════
function recordAndAnalyzeBehavior(data) {
  const now = Date.now();
  const rod = data['Avg. Rod'];
  const r1 = data.Recirc1;
  const r2 = data.Recirc2;
  const aprm = data.APRM;
  if (aprm == null) return;

  aprmHistory.push({ t: now, aprm, rod, r1, r2 });
  if (aprmHistory.length > 24) aprmHistory.shift();

  if (aprmHistory.length < 4) { behaviorVerdict = 'Collecting data…'; return; }

  const win = aprmHistory.slice(-12);
  const rates = [];
  for (let i = 1; i < win.length; i++) {
    const dt = (win[i].t - win[i-1].t) / 1000;
    if (dt > 0) rates.push((win[i].aprm - win[i-1].aprm) / dt);
  }
  if (rates.length < 3) { behaviorVerdict = 'Collecting data…'; return; }

  // 1. Count SIGN FLIPS (Oscillation check)
  const floor = 0.001;
  let flips = 0, lastSign = 0;
  for (const r of rates) {
    if (Math.abs(r) < floor) continue;
    const s = r > 0 ? 1 : -1;
    if (lastSign !== 0 && s !== lastSign) flips++;
    lastSign = s;
  }

  // 2. Check for ACCELERATING DROP (Self-Circ Signature)
  let isAcceleratingDrop = false;
  if (rates.length >= 3) {
    const recentRates = rates.slice(-3);
    const allNegative = recentRates.every(r => r < -0.002);
    const gettingSteeper = recentRates[recentRates.length - 1] < recentRates[0]; 
    if (allNegative && gettingSteeper) {
      isAcceleratingDrop = true;
    }
  }

  const vals = win.map(w => w.aprm);
  const amp = Math.max(...vals) - Math.min(...vals);

  const p = aprmHistory[aprmHistory.length - 2];
  const c = aprmHistory[aprmHistory.length - 1];
  const rodDelta = (p.rod != null && c.rod != null) ? Math.abs(c.rod - p.rod) : 0;
  const recDelta = (p.r1 != null && c.r1 != null ? Math.abs(c.r1 - p.r1) : 0)
                 + (p.r2 != null && c.r2 != null ? Math.abs(c.r2 - p.r2) : 0);
  const perturbed = rodDelta > 0.1 || recDelta > 0.5;

  // ── Classify ──
  if (isAcceleratingDrop) {
    behaviorVerdict = '📉 Accelerating Drop → Self-Circulating';
    behaviorConfidence = 85;
  } else if (flips >= 2 && amp > 1.0) {
    behaviorVerdict = '🌀 Oscillating → Self-Circulating';
    behaviorConfidence = 80;
  } else if (perturbed && flips <= 1 && amp < 0.6) {
    behaviorVerdict = '📉 Settling → Stable/Classic';
    behaviorConfidence = 65;
  } else if (flips === 0 && rates.length >= 3 &&
             Math.abs(rates[rates.length-1]) > Math.abs(rates[0]) * 1.6 &&
             rates.every(r => Math.abs(r) > floor) &&
             (rates[rates.length-1] > 0) === (rates[0] > 0)) {
    behaviorVerdict = '🚀 Runaway → RBMK';
    behaviorConfidence = 55;
  } else {
    behaviorVerdict = 'Steady (no perturbation yet)';
    behaviorConfidence = 0;
  }
}

// ══════════════════════════════════════════════
// Reactor Type Physics
// ══════════════════════════════════════════════
function onReactorTypeChange() {
  const type = document.getElementById('reactorType').value;
  const natEl = document.getElementById('natCircOut');
  const recircWarn = document.getElementById('rmkRecircWarning');
  const pressureField = document.getElementById('pressureField');

  if (type === 'Stable') natEl.textContent = "Natural Circulation: Minimal";
  else if (type === 'Classic') natEl.textContent = "Natural Circulation: Moderate";
  else if (type === 'Self-Circulating') natEl.textContent = "Natural Circulation: High";
  else if (type === 'RBMK') natEl.textContent = "Natural Circulation: Variable";

  recircWarn.style.display = (type === 'RBMK') ? 'block' : 'none';
  if (pressureField) pressureField.style.display = (type === 'Classic') ? 'none' : 'block';
}

function calcVoidCoeff(aprmPct, recircPct, type) {
  const aprm_frac = aprmPct / 100.0;
  const recirc_frac = recircPct / 100.0;
  let base_void = 1.0;
  if (type === 'Stable') {
    base_void = 1.0 - 0.4 * aprm_frac;
    return Math.min(1.0, base_void + (1.0 - base_void) * (recirc_frac * 1.2));
  } else if (type === 'Classic') {
    base_void = 1.0 - 0.3 * aprm_frac;
    return base_void + (1.0 - base_void) * recirc_frac;
  } else if (type === 'Self-Circulating') {
    base_void = 1.0 - 0.2 * aprm_frac;
    return base_void + (1.0 - base_void) * (recirc_frac * 0.8);
  } else if (type === 'RBMK') {
    return 1.0 + 0.3 * aprm_frac;
  }
  return 1.0;
}

// ══════════════════════════════════════════════
// UI Helpers
// ══════════════════════════════════════════════
function toggleSimMode() {
  const mode = document.querySelector('input[name="simMode"]:checked').value;
  document.getElementById('speedPanel').style.display = mode === 'dynamic' ? 'block' : 'none';
}

function toggleInfiniteMode() {
  const inf = document.getElementById('infiniteMode')?.checked;
  const minsInput = document.getElementById('minutes');
  if (minsInput) {
    minsInput.disabled = !!inf;
    if (inf) minsInput.value = '∞';
    else minsInput.value = '30';
  }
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
  document.getElementById('durLabel').textContent = unit === 'real' ? '(real-min)' : '(game-min)';
  const mins = getVal('minutes');
  const out = document.getElementById('realTimeOut');
  if (isNaN(mins) || mins <= 0) { out.textContent = '≈ —'; return; }
  if (unit === 'real') {
    out.textContent = `≈ ${realSecToGameMin(mins * 60).toFixed(1)} game-min simulated`;
  } else {
    const rs = gameMinToRealSec(mins);
    out.textContent = `≈ ${rs.toFixed(1)} real-sec (${(rs / 60).toFixed(2)} real-min)`;
  }
}

function updatePreviews() {
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const pressure = getVal('pressure');
  const type = document.getElementById('reactorType').value;

  if (!isNaN(aprm)) {
    const baseVoid = type === 'RBMK' ? 1.0 + 0.3 * (aprm/100) : 1.0 - (type === 'Stable' ? 0.4 : type === 'Self-Circulating' ? 0.2 : 0.3) * (aprm/100);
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
  if (!isNaN(pressure)) {
    const pOut = document.getElementById('pressureOut');
    if (pOut) pOut.textContent = `Target: ${pressure} kPa`;
  }
}

['aprm','recirc','temp','pressure'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', updatePreviews);
});
document.getElementById('minutes').addEventListener('input', updateRealTimePreview);

// ══════════════════════════════════════════════
// Reset & Save System
// ══════════════════════════════════════════════
function clearInputs() {
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon', 'pressure'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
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

  stopLiveUpdates();
  stopFuelBurnSimulation();
  if (liveInterval) clearInterval(liveInterval);
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  document.getElementById('reactorType').value = 'Classic';
  onReactorTypeChange();
  document.getElementById('aprm').value = '80';
  document.getElementById('recirc').value = '50';
  document.getElementById('temp').value = '280';
  document.getElementById('rods').value = '60';
  document.getElementById('fuel').value = '54.21';
  document.getElementById('xenon').value = '44.4';
  document.getElementById('pressure').value = '7100';
  const inf = document.getElementById('infiniteMode');
  if (inf) { inf.checked = false; toggleInfiniteMode(); }

  staticTransientActive = false;
  switchInputMode('manual');
  updatePreviews();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function saveResult() {
  if (!SNAPSHOT || Object.keys(SNAPSHOT).length === 0) return;
  const saveData = {
    timestamp: new Date().toLocaleString(),
    inputs: {
      type: document.getElementById('reactorType').value,
      aprm: document.getElementById('aprm').value,
      recirc: document.getElementById('recirc').value,
      temp: document.getElementById('temp').value,
      rods: document.getElementById('rods').value,
      fuel: document.getElementById('fuel').value,
      xenon: document.getElementById('xenon').value,
      pressure: document.getElementById('pressure').value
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
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon', 'pressure'].forEach(k => {
    const el = document.getElementById(k);
    if (el && data.inputs[k]) el.value = data.inputs[k];
  });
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

function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure) {
  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - xenon01;

  let sf = 2.0 * rodTerm * densityTerm * fuelTerm * xenonTerm * voidCoeff;
  sf *= (MODE_CONSTANTS[type] || 1.406);

  if (type === 'RBMK') {
    sf -= (recirc / 100.0) * 1.5;
    sf += (7100 - pressure) * 0.0002;
  } else if (type === 'Self-Circulating') {
    sf += (pressure - 7100) * 0.0001;
    const natCircPenalty = (1.0 - (recirc / 100.0)) * 0.00025;
    sf -= natCircPenalty;
  } else if (type === 'Stable') {
    sf += (pressure - 7100) * 0.00005;
  }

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
  const pressure = getVal('pressure') || 7100;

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

  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - xenon01;

  const sf = calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure);
  const period = reactorPeriod(sf);
  const cat = criticalityCategory(sf);

  let rate = 0;
  if (isFinite(period) && period !== 0) rate = aprm / period;

  SNAPSHOT = { type, aprm, recirc, temp, rods, fuel, xenonPct, xenon01, pressure,
               density, voidCoeff, sf, period, cat, rate,
               rodTerm, densityTerm, fuelTerm, xenonTerm };

  const warnEl = document.getElementById('typeWarning');
  const rmkRodWarn = document.getElementById('rmkRodWarning');
  const rmkChecklist = document.getElementById('rmkChecklist');

  warnEl.style.display = 'block';
  if (type === 'Stable') {
    warnEl.textContent = "✅ Highly resistant to xenon/pressure fluctuations.";
    warnEl.style.cssText = 'background:rgba(62,207,142,0.15);color:var(--green);border:1px solid var(--green);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'Classic') {
    warnEl.textContent = "⚖️ Balanced. Standard real-world BWR response.";
    warnEl.style.cssText = 'background:rgba(77,166,255,0.15);color:var(--accent);border:1px solid var(--accent);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'Self-Circulating') {
    warnEl.textContent = "⚠️ Prone to thermal-hydraulic oscillations if recirculation is mismatched with power. Keep rod adjustments symmetrical.";
    warnEl.style.cssText = 'background:rgba(240,180,41,0.15);color:var(--yellow);border:1px solid var(--yellow);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'RBMK') {
    warnEl.textContent = "🚨 DANGER: Positive void coefficient. Beware the Rod Inverse Effect (60-80% rods) and Inverse Recirculation (Increasing recirc drives power DOWN).";
    warnEl.style.cssText = 'background:rgba(231,76,60,0.15);color:var(--red);border:1px solid var(--red);padding:12px;border-radius:6px;font-weight:bold;';
    rmkChecklist.style.display = 'block';
    rmkRodWarn.style.display = (rods >= 60 && rods <= 80) ? 'block' : 'none';
  }

  document.getElementById('factorTable').innerHTML = `
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(1)}×0.8/100 ${type === 'RBMK' && rods >= 60 && rods <= 80 ? '× 0.4 (Penalty)' : ''} = ${rodTerm.toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${densityTerm.toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${fuelTerm.toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${xenonTerm.toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (APRM ${aprm.toFixed(1)}%, recirc ${recirc.toFixed(1)}%)</td></tr>
    <tr><td style="color:var(--green)">Calibration Mult</td><td style="color:var(--green)">× ${(MODE_CONSTANTS[type] || 1.406).toFixed(3)}</td></tr>
    ${type !== 'Classic' ? `<tr><td>Pressure</td><td>${pressure.toFixed(1)} kPa</td></tr>` : ''}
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
    pEl.innerHTML = `Reactor Period: <b>${period > 0 ? '+' : ''}${period.toFixed(2)} s</b> per e-fold (power ${dir} every ${(Math.abs(period) * Math.log(2)).toFixed(2)} s)`;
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

  const rl = realLifeEstimate(sf);
  const rlEl = document.getElementById('realLifeInfo');
  if (rl) {
    if (rl.dir === 'stable') rlEl.textContent = 'Real-life (physics): power is stable.';
    else rlEl.textContent = `Real-life (physics): power ${rl.dir} every ${rl.halfLife.toFixed(2)} s (e-fold period ${rl.period > 0 ? '+' : ''}${rl.period.toFixed(2)} s).`;
  }

  document.getElementById('snapshotImprovements').innerHTML =
    buildImprovementsHTML(sf, recirc, voidCoeff, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01, type);

  document.getElementById('snapshotPanel').classList.add('visible');

  if (!isLiveRefresh) {
    document.getElementById('snapshotPanel').scrollIntoView({ behavior: 'smooth' });
  }
}

// ══════════════════════════════════════════════
// Improvement Methods
// ══════════════════════════════════════════════
function buildImprovementsHTML(sf, recirc, voidCoeff, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01, type) {
  const calib = MODE_CONSTANTS[type] || 1.406;
  let html = `<div class="improvement"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    if (recirc > 0 && type === 'RBMK') {
      html += `<li>Recirc ${recirc.toFixed(0)}% → Lower: INCREASES reactivity (+${((recirc/100)*1.5*100).toFixed(2)}%)</li>`;
    } else if (recirc < 100 && type !== 'RBMK') {
      const sens = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / Math.max(0.01, recirc/100);
      html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: +${(sens*(100-recirc)*100).toFixed(2)}% reactivity</li>`;
    }
    html += `</ul></div>`;
    return html;
  }

  html += sf < 1
    ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>`
    : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;

  html += `<ul>`;
  if (recirc > 0 && type === 'RBMK') {
    html += `<li><b>1. Recirculation (RBMK):</b> Lowering to 0% gives <b>+${((recirc/100)*1.5*100).toFixed(2)}%</b> reactivity (Inverse Effect)</li>`;
  } else if (recirc < 100 && type !== 'RBMK') {
    const sensPerPct = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100;
    html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>+${(sensPerPct*(100-recirc)*100).toFixed(2)}%</b> reactivity</li>`;
  }

  if (type === 'RBMK' && rods >= 60 && rods <= 80) {
    html += `<li><b>2. Control rods (RBMK):</b> Pulling PAST 80% will REMOVE the penalty and add reactivity.</li>`;
  } else {
    const rodSensPerPct = calib * 2 * 0.8 / 100 * densityTerm * fuelTerm * xenonTerm * voidCoeff;
    if (sf < 1.0 && rods < 100) {
      const gain = rodSensPerPct * (100 - rods);
      html += `<li><b>2. Control rods:</b> ${rods.toFixed(0)}% → 100% gives <b>${(gain*100).toFixed(2)}%</b></li>`;
    }
  }

  if (xenon01 > 0 && sf < 1.0) {
    const gainFull = calib * 2 * rodTerm * densityTerm * fuelTerm * xenon01 * voidCoeff;
    html += `<li><b>3. Xenon decay:</b> ${(xenon01*100).toFixed(1)}% → 0% gives <b>${(gainFull*100).toFixed(2)}%</b></li>`;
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
  staticTransientActive = false;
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
    <input type="number" placeholder="${placeholderText}" value="10" min="0.1" max="600" step="0.1" style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">@</span>
    <input type="number" placeholder="APRM %" value="80" min="0" max="100" step="0.1" style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">%</span>
    <button class="secondary" style="padding:8px 12px;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(row);
}

function runTransient() {
  if (!SNAPSHOT.sf) { showError('Please run the snapshot calculation first.'); return; }

  const iodinePct = getVal('iodine');
  const infMode = document.getElementById('infiniteMode')?.checked || false;
  const inputMins = infMode ? 0 : getVal('minutes');
  const unit = document.getElementById('timeUnit').value;
  let gameMins = infMode ? 0 : (unit === 'real' ? realSecToGameMin(inputMins * 60) : inputMins);

  const errs = [];
  if (!infMode) {
    if (validateRange(iodinePct, 0, 100, 'Iodine')) errs.push(validateRange(iodinePct, 0, 100, 'Iodine'));
    if (validateRange(gameMins, 0.1, 6000, 'Duration')) errs.push(validateRange(gameMins, 0.1, 6000, 'Duration'));
    if (errs.length) { showError(errs[0]); return; }
  }

  const behavior = document.querySelector('input[name="behavior"]:checked').value;
  const handsOff = behavior === 'handsoff';
  const simMode = document.querySelector('input[name="simMode"]:checked').value;

  let powers = [];
  if (handsOff) {
    const nSteps = infMode ? 0 : Math.floor(gameMins * 60);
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

  if (!infMode && powers.length === 0) { showError('No simulation steps generated.'); return; }

  if (liveInterval) clearInterval(liveInterval);
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];
  dynamicSimRunning = false;
  stopwatchStopped = false;

  const iodine01 = iodinePct / 100.0;

  if (simMode === 'static') {
    staticTransientActive = true;
    staticTransientGameMins = gameMins;
    staticTransientHandsOff = handsOff;
    const history = simulateStatic(iodine01, SNAPSHOT.xenon01, powers, SNAPSHOT.type, SNAPSHOT.recirc);
    renderStaticResults(history, SNAPSHOT, gameMins, handsOff);
    document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
  } else {
    staticTransientActive = false;
    const speed = parseFloat(document.querySelector('input[name="simSpeed"]:checked').value);
    currentDynamicSpeed = speed;
    currentTransientHandsOff = handsOff;
    currentTransientGameMins = gameMins;
    renderDynamicUI(infMode ? '∞' : gameMins, handsOff, infMode);
    startDynamicSimulation(iodine01, SNAPSHOT.xenon01, powers, gameMins, speed, handsOff, infMode);
  }
}

function simulateStatic(iodine0, xenon0, powers, type, recirc) {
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
    history.push({ t: step, power, iodine, xenon });
  }
  return history;
}

function reRunStaticTransient() {
  if (!staticTransientActive) return;
  const iodinePct = getVal('iodine') || 0;
  const iodine01 = iodinePct / 100.0;
  const gameMins = staticTransientGameMins;
  const handsOff = staticTransientHandsOff;
  
  const nSteps = Math.floor(gameMins * 60);
  let powers = [];
  if (handsOff) {
    for (let i = 0; i < nSteps; i++) powers.push(SNAPSHOT.aprm / 100.0);
  } else {
    const rows = document.querySelectorAll('.schedule-row');
    if (rows.length > 0) {
      rows.forEach(row => {
        const inputs = row.querySelectorAll('input');
        const mins = parseFloat(inputs[0].value);
        const pct = parseFloat(inputs[1].value);
        if (!isNaN(mins) && !isNaN(pct)) {
          const s = Math.floor(mins * 60);
          for (let i = 0; i < s; i++) powers.push(pct / 100.0);
        }
      });
    }
    if (powers.length === 0) {
      for (let i = 0; i < nSteps; i++) powers.push(SNAPSHOT.aprm / 100.0);
    }
  }
  
  const history = simulateStatic(iodine01, SNAPSHOT.xenon01, powers, SNAPSHOT.type, SNAPSHOT.recirc);
  renderStaticResults(history, SNAPSHOT, gameMins, handsOff);
}

// ══════════════════════════════════════════════
// Dynamic Simulation
// ══════════════════════════════════════════════
function startDynamicSimulation(iodine, xenon, powers, totalGameMins, speed, handsOff, infMode = false) {
  dynamicSimRunning = true;
  simStep = 0;
  simIodine = iodine;
  simXenon = xenon;
  simPowers = powers;
  simInfMode = infMode;
  simLabels = [];
  simIodineData = [];
  simXenonData = [];
  simPeriodData = [];
  let lastGraphUpdate = Date.now();

  const sfAt = (xen, curPwr) => {
    const vc = calcVoidCoeff(curPwr * 100, SNAPSHOT.recirc, SNAPSHOT.type);
    let rTerm = SNAPSHOT.rodTerm;
    if (SNAPSHOT.type === 'RBMK' && SNAPSHOT.rods >= 60 && SNAPSHOT.rods <= 80) rTerm *= 0.4;
    let sf = 2 * rTerm * SNAPSHOT.densityTerm * SNAPSHOT.fuelTerm * (1 - xen) * vc;
    sf *= (MODE_CONSTANTS[SNAPSHOT.type] || 1.406);
    const pressure = getVal('pressure') || 7100;
    if (SNAPSHOT.type === 'RBMK') {
      sf -= (SNAPSHOT.recirc / 100.0) * 1.5;
      sf += (7100 - pressure) * 0.0002;
    } else if (SNAPSHOT.type === 'Self-Circulating') {
      sf += (pressure - 7100) * 0.0001;
      const natCircPenalty = (1.0 - (SNAPSHOT.recirc / 100.0)) * 0.00025;
      sf -= natCircPenalty;
    } else if (SNAPSHOT.type === 'Stable') {
      sf += (pressure - 7100) * 0.00005;
    }
    return Math.max(0.0001, sf);
  };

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

  simChartI = new Chart(ctxIodine, {
    type: 'line',
    data: {
      labels: simLabels,
      datasets: [
        { label: 'Iodine', data: simIodineData, borderColor: '#a78bfa', backgroundColor: 'rgba(167,139,250,0.15)', borderWidth: 2, fill: true, pointRadius: 0 },
        { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }
      ]
    },
    options: getChartOptions('Iodine (%)')
  });

  simChartX = new Chart(ctxXenon, {
    type: 'line',
    data: {
      labels: simLabels,
      datasets: [
        { label: 'Xenon', data: simXenonData, borderColor: '#3ecf8e', backgroundColor: 'rgba(62,207,142,0.15)', borderWidth: 2, fill: true, pointRadius: 0 },
        { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }
      ]
    },
    options: getChartOptions('Xenon (%)')
  });

  simChartP = new Chart(ctxPeriod, {
    type: 'line',
    data: {
      labels: simLabels,
      datasets: [
        { label: 'Period', data: simPeriodData, borderColor: '#f0b429', backgroundColor: 'rgba(240,180,41,0.15)', borderWidth: 2, fill: true, pointRadius: 0 },
        { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }
      ]
    },
    options: getChartOptions('Period (s)')
  });

  activeCharts.push(simChartI, simChartX, simChartP);

  const tickRateMs = 100;
  const gameSecPerTick = (tickRateMs / 1000) * GAME_SECONDS_PER_REAL_SECOND * speed;

  liveInterval = setInterval(() => {
    if (!simInfMode && simStep >= simPowers.length) {
      clearInterval(liveInterval);
      dynamicSimRunning = false;
      document.getElementById('liveClock').textContent = "COMPLETE";
      return;
    }
    if (stopwatchStopped) return;

    const stepsToSimulate = Math.max(1, Math.floor(gameSecPerTick));
    let currentPower = 0;

    for (let i = 0; i < stepsToSimulate; i++) {
      if (!simInfMode && simStep >= simPowers.length) break;
      currentPower = simInfMode ? (SNAPSHOT.aprm / 100.0) : simPowers[simStep];

      simIodine += currentPower * GAME_SCALING;
      const decay = simIodine * GAME_SCALING;
      simIodine -= decay;
      simXenon += decay;
      simXenon -= (2.0 / 3.0) * simXenon * GAME_SCALING;
      simXenon -= currentPower * simXenon * GAME_SCALING;
      simIodine = Math.max(0, Math.min(1, simIodine));
      simXenon = Math.max(0, Math.min(1, simXenon));

      const now = Date.now();
      if (now - lastGraphUpdate >= 5000) {
        const currentGameMin = simStep / 60;
        simLabels.push(currentGameMin.toFixed(1));
        simIodineData.push(simIodine * 100);
        simXenonData.push(simXenon * 100);
        const sf = sfAt(simXenon, currentPower);
        simPeriodData.push(isFinite(reactorPeriod(sf)) ? Math.max(-200, Math.min(200, reactorPeriod(sf))) : 200);
        lastGraphUpdate = now;
      }
      simStep++;
    }

    const sf = sfAt(simXenon, currentPower);
    const period = reactorPeriod(sf);
    const rate = (currentPower * 100) / period;
    const currentGameMin = simStep / 60;

    document.getElementById('liveClock').textContent = simInfMode
      ? `${currentGameMin.toFixed(1)} game-min (∞ running)`
      : `${currentGameMin.toFixed(1)} / ${totalGameMins.toFixed(1)} game-min`;
    document.getElementById('liveAPRM').textContent = (currentPower * 100).toFixed(1) + '%';
    document.getElementById('livePeriod').textContent = isFinite(period) ? period.toFixed(1) + 's' : '∞';

    const rateEl = document.getElementById('liveRate');
    if (isFinite(rate)) {
      rateEl.textContent = (rate > 0 ? '+' : '') + rate.toFixed(2) + '%/s';
      rateEl.style.color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else {
      rateEl.textContent = '0.00%/s';
      rateEl.style.color = 'var(--muted)';
    }

    const projIodine = [...Array(simIodineData.length - 1).fill(null)];
    const projXenon = [...Array(simXenonData.length - 1).fill(null)];
    const projPeriod = [...Array(simPeriodData.length - 1).fill(null)];

    const projSteps = 5;
    let pIod = simIodine, pXen = simXenon;
    for (let k = 1; k <= projSteps; k++) {
      pIod += currentPower * GAME_SCALING * 60;
      const d = pIod * GAME_SCALING * 60;
      pIod -= d;
      pXen += d;
      pXen -= (2.0 / 3.0) * pXen * GAME_SCALING * 60;
      pXen -= currentPower * pXen * GAME_SCALING * 60;
      pIod = Math.max(0, Math.min(1, pIod));
      pXen = Math.max(0, Math.min(1, pXen));
      const pSf = sfAt(pXen, currentPower);
      const pPer = reactorPeriod(pSf);
      projIodine.push(pIod * 100);
      projXenon.push(pXen * 100);
      projPeriod.push(isFinite(pPer) ? Math.max(-200, Math.min(200, pPer)) : 200);
    }

    simChartI.data.datasets[1].data = projIodine;
    simChartX.data.datasets[1].data = projXenon;
    simChartP.data.datasets[1].data = projPeriod;

    simChartI.update(); simChartX.update(); simChartP.update();
  }, tickRateMs);
}

// ══════════════════════════════════════════════
// Stop Stopwatch
// ══════════════════════════════════════════════
function stopStopwatch() {
  stopwatchStopped = true;
  if (liveInterval) { clearInterval(liveInterval); liveInterval = null; }
  dynamicSimRunning = false;
  const clock = document.getElementById('liveClock');
  if (clock) clock.textContent = "STOPPED BY USER";
  const btn = document.getElementById('stopWatchBtn');
  if (btn) { btn.textContent = '⏹ Stopped'; btn.disabled = true; }
}

// ══════════════════════════════════════════════
// Result Rendering
// ══════════════════════════════════════════════
function renderDynamicUI(totalMins, handsOff, infMode) {
  const container = document.getElementById('transientResults');
  const totalStr = infMode ? '∞ (until stopped)' : `${totalMins.toFixed ? totalMins.toFixed(1) : totalMins} game-min`;
  container.innerHTML = `
    <div class="panel" style="border-color: var(--accent);">
      <h2>Live Dynamic Simulation</h2>
      ${handsOff ? '<div style="color:var(--purple);font-size:0.8rem;margin-bottom:10px;">HANDS-OFF MODE</div>' : ''}
      <div class="live-clock" id="liveClock">0.0 / ${totalStr}</div>
      <div class="live-stats">
        <div class="live-stat-box"><div class="label" style="font-size:0.75rem;color:var(--muted);">APRM</div><div class="val" id="liveAPRM" style="color:var(--accent);">-</div></div>
        <div class="live-stat-box"><div class="label" style="font-size:0.75rem;color:var(--muted);">Reactor Period</div><div class="val" id="livePeriod" style="color:var(--yellow);">-</div></div>
        <div class="live-stat-box"><div class="label" style="font-size:0.75rem;color:var(--muted);">APRM Rate</div><div class="val" id="liveRate" style="color:var(--red);">-</div></div>
      </div>
      <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div><div class="graph-container"><canvas id="liveChartIodine"></canvas></div>
      <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div><div class="graph-container"><canvas id="liveChartXenon"></canvas></div>
      <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s) (Capped at ±200s)</div><div class="graph-container"><canvas id="liveChartPeriod"></canvas></div>
      <div class="btn-row" style="margin-top:16px; border-top: 1px solid var(--border); padding-top: 16px;">
        <button id="stopWatchBtn" onclick="stopStopwatch()" style="background:var(--red);color:white;">⏹ Stop Stopwatch</button>
        <button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset</button>
      </div>
    </div>
  `;
  container.classList.add('visible');
  document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
}

function renderStaticResults(history, snap, minutes, handsOff) {
  const calib = MODE_CONSTANTS[snap.type] || 1.406;
  const pressure = getVal('pressure') || 7100;

  const sfAt = (i) => {
    const vc = calcVoidCoeff(history[i].power * 100, snap.recirc, snap.type);
    let rTerm = snap.rodTerm;
    if (snap.type === 'RBMK' && snap.rods >= 60 && snap.rods <= 80) rTerm *= 0.4;
    let sf = 2 * rTerm * snap.densityTerm * snap.fuelTerm * (1 - history[i].xenon) * vc;
    sf *= calib;
    if (snap.type === 'RBMK') {
      sf -= (snap.recirc / 100.0) * 1.5;
      sf += (7100 - pressure) * 0.0002;
    } else if (snap.type === 'Self-Circulating') {
      sf += (pressure - 7100) * 0.0001;
      const natCircPenalty = (1.0 - (snap.recirc / 100.0)) * 0.00025;
      sf -= natCircPenalty;
    } else if (snap.type === 'Stable') {
      sf += (pressure - 7100) * 0.00005;
    }
    return Math.max(0.0001, sf);
  };
  const periodAt = (i) => reactorPeriod(sfAt(i));

  const container = document.getElementById('transientResults');
  let html = `<div class="panel"><h2>Simulation Graphs</h2>
    <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div><div class="graph-container"><canvas id="chartIodine"></canvas></div>
    <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div><div class="graph-container"><canvas id="chartXenon"></canvas></div>
    <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s)</div><div class="graph-container"><canvas id="chartPeriod"></canvas></div>
  </div>`;

  const realSec = gameMinToRealSec(minutes);
  html += `<div class="panel"><h2>Transient Results (Timetable Log)</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;color:var(--muted);margin-bottom:8px;">Simulation: <b>${minutes.toFixed(1)} game-min</b> (you wait ~${realSec.toFixed(1)} real-sec) ${handsOff ? '· <span style="color:var(--purple);">HANDS-OFF</span>' : ''}</div>
    <table class="log"><thead><tr><th>Time</th><th>Power</th><th>Iodine</th><th>Xenon</th><th>Rate</th><th>Reactivity</th></tr></thead><tbody>`;

  const reportEvery = Math.max(1, Math.floor(history.length / 16));
  for (let i = 0; i < history.length; i++) {
    if (i % reportEvery === 0 || i === history.length - 1) {
      const h = history[i];
      const sf = sfAt(i);
      const per = periodAt(i);
      const rate = isFinite(per) && per !== 0 ? (h.power * 100) / per : 0;
      const rateStr = isFinite(rate) ? ((rate > 0 ? '+' : '') + rate.toFixed(2) + '%/s') : '0.00%/s';
      const rateClr = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
      html += `<tr><td>${(h.t/60).toFixed(1)}m</td><td>${(h.power*100).toFixed(1)}%</td><td>${(h.iodine*100).toFixed(1)}%</td><td>${(h.xenon*100).toFixed(1)}%</td><td style="color:${rateClr};">${rateStr}</td><td style="color:${sf >= 1 ? 'var(--red)' : 'var(--yellow)'};font-weight:600;">${(sf*100).toFixed(1)}%</td></tr>`;
    }
  }
  html += `</tbody></table></div>`;

  const last = history[history.length - 1];
  const finalSf = sfAt(history.length - 1);
  const finalCat = criticalityCategory(finalSf);
  const endXenonTerm = 1 - last.xenon;

  html += `<div class="panel"><h2>Transient Summary</h2>
    <table class="factor-table">
      <tr><td>Xenon</td><td>${(snap.xenon01*100).toFixed(1)}%</td><td>${(last.xenon*100).toFixed(1)}%</td></tr>
      <tr><td>Reactivity</td><td>${(sfAt(0)*100).toFixed(1)}%</td><td>${(finalSf*100).toFixed(1)}%</td></tr>
    </table>
    <div class="status ${finalCat.cls}">Final: ${finalCat.sym} ${finalCat.label}</div>
  </div>`;

  html += renderPeriodDrift(history, sfAt, periodAt, handsOff);
  html += renderDuration(history, sfAt, snap);

  html += `<div class="panel">
    <h2>Post-Transient Improvement Methods</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;color:var(--muted);margin-bottom:10px;">
      Based on end state: reactivity ${(finalSf*100).toFixed(1)}%, xenon ${(last.xenon*100).toFixed(1)}%
    </div>
    ${buildImprovementsHTML(finalSf, snap.recirc, snap.voidCoeff, snap.rodTerm, snap.densityTerm, snap.fuelTerm, endXenonTerm, last.power*100, snap.rods, last.xenon, snap.type)}
  </div>`;

  html += `<div class="panel" style="text-align: center;"><button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset Calculator & Start Over</button></div>`;

  container.innerHTML = html;
  container.classList.add('visible');

  const labels = [], iodineData = [], xenonData = [], periodData = [];
  const stepSize = Math.max(1, Math.floor(history.length / 200));
  for (let i = 0; i < history.length; i += stepSize) {
    labels.push((history[i].t / 60).toFixed(1));
    iodineData.push(history[i].iodine * 100);
    xenonData.push(history[i].xenon * 100);
    const p = periodAt(i);
    periodData.push(isFinite(p) ? Math.max(-500, Math.min(500, p)) : 500);
  }

  const getChartOptions = (yLabel) => ({
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: { title: { display: true, text: 'Time (game-min)' } }, y: { title: { display: true, text: yLabel } } }
  });

  activeCharts.push(new Chart(document.getElementById('chartIodine').getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{ data: iodineData, borderColor: '#a78bfa', backgroundColor: 'rgba(167,139,250,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] },
    options: getChartOptions('Iodine (%)')
  }));
  activeCharts.push(new Chart(document.getElementById('chartXenon').getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{ data: xenonData, borderColor: '#3ecf8e', backgroundColor: 'rgba(62,207,142,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] },
    options: getChartOptions('Xenon (%)')
  }));
  activeCharts.push(new Chart(document.getElementById('chartPeriod').getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{ data: periodData, borderColor: '#f0b429', backgroundColor: 'rgba(240,180,41,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] },
    options: getChartOptions('Period (s)')
  }));
}

function renderPeriodDrift(history, sfAt, periodAt, handsOff) {
  const n = history.length;
  const idxs = [0, Math.floor(n/2), n-1];
  const labels = ['Start', 'Middle', 'End'];

  const periodLabel = (p) => {
    if (isNaN(p)) return { text: 'undefined', cls: 'period-nan' };
    if (!isFinite(p)) return { text: 'INFINITE (critical)', cls: 'period-inf' };
    if (p > 0) return { text: `+${p.toFixed(2)} s (POWER RISING)`, cls: 'period-pos' };
    return { text: `${p.toFixed(2)} s (POWER FALLING)`, cls: 'period-neg' };
  };

  let html = `<div class="panel"><h2>Reactor Period Drift Analysis</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;

  labels.forEach((lab, i) => {
    const idx = idxs[i];
    const p = periodAt(idx);
    const pl = periodLabel(p);
    const tMin = history[idx].t / 60;
    html += `<div class="period-line"><span class="time">${lab} (${tMin.toFixed(1)}m)</span><span class="period ${pl.cls}">${pl.text}</span></div>`;
  });
  html += `</div>`;

  const pStart = periodAt(0);
  const pEnd = periodAt(n-1);
  html += `<div class="improvement"><h4>Drift direction (start → end)</h4><ul>`;
  if (!isFinite(pStart) || !isFinite(pEnd)) {
    html += `<li>Involves infinite period — reactor crosses criticality.</li>`;
  } else if (pStart > 0 && pEnd > 0) {
    html += `<li>Period ${pEnd > pStart ? 'LENGTHENING' : 'SHORTENING'} (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
  } else if (pStart < 0 && pEnd < 0) {
    html += `<li>Negative period ${Math.abs(pEnd) > Math.abs(pStart) ? 'LENGTHENING' : 'SHORTENING'} (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
  }
  html += `</ul></div>`;

  if (handsOff) {
    html += `<div class="verdict ok"><b>HANDS-OFF PERIOD VERDICT:</b><br>`;
    html += `Doing nothing leads to period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.</div>`;
  }
  html += `</div>`;
  return html;
}

function renderDuration(history, sfAt, snap) {
  const n = history.length;
  const cats = [];
  for (let i = 0; i < n; i++) cats.push(criticalityCategory(sfAt(i)).label);

  const startCat = cats[0];
  let changeIdx = null;
  for (let i = 1; i < n; i++) if (cats[i] !== startCat) { changeIdx = i; break; }
  const totalMin = history[n-1].t / 60;

  let html = `<div class="panel"><h2>Duration Analysis</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;
  html += `<div class="period-line"><span class="time">Current state</span><span class="period">${startCat}</span></div>`;

  if (changeIdx === null) {
    html += `<div class="period-line"><span class="time">Duration</span><span class="period">ENTIRE simulation (${totalMin.toFixed(1)} game-min)</span></div>`;
  } else {
    html += `<div class="period-line"><span class="time">Changes to ${cats[changeIdx]} at</span><span class="period">t = ${(history[changeIdx].t/60).toFixed(1)} game-min</span></div>`;
  }
  html += `</div>`;

  html += `<div style="margin-top:14px;">
    <div class="timeline-row header"><div>Category</div><div>From</div><div>To</div><div>Duration</div></div>`;
  let segStart = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || cats[i] !== cats[segStart]) {
      const segEnd = i - 1;
      const tFrom = history[segStart].t / 60;
      const tTo = history[segEnd].t / 60;
      html += `<div class="timeline-row">
        <div class="cat">${cats[segStart]}</div>
        <div>${tFrom.toFixed(1)}</div>
        <div>${tTo.toFixed(1)}</div>
        <div>${(tTo - tFrom).toFixed(1)}</div>
      </div>`;
      segStart = i;
    }
  }
  html += `</div></div>`;
  return html;
}

// ══════════════════════════════════════════════
// Live Server Sync
// ══════════════════════════════════════════════
async function fetchLiveServers() {
  const btn = document.getElementById('fetchServersBtn');
  const status = document.getElementById('serverStatus');
  const select = document.getElementById('serverSelect');

  if(btn) { btn.disabled = true; btn.textContent = '⏳ Loading...'; }
  if(status) { status.textContent = 'Fetching server list...'; status.style.color = 'var(--muted)'; }

  try {
    const response = await fetch(LIVE_API_URL);
    const json = await response.json();
    if (!json.success || !json.data || !json.data.servers) throw new Error('Invalid API response');

    const servers = json.data.servers.filter(s => s.state && s.playerCount > 0);
    select.innerHTML = '<option value="">-- Select a Server --</option>';

    servers.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.jobId;
      const u1 = s.state.Unit1;
      const label = `Job ID: ${s.jobId} | Players: ${s.playerCount} | APRM: ${u1.APRM.toFixed(1)}% | Rods: ${u1['Avg. Rod'].toFixed(1)}%`;
      opt.textContent = label;
      select.appendChild(opt);
    });

    if(status) { status.textContent = `✅ Loaded ${servers.length} active servers`; status.style.color = 'var(--green)'; }
  } catch (error) {
    console.error('Fetch error:', error);
    if(status) { status.textContent = `❌ Failed: ${error.message} (Check CORS)`; status.style.color = 'var(--red)'; }
  } finally {
    if(btn) { btn.disabled = false; btn.textContent = '📡 Refresh Server List'; }
  }
}

function loadSelectedServer() {
  const jobId = document.getElementById('serverSelect').value;
  if (!jobId) { alert('Please select a server first.'); return; }
  const unit = document.querySelector('input[name="liveUnit"]:checked').value;
  currentLiveJobId = jobId;
  currentLiveUnit = unit;
  loadServerState(jobId, unit);
}

async function loadServerState(jobId, unit = 'Unit1', silent = false) {
  const status = document.getElementById('serverStatus');
  const isAutoRefresh = liveUpdateActive;

  if (!isAutoRefresh && !silent && status) {
    status.textContent = 'Loading server state...';
    status.style.color = 'var(--muted)';
  }

  try {
    const response = await fetch(LIVE_API_URL);
    const json = await response.json();
    const server = json.data.servers.find(s => s.jobId === jobId);

    if (!server || !server.state) throw new Error('Server state not found');
    const data = server.state[unit];
    if (!data) throw new Error(`${unit} data not available`);

    if (data['Fuel Burn (default 0.54)'] !== null && data['Fuel Burn (default 0.54)'] !== undefined) {
      updateFuelBurnMultiplier(data['Fuel Burn (default 0.54)']);
    }

    const aprmNow = data.APRM;
    const currentRod = data['Avg. Rod'];
    const currentRecirc1 = data.Recirc1;
    const currentRecirc2 = data.Recirc2;

    let touched = false;
    if (prevRod !== null && currentRod !== null) {
      if (Math.abs(currentRod - prevRod) > 0.1) touched = true;
    }
    if (prevRecirc1 !== null && currentRecirc1 !== null) {
      if (Math.abs(currentRecirc1 - prevRecirc1) > 0.5) touched = true;
    }
    if (prevRecirc2 !== null && currentRecirc2 !== null) {
      if (Math.abs(currentRecirc2 - prevRecirc2) > 0.5) touched = true;
    }
    
    isReactorTouched = touched;

    const aprmDelta = previousAPRM !== null ? (aprmNow - previousAPRM) / 5 : null;
    
    if (!touched && previousAPRM !== null && aprmNow !== null) {
      purePhysicsAPRMRate = (aprmNow - previousAPRM) / 5;
    }
    
    previousAPRM = aprmNow;
    prevRod = currentRod;
    prevRecirc1 = currentRecirc1;
    prevRecirc2 = currentRecirc2;

    document.getElementById('cardAPRM').textContent = aprmNow !== null ? aprmNow.toFixed(2) + '%' : '—';
    const rateEl = document.getElementById('cardAPRMRate');
    if (aprmDelta !== null) {
      rateEl.textContent = `(${aprmDelta > 0 ? '+' : ''}${aprmDelta.toFixed(3)}%/s)`;
      rateEl.style.color = aprmDelta > 0 ? 'var(--red)' : (aprmDelta < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else {
      rateEl.textContent = '';
    }
    document.getElementById('cardXenon').textContent = data.Xenon !== null ? (data.Xenon * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardIodine').textContent = data.Iodine !== null ? (data.Iodine * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardPressure').textContent = data.Pressure !== null ? data.Pressure.toFixed(1) + ' kPa' : '—';
    document.getElementById('cardFuel').textContent = (data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) ? data.EstimatedFuel.toFixed(2) + '%' : '—';

    if (!lockedFields.aprm && data.APRM !== null) document.getElementById('aprm').value = data.APRM.toFixed(2);
    if (!lockedFields.xenon && data.Xenon !== null) document.getElementById('xenon').value = (data.Xenon * 100).toFixed(2);
    if (!lockedFields.iodine && data.Iodine !== null) document.getElementById('iodine').value = (data.Iodine * 100).toFixed(2);
    if (!lockedFields.pressure && data.Pressure !== null) document.getElementById('pressure').value = data.Pressure.toFixed(1);
    
    const fuelInput = document.getElementById('fuel');
    const currentFuelVal = parseFloat(fuelInput.value);

    if (!lockedFields.fuel && data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) {
        if (data.EstimatedFuel === 100 && currentFuelVal < 99) {
            console.warn('[Fuel Guard] Ignored API glitch: API sent 100%, keeping current value.');
            if (status) {
                status.textContent = `⚠️ API glitch detected: Fuel reset to 100% ignored. Keeping ${currentFuelVal.toFixed(2)}%`;
                status.style.color = 'var(--yellow)';
            }
        } else {
            fuelInput.value = data.EstimatedFuel.toFixed(2);
            if (status && status.textContent.includes('API glitch detected')) {
                status.textContent = '';
                status.style.color = 'var(--muted)';
            }
        }
    }

    if (data['Reactor Temp'] !== null) document.getElementById('temp').value = data['Reactor Temp'].toFixed(1);
    if (data['Avg. Rod'] !== null) document.getElementById('rods').value = data['Avg. Rod'].toFixed(2);
    if (data.Recirc1 !== null) document.getElementById('recirc').value = data.Recirc1.toFixed(1);

    const missingFields = [];
    if (data.APRM === null) missingFields.push('APRM');
    if (data['Reactor Temp'] === null) missingFields.push('Core Temp');
    if (data['Avg. Rod'] === null) missingFields.push('Control Rods');
    if (data.Xenon === null) missingFields.push('Xenon');
    if (data.Iodine === null) missingFields.push('Iodine');
    if (data.Pressure === null) missingFields.push('Steam Pressure');
    if (data.Recirc1 === null) missingFields.push('Recirculation');

    if ((data.EstimatedFuel === null || data.EstimatedFuel === undefined) && 
        (fuelInput.value === '' || isNaN(parseFloat(fuelInput.value)))) {
        missingFields.push('Fuel %');
    }

    const warningEl = document.getElementById('liveDataWarning');
    if (missingFields.length > 0) {
      warningEl.style.display = 'block';
      warningEl.innerHTML = `⚠️ <b>Live data missing for:</b> ${missingFields.join(', ')}.<br>Please enter these values manually in the input boxes.`;
    } else {
      warningEl.style.display = 'none';
    }

    // ══════════════════════════════════════════════
    // Detect Reactor Type (Recirc + Behavioral + Toggle)
    // ══════════════════════════════════════════════
    if (typeDetectionEnabled) {
      recordAndAnalyzeBehavior(data);

      const recirc1 = data.Recirc1 || 0;
      const recirc2 = data.Recirc2 || 0;
      const nextRecirc = data.estimated_next_recirc; // The hidden clue!
      const override = document.getElementById('autoTypeOverride').value;
      let detectedType = 'Classic';

      if (override !== 'Auto') {
        detectedType = override;
      } else {
        // 1. Strongest static clue: What does the game AI suggest?
        if (nextRecirc !== undefined && nextRecirc === 0 && recirc1 === 0) {
            detectedType = 'Self-Circulating';
        } else if (recirc1 === 0 && recirc2 === 0) {
            detectedType = 'Self-Circulating';
        } else if (recirc1 > 80 || recirc2 > 80) {
            detectedType = 'Stable';
        } else {
            detectedType = 'Classic';
        }

        // 2. Behavioral override (Physics doesn't lie)
        if (behaviorVerdict.includes('Self-Circulating') && behaviorConfidence >= 60) {
          detectedType = 'Self-Circulating';
        }
      }

      document.getElementById('reactorType').value = detectedType;
      onReactorTypeChange();

      const typeEl = document.getElementById('liveDetectedType');
      if (typeEl) {
        const suffix = override !== 'Auto' ? ' (Forced)' : '';
        typeEl.textContent = `Detected Reactor Type: ${detectedType}${suffix}`;
        
        if (detectedType === 'RBMK') typeEl.style.color = 'var(--red)';
        else if (detectedType === 'Self-Circulating') typeEl.style.color = 'var(--yellow)';
        else if (detectedType === 'Stable') typeEl.style.color = 'var(--green)';
        else typeEl.style.color = 'var(--accent)';
      }

      const behEl = document.getElementById('liveBehaviorText');
      if (behEl) {
        behEl.textContent = behaviorVerdict + (behaviorConfidence ? `  (${behaviorConfidence}%)` : '');
        behEl.style.color = behaviorVerdict.includes('Self-Circ') ? 'var(--yellow)'
                          : behaviorVerdict.includes('RBMK') ? 'var(--red)'
                          : behaviorVerdict.includes('Stable') ? 'var(--green)' : 'var(--muted)';
      }
    } else {
      const behEl = document.getElementById('liveBehaviorText');
      if (behEl) behEl.textContent = 'Detection Paused';
    }

    // Update Operator Status UI
    const statusEl = document.getElementById('reactorStatusText');
    if (statusEl) {
      if (isReactorTouched) {
        statusEl.textContent = '⚠️ Operator Active (Inputs Changing) - Rate Unstable';
        statusEl.style.color = 'var(--yellow)';
        statusEl.style.borderColor = 'var(--yellow)';
      } else {
        statusEl.textContent = `✅ Hands-Off (Pure Physics) - Rate: ${purePhysicsAPRMRate > 0 ? '+' : ''}${purePhysicsAPRMRate.toFixed(4)}%/s`;
        statusEl.style.color = 'var(--green)';
        statusEl.style.borderColor = 'var(--green)';
      }
    }

    updatePreviews();
    isLiveRefresh = true;
    calculateSnapshot();
    isLiveRefresh = false;

    if (dynamicSimRunning) {
      simIodine = (data.Iodine * 100) / 100.0;
      simXenon = (data.Xenon * 100) / 100.0;
    } else if (staticTransientActive) {
      reRunStaticTransient();
    }

    lastUpdatedAt = Date.now();

    if (status && !silent) {
      status.textContent = isAutoRefresh
        ? `🔄 Live updated ${unit} (Job ID: ${jobId})`
        : `✅ Loaded ${unit} from Job ID: ${jobId}`;
      status.style.color = 'var(--green)';
    }
  } catch (error) {
    console.error('Load error:', error);
    if (status && !silent) {
      status.textContent = `❌ Failed: ${error.message}`;
      status.style.color = 'var(--red)';
    }
  }
}

// ══════════════════════════════════════════════
// Live Auto-Update Toggle
// ══════════════════════════════════════════════
function toggleLiveUpdates() {
  if (liveUpdateActive) {
    stopLiveUpdates();
  } else {
    if (!currentLiveJobId) {
      alert('Please load a server first (select a server and click "Load & Calculate").');
      return;
    }
    startLiveUpdates();
  }
}

function startLiveUpdates() {
  liveUpdateActive = true;
  const btn = document.getElementById('liveToggleBtn');
  btn.textContent = '🔄 Live Updates: ON';
  btn.style.background = 'var(--green)';
  btn.style.color = 'white';
  btn.style.borderColor = 'var(--green)';

  // ✅ 5-SECOND UPDATE INTERVAL (5000 milliseconds)
  liveUpdateInterval = setInterval(() => {
    loadServerState(currentLiveJobId, currentLiveUnit, true);
  }, 5000);

  lastUpdatedInterval = setInterval(() => {
    if (lastUpdatedAt) {
      const elapsed = Math.floor((Date.now() - lastUpdatedAt) / 1000);
      document.getElementById('lastUpdatedText').textContent = `Last updated: ${elapsed}s ago`;
    }
  }, 1000);
}

function stopLiveUpdates() {
  liveUpdateActive = false;
  if (liveUpdateInterval) { clearInterval(liveUpdateInterval); liveUpdateInterval = null; }
  if (lastUpdatedInterval) { clearInterval(lastUpdatedInterval); lastUpdatedInterval = null; }
  stopFuelBurnSimulation();
  const btn = document.getElementById('liveToggleBtn');
  if (btn) {
    btn.textContent = '🔄 Live Updates: OFF';
    btn.style.background = 'var(--panel-2)';
    btn.style.color = 'var(--text)';
    btn.style.borderColor = 'var(--border)';
  }
}

// ══════════════════════════════════════════════
// Unit Switch Listener
// ══════════════════════════════════════════════
document.querySelectorAll('input[name="liveUnit"]').forEach(radio => {
  radio.addEventListener('change', function() {
    currentLiveUnit = this.value;
    if (currentLiveJobId) {
      const wasActive = liveUpdateActive;
      if (wasActive) stopLiveUpdates();

      simStep = 0;
      simLabels = [];
      simIodineData = [];
      simXenonData = [];
      simPeriodData = [];
      if (simChartI) { simChartI.data.labels = []; simChartI.data.datasets[0].data = []; simChartI.data.datasets[1].data = []; simChartI.update(); }
      if (simChartX) { simChartX.data.labels = []; simChartX.data.datasets[0].data = []; simChartX.data.datasets[1].data = []; simChartX.update(); }
      if (simChartP) { simChartP.data.labels = []; simChartP.data.datasets[0].data = []; simChartP.data.datasets[1].data = []; simChartP.update(); }

      loadServerState(currentLiveJobId, currentLiveUnit);

      if (wasActive) startLiveUpdates();
    }
  });
});

// ══════════════════════════════════════════════
// Init
// ══════════════════════════════════════════════
switchInputMode('manual');
onReactorTypeChange();
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
