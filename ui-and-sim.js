// ══════════════════════════════════════════════
// ALL GLOBAL STATE VARIABLES (Shared across files)
// ══════════════════════════════════════════════
let liveInterval = null;
let dynamicSimRunning = false;
let stopwatchStopped = false;
let simStep = 0;
let simIodine = 0;
let simXenon = 0;
let simPowers = [];
let simInfMode = false;
let simLabels = [];
let simIodineData = [];
let simXenonData = [];
let simPeriodData = [];
let simChartI = null;
let simChartX = null;
let simChartP = null;
let activeCharts = [];
let currentDynamicSpeed = 1;
let currentTransientHandsOff = false;
let currentTransientGameMins = 0;
let staticTransientActive = false;
let staticTransientGameMins = 0;
let staticTransientHandsOff = false;

let isLiveRefresh = false;
let SNAPSHOT = {};
let lockedFields = { aprm: false, xenon: false, iodine: false, pressure: false, fuel: false };

let liveUpdateInterval = null;
let lastUpdatedInterval = null;
let fuelBurnInterval = null;
let currentLiveJobId = null;
let currentLiveUnit = 'Unit1';
let liveUpdateActive = false;
let lastUpdatedAt = null;
let typeDetectionEnabled = true;
let behaviorVerdict = 'Collecting data…';
let behaviorConfidence = 0;
let aprmHistory = [];
let prevRod = null;
let prevRecirc1 = null;
let prevRecirc2 = null;
let isReactorTouched = false;
let previousAPRM = null;
let purePhysicsAPRMRate = 0;
let fuelBurnEnabled = false;
let fuelBurnMultiplier = 0.795;
let simulatedFuelValue = null;
const FUEL_BURN_MAP = { 0.36: 0.530, 0.54: 0.795, 0.72: 1.060, 1.0: 1.472 };
const FUEL_BURN_SCALE = 0.795 / 0.54;
let lastFetchTime = 0;
const FETCH_COOLDOWN_MS = 2500;
let allFetchedServers = [];

// ══════════════════════════════════════════════
// UI MODE & LOCKS
// ══════════════════════════════════════════════
function switchInputMode(mode) {
  const manualSection = document.getElementById('manualInputSection');
  const autoSection = document.getElementById('autoInputSection');
  const btnManual = document.getElementById('btnManual');
  const btnAuto = document.getElementById('btnAuto');
  const manualBurnBtn = document.getElementById('manualFuelBurnBtn');
  const manualDynDisplay = document.getElementById('manualDynamicFuelDisplay');
  const manualBurnInfo = document.getElementById('manualFuelBurnInfo');
  const manualBurnSpeed = document.getElementById('manualBurnSpeed');
  const autoBurnBtn = document.getElementById('fuelBurnBtn');
  const autoDynDisplay = document.getElementById('dynamicFuelDisplay');
  const autoBurnInfo = document.getElementById('fuelBurnInfo');
  const autoBurnSpeed = document.getElementById('autoBurnSpeed');

  if (mode === 'manual') {
    manualSection.style.display = 'block';
    autoSection.style.display = 'none';
    btnManual.style.background = 'var(--accent)';
    btnManual.style.color = 'white';
    btnAuto.style.background = 'var(--panel-2)';
    btnAuto.style.color = 'var(--text)';
    
    if (manualBurnBtn) manualBurnBtn.style.display = 'inline-block';
    if (manualDynDisplay) manualDynDisplay.style.display = 'inline-block';
    if (manualBurnInfo) manualBurnInfo.style.display = 'inline-block';
    if (manualBurnSpeed) manualBurnSpeed.style.display = 'inline-block';
    
    if (autoBurnBtn) autoBurnBtn.style.display = 'none';
    if (autoDynDisplay) autoDynDisplay.style.display = 'none';
    if (autoBurnInfo) autoBurnInfo.style.display = 'none';
    if (autoBurnSpeed) autoBurnSpeed.style.display = 'none';
    
    stopLiveUpdates();
  } else {
    manualSection.style.display = 'none';
    autoSection.style.display = 'block';
    btnAuto.style.background = 'var(--accent)';
    btnAuto.style.color = 'white';
    btnManual.style.background = 'var(--panel-2)';
    btnManual.style.color = 'var(--text)';
    
    if (manualBurnBtn) manualBurnBtn.style.display = 'none';
    if (manualDynDisplay) manualDynDisplay.style.display = 'none';
    if (manualBurnInfo) manualBurnInfo.style.display = 'none';
    if (manualBurnSpeed) manualBurnSpeed.style.display = 'none';
    
    if (lockedFields.fuel) {
      if (autoBurnBtn) autoBurnBtn.style.display = 'inline-block';
      if (autoDynDisplay) autoDynDisplay.style.display = 'inline-block';
      if (autoBurnInfo) autoBurnInfo.style.display = 'inline-block';
      if (autoBurnSpeed) autoBurnSpeed.style.display = 'inline-block';
    } else {
      if (autoBurnBtn) autoBurnBtn.style.display = 'none';
      if (autoDynDisplay) autoDynDisplay.style.display = 'none';
      if (autoBurnInfo) autoBurnInfo.style.display = 'none';
      if (autoBurnSpeed) autoBurnSpeed.style.display = 'none';
    }
  }
}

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
      if (editInput) { editInput.value = currentVal; editInput.focus(); }
    } else {
      card.classList.remove('locked');
    }
  }

  if (field === 'fuel') {
    const burnBtn = document.getElementById('fuelBurnBtn');
    const dynDisplay = document.getElementById('dynamicFuelDisplay');
    const burnInfo = document.getElementById('fuelBurnInfo');
    const autoBurnSpeed = document.getElementById('autoBurnSpeed');
    
    if (burnBtn && dynDisplay && burnInfo) {
      if (lockedFields.fuel) {
        burnBtn.style.display = 'inline-block';
        dynDisplay.style.display = 'inline-block';
        burnInfo.style.display = 'inline-block';
        if (autoBurnSpeed) autoBurnSpeed.style.display = 'inline-block';
        if (fuelBurnEnabled) toggleFuelBurn();
      } else {
        burnBtn.style.display = 'none';
        dynDisplay.style.display = 'none';
        burnInfo.style.display = 'none';
        if (autoBurnSpeed) autoBurnSpeed.style.display = 'none';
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
      else if (override === 'ABWR') typeEl.style.color = 'var(--green)';
      else typeEl.style.color = 'var(--accent)';
    }
  }
}

function toggleTypeDetection() {
  typeDetectionEnabled = !typeDetectionEnabled;
  const btn = document.getElementById('typeDetectToggleBtn');
  
  if (typeDetectionEnabled) {
    btn.textContent = '🔍 Detect: ON';
    btn.style.background = 'var(--green)';
    btn.style.color = 'white';
    if (currentLiveJobId) loadServerState(currentLiveJobId, currentLiveUnit, true);
  } else {
    btn.textContent = '🔍 Detect: OFF (Frozen)';
    btn.style.background = 'var(--yellow)';
    btn.style.color = 'black';
    const behEl = document.getElementById('liveBehaviorText');
    if (behEl) behEl.textContent = 'Detection Paused';
  }
}

function toggleFuelBurn() {
  fuelBurnEnabled = !fuelBurnEnabled;
  const btns = [document.getElementById('manualFuelBurnBtn'), document.getElementById('fuelBurnBtn')];
  btns.forEach(btn => {
    if (!btn) return;
    if (fuelBurnEnabled) {
      btn.textContent = '🔥 Fuel Auto-Burn: ON';
      btn.style.background = 'var(--orange)'; btn.style.color = 'white'; btn.style.borderColor = 'var(--orange)';
    } else {
      btn.textContent = '🔥 Fuel Auto-Burn: OFF';
      btn.style.background = 'var(--panel-2)'; btn.style.color = 'var(--text)'; btn.style.borderColor = 'var(--border)';
    }
  });
  if (fuelBurnEnabled) startFuelBurnSimulation(); else stopFuelBurnSimulation();
}

function onReactorTypeChange() {
  const type = document.getElementById('reactorType').value;
  const natEl = document.getElementById('natCircOut');
  const recircWarn = document.getElementById('rmkRecircWarning');
  const pressureField = document.getElementById('pressureField');

  if (type === 'ABWR') natEl.textContent = "Natural Circulation: Minimal (ABWR)";
  else if (type === 'Classic') natEl.textContent = "Natural Circulation: Moderate";
  else if (type === 'Self-Circulating') natEl.textContent = "Natural Circulation: High";
  else if (type === 'RBMK') natEl.textContent = "Natural Circulation: Variable";

  recircWarn.style.display = (type === 'RBMK') ? 'block' : 'none';
  if (pressureField) pressureField.style.display = (type === 'Classic') ? 'none' : 'block';
}

function toggleSimMode() {
  const mode = document.querySelector('input[name="simMode"]:checked').value;
  document.getElementById('speedPanel').style.display = mode === 'dynamic' ? 'block' : 'none';
}

function toggleInfiniteMode() {
  const inf = document.getElementById('infiniteMode')?.checked;
  const minsInput = document.getElementById('minutes');
  if (minsInput) {
    minsInput.disabled = !!inf;
    if (inf) minsInput.value = '';
    else minsInput.value = '30';
  }
}

function onTimeUnitChange() {
  const unit = document.getElementById('timeUnit').value;
  document.getElementById('scheduleLabel').textContent = `Power Schedule (${unit === 'real' ? 'real-min' : 'game-min'} @ APRM %)`;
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
  if (unit === 'real') out.textContent = `≈ ${realSecToGameMin(mins * 60).toFixed(1)} game-min simulated`;
  else {
    const rs = gameMinToRealSec(mins);
    out.textContent = `≈ ${rs.toFixed(1)} real-sec (${(rs / 60).toFixed(2)} real-min)`;
  }
}

function updatePreviews() {
  if (fuelBurnEnabled) return;
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const pressure = getVal('pressure');
  const type = document.getElementById('reactorType').value;

  if (!isNaN(aprm)) {
    const baseVoid = type === 'RBMK' ? 1.0 + 0.3 * (aprm/100) : 1.0 - (type === 'ABWR' ? 0.15 : type === 'Self-Circulating' ? 0.2 : 0.3) * (aprm/100);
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

function clearInputs() {
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon', 'pressure', 'iodine'].forEach(id => {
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
  document.getElementById('minutes').value = '30';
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
// SNAPSHOT CALCULATION
// ══════════════════════════════════════════════
function calculateSnapshot() {
  // ✅ FIX: Removed "if (fuelBurnEnabled) return;" so Auto Input shows the number!
  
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
    validateRange(aprm, 0, 150, 'APRM'),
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
  if (type === 'ABWR') {
    warnEl.textContent = "⚙️ ABWR: smaller vessel, fast pressure response. ⚠️ Reactivity constant UNCALIBRATED for V71 — factor shown is indicative until a flat-APRM snapshot is provided.";
    warnEl.style.cssText = 'background:rgba(240,180,41,0.15);color:var(--yellow);border:1px solid var(--yellow);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'Classic') {
    warnEl.textContent = "⚖️ Balanced. Standard real-world BWR response.";
    warnEl.style.cssText = 'background:rgba(77,166,255,0.15);color:var(--accent);border:1px solid var(--accent);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'Self-Circulating') {
    warnEl.textContent = "⚠️ Natural-circulation mode. Check the Operating Map below — avoid the DIPOLE / FLASHING bands.";
    warnEl.style.cssText = 'background:rgba(240,180,41,0.15);color:var(--yellow);border:1px solid var(--yellow);padding:12px;border-radius:6px;font-weight:bold;';
    rmkRodWarn.style.display = 'none'; rmkChecklist.style.display = 'none';
  } else if (type === 'RBMK') {
    warnEl.textContent = "🚨 DANGER: Positive void coefficient. Beware the Rod Inverse Effect (60-80% rods) and Inverse Recirculation.";
    warnEl.style.cssText = 'background:rgba(231,76,60,0.15);color:var(--red);border:1px solid var(--red);padding:12px;border-radius:6px;font-weight:bold;';
    rmkChecklist.style.display = 'block';
    rmkRodWarn.style.display = (rods >= 60 && rods <= 80) ? 'block' : 'none';
  }

  document.getElementById('factorTable').innerHTML = `
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(1)}×0.8/100 ${type === 'RBMK' && rods >= 60 && rods <= 80 ? '× 0.4 (Penalty)' : ''} = ${rodTerm.toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${densityTerm.toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${fuelTerm.toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${xenonTerm.toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (APRM ${aprm.toFixed(3)}%, recirc ${recirc.toFixed(1)}%)</td></tr>
    <tr><td style="color:var(--green)">Calibration Mult</td><td style="color:var(--green)">× ${(MODE_CONSTANTS[type] || 1.30).toFixed(3)}</td></tr>
    ${type !== 'Classic' ? `<tr><td>Pressure</td><td>${pressure.toFixed(1)} kPa</td></tr>` : ''}
  `;

  document.getElementById('sfValue').textContent = (sf * 100).toFixed(1) + '%';
  document.getElementById('sfValue').style.color = cat.cls === 'critical' ? 'var(--green)' : cat.cls === 'super' ? 'var(--red)' : 'var(--yellow)';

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

  document.getElementById('snapshotImprovements').innerHTML = buildImprovementsHTML(sf, recirc, voidCoeff, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01, type);
  document.getElementById('snapshotPanel').classList.add('visible');

  // ✅ V71: render the operating map for the active type
  if (typeof renderSelfCircMap === 'function') {
    renderSelfCircMap(aprm, recirc, SNAPSHOT.period, getVal('level'), getVal('fwt'), getVal('preheater'));
  }
  if (typeof renderABWRMap === 'function') {
    renderABWRMap(aprm, recirc);
  }
}

function buildImprovementsHTML(sf, recirc, voidCoeff, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01, type) {
  const calib = MODE_CONSTANTS[type] || 1.30;
  let html = `<div class="improvement" style="word-break: break-word; overflow: visible;"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    if (recirc > 0 && type === 'RBMK') html += `<li>Recirc ${recirc.toFixed(0)}% → Lower: INCREASES reactivity (Inverse Effect)</li>`;
    else if (recirc < 100 && type !== 'RBMK') {
      const sensPerPct = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100;
      html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: +${(sensPerPct*(100-recirc)*100).toFixed(2)}% reactivity</li>`;
    }
    html += `</ul></div>`;
    return html;
  }

  const isSubcritical = sf < 1.0;
  html += isSubcritical ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>` : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;
  html += `<ul>`;

  if (type === 'RBMK') {
    if (isSubcritical) {
      html += `<li><b>1. Recirculation (RBMK):</b> Lowering to 0% gives <b>+${((recirc/100)*1.5*100).toFixed(2)}%</b> reactivity (Inverse Effect)</li>`;
    } else {
      html += `<li><b>1. Recirculation (RBMK):</b> Raising to 100% lowers reactivity (Inverse Effect)</li>`;
    }
  } else {
    const sensPerPct = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100;
    if (isSubcritical && recirc < 100) {
      html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>+${(sensPerPct*(100-recirc)*100).toFixed(2)}%</b> reactivity</li>`;
    } else if (!isSubcritical && recirc > 0) {
      html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 0% lowers reactivity by <b>${(sensPerPct*recirc*100).toFixed(2)}%</b></li>`;
    }
  }

  if (type === 'RBMK' && rods >= 60 && rods <= 80) {
    html += `<li><b>2. Control rods (RBMK):</b> ⚠️ You are in the Graphite Displacer Zone (60-80%). Push rods BELOW 60% to lower power safely.</li>`;
  } else {
    const rodSensPerPct = calib * 2 * 0.8 / 100 * densityTerm * fuelTerm * xenonTerm * voidCoeff;
    if (isSubcritical && rods < 100) {
      html += `<li><b>2. Control rods:</b> ${rods.toFixed(0)}% → 100% gives <b>+${(rodSensPerPct * (100 - rods)*100).toFixed(2)}%</b></li>`;
    } else if (!isSubcritical && rods > 0) {
      html += `<li><b>2. Control rods:</b> ${rods.toFixed(0)}% → 0% lowers reactivity by <b>${(rodSensPerPct * rods * 100).toFixed(2)}%</b></li>`;
    }
  }

  if (xenon01 > 0 && isSubcritical) {
    const gainFull = calib * 2 * rodTerm * densityTerm * fuelTerm * xenon01 * voidCoeff;
    html += `<li><b>3. Xenon decay:</b> ${(xenon01*100).toFixed(1)}% → 0% gives <b>+${(gainFull*100).toFixed(2)}%</b></li>`;
  } else if (xenon01 < 1.0 && !isSubcritical) {
    const lossFull = calib * 2 * rodTerm * densityTerm * fuelTerm * (1.0 - xenon01) * voidCoeff;
    html += `<li><b>3. Xenon buildup:</b> Waiting for Xenon to reach 100% will naturally lower reactivity by <b>${(lossFull*100).toFixed(2)}%</b></li>`;
  }

  html += `</ul></div>`;
  return html;
}

// ══════════════════════════════════════════════
// V71: SELF-CIRC OPERATING MAP
// ══════════════════════════════════════════════
const NC_UPPER = [[12,0],[35,20],[55,40],[70,60],[78,80],[84,100],[88,120]];
const NC_LOWER = [[18,0],[33,20],[48,40],[58,60],[64,80],[70,100],[74,120]];

function flowAtPower(poly, P) {
  if (P <= poly[0][1]) return poly[0][0];
  for (let i = 1; i < poly.length; i++) {
    if (P <= poly[i][1]) {
      const [f0, p0] = poly[i-1], [f1, p1] = poly[i];
      return f0 + (f1 - f0) * ((P - p0) / (p1 - p0));
    }
  }
  return poly[poly.length - 1][0];
}

function selfCircZone(P, F, period) {
  if (P >= 125) return { name: 'SCRAM IMMINENT', color: 'var(--red)', advice: '≥125% — auto trip.' };
  if (P > 105) return { name: 'OVERPOWER', color: 'var(--red)', advice: '>105% limit — cut rods / raise flow.' };
  if (P >= 60 && F >= 58 && F <= 75) return { name: 'DIPOLE (NO OPS)', color: 'var(--red)', advice: '⛔ Oscillation zone. Shift flow out of 58–75% at this power.' };
  if (P >= 15 && P <= 35 && F >= 35 && F <= 70) {
    let e = (period && period > 0) ? ' · period +' + period.toFixed(0) + 's (slowly rising)' : '';
    return { name: 'FLASHING', color: 'var(--orange)', advice: 'Boiling instability — raise flow or trim power.' + e };
  }
  const lo = flowAtPower(NC_LOWER, P), hi = flowAtPower(NC_UPPER, P);
  if (F < lo) return { name: 'LOW FLOW / LVL RISK', color: 'var(--yellow)', advice: 'Left of envelope — level may drop <−1m.' };
  if (F > hi) return { name: 'HIGH FLOW', color: 'var(--yellow)', advice: 'Right of natural-circ curve — over-cooling.' };
  return { name: 'NATURAL CIRC ✓', color: 'var(--green)', advice: 'Inside the safe self-circulating band.' };
}

function renderSelfCircMap(P, F, period, level, fwt, phf) {
  const card = document.getElementById('selfCircMapCard');
  if (!card) return;
  const show = document.getElementById('reactorType').value === 'Self-Circulating';
  card.style.display = show ? 'block' : 'none';
  if (!show) return;

  const z = selfCircZone(P, F, period);
  const st = document.getElementById('scmStatus');
  st.textContent = z.name;
  st.style.color = z.color;
  st.style.textShadow = `0 0 12px ${z.color}`;
  document.getElementById('scmAdvice').textContent = z.advice;

  const ro = document.getElementById('scmReadout');
  if (ro) {
    ro.innerHTML = `PWR ${P.toFixed(2)}% · FLOW ${F.toFixed(1)}% · PER ${period ? period.toFixed(0) : '—'}s · LVL ${level != null && !isNaN(level) ? level.toFixed(2) : '—'}m · FWT ${fwt != null && !isNaN(fwt) ? fwt.toFixed(0) : '—'}°C · PHF ${phf != null && !isNaN(phf) ? phf.toFixed(0) : '—'}kg/s`;
  }

  const padL = 42, padT = 14, padB = 34, padR = 14, W = 320 - padL - padR, H = 240 - padT - padB;
  const X = f => padL + (f / 100) * W;
  const Y = p => padT + (1 - p / 120) * H;
  const line = (a, b, c, d, co, w, dash = '') => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${co}" stroke-width="${w}" ${dash}/>`;
  const poly = (pts, co, w) => `<polyline points="${pts.map(([f, p]) => `${X(f)},${Y(p)}`).join(' ')}" fill="none" stroke="${co}" stroke-width="${w}"/>`;

  let g = '';
  for (let f = 0; f <= 100; f += 20) g += line(X(f), Y(0), X(f), Y(120), '#334155', 1);
  for (let p = 0; p <= 120; p += 20) g += line(X(0), Y(p), X(100), Y(p), '#334155', 1);
  g += `<rect x="${X(58)}" y="${Y(105)}" width="${X(75) - X(58)}" height="${Y(60) - Y(105)}" fill="rgba(231,76,60,0.45)"/>`;
  g += `<rect x="${X(35)}" y="${Y(35)}" width="${X(70) - X(35)}" height="${Y(15) - Y(35)}" fill="rgba(240,180,41,0.40)"/>`;
  g += line(X(0), Y(105), X(100), Y(105), 'var(--red)', 1.5, 'stroke-dasharray="4 3"');
  g += line(X(0), Y(125), X(100), Y(125), 'var(--red)', 1.5);
  g += poly(NC_UPPER, 'var(--accent)', 2);
  g += poly(NC_LOWER, '#a78bfa', 1.5);

  const cx = X(Math.max(0, Math.min(100, F))), cy = Y(Math.max(0, Math.min(120, P)));
  g += `<circle cx="${cx}" cy="${cy}" r="7" fill="${z.color}" opacity="0.35"/>`;
  g += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${z.color}" stroke="#fff" stroke-width="1"/>`;
  card.querySelector('svg').innerHTML = g;
}

// ══════════════════════════════════════════════
// V71: ABWR POWER-FLOW MAP
// ══════════════════════════════════════════════
function getABWRZone(P, F) {
  if (P < 3)  return { name:'SHUTDOWN / LOW POWER', color:'var(--muted)', advice:'Core essentially dead (<3%). Not on the operating envelope.' };
  if (P >= 125) return { name:'SCRAM IMMINENT', color:'var(--red)', advice:'≥125% — auto trip.' };
  if (P > 108)  return { name:'HI POWER', color:'var(--red)', advice:'>108% — reduce power now.' };
  if (F >= 30 && F <= 40 && P >= 30 && P <= 55) return { name:'NO OPS ZONE', color:'var(--red)', advice:'⛔ Restricted. Move flow out of 30–40% at this power.' };
  if (F >= 40 && F <= 50 && P >= 30 && P <= 65) return { name:'SURVEILLANCE', color:'var(--orange)', advice:'⚠️ Surveillance band. Monitor closely.' };
  if (F >= 25) { const mellaP = 55 + (63/55) * (F - 25); if (P > mellaP) return { name:'MELLLA / INSTABILITY', color:'var(--red)', advice:'⚠️ Too little flow for this power — boiling instability. Raise flow or cut power.' }; }
  else if (P > 55) return { name:'MELLLA / INSTABILITY', color:'var(--red)', advice:'⚠️ Very low flow at high power — unstable.' };
  if (F >= 75) { const cavP = 20 + (18/35) * (F - 75); if (P < cavP) return { name:'CAVITATION RISK', color:'var(--red)', advice:'⚠️ Too much flow for this power — pump cavitation/wear. Reduce flow or raise power.' }; }
  if (F >= 45 && F <= 84) return { name:'BEP (Best Efficiency)', color:'var(--green)', advice:'✅ Optimal flow 45–84% — best fuel efficiency.' };
  return { name:'NORMAL OPERATION', color:'var(--accent)', advice:'Within safe operating limits.' };
}

  // CAVITATION: below the bottom-right line (F 75→110 maps to P 20→38)
  if (F >= 75) {
    const cavP = 20 + (18/35) * (F - 75);
    if (P < cavP) return { name:'CAVITATION RISK', color:'var(--red)', advice:'⚠️ Too much flow for this power — pump cavitation/wear. Reduce flow or raise power.' };
  }

  // BEP (Best Efficiency Point) — fuel-saving band
  if (F >= 45 && F <= 84)
    return { name:'BEP (Best Efficiency)', color:'var(--green)', advice:'✅ Optimal flow 45–84% — best fuel efficiency.' };

  return { name:'NORMAL OPERATION', color:'var(--accent)', advice:'Within safe operating limits.' };
}

function renderABWRMap(P, F) {
  const card = document.getElementById('abwrMapCard');
  if (!card) return;
  
  const show = document.getElementById('reactorType').value === 'ABWR';
  card.style.display = show ? 'block' : 'none';
  if (!show) return;

  const z = getABWRZone(P, F);
  const st = document.getElementById('abwrStatus');
  st.textContent = z.name;
  st.style.color = z.color;
  st.style.textShadow = `0 0 12px ${z.color}`;
  document.getElementById('abwrAdvice').textContent = z.advice;

  const ro = document.getElementById('abwrReadout');
  if (ro) ro.innerHTML = `PWR ${P.toFixed(1)}% · FLOW ${F.toFixed(1)}%`;

  // SVG Drawing (ViewBox 0 0 320 240)
  const padL = 40, padT = 10, padB = 30, padR = 10;
  const W = 320 - padL - padR;
  const H = 240 - padT - padB;
  
  // Map scale: 0-120 for both axes
  const X = f => padL + (f / 120) * W;
  const Y = p => padT + (1 - p / 120) * H;

  const line = (a, b, c, d, co, w, dash = '') => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${co}" stroke-width="${w}" ${dash}/>`;
  const poly = (pts, co, w, fill = 'none') => `<polygon points="${pts.map(([f, p]) => `${X(f)},${Y(p)}`).join(' ')}" fill="${fill}" stroke="${co}" stroke-width="${w}"/>`;
  const rect = (x1, y1, x2, y2, co) => `<rect x="${X(x1)}" y="${Y(y2)}" width="${X(x2)-X(x1)}" height="${Y(y1)-Y(y2)}" fill="${co}"/>`;

  let g = '';
  
  // Grid
  for(let f=0; f<=120; f+=20) g += line(X(f), Y(0), X(f), Y(120), '#334155', 1);
  for(let p=0; p<=120; p+=20) g += line(X(0), Y(p), X(120), Y(p), '#334155', 1);

  // Horizontal reference lines
  g += line(X(0), Y(55), X(120), Y(55), 'var(--accent)', 1, 'stroke-dasharray="2 2"');
  g += line(X(0), Y(70), X(120), Y(70), 'var(--accent)', 1, 'stroke-dasharray="2 2"');
  g += line(X(0), Y(100), X(120), Y(100), 'var(--accent)', 1.5);
  g += line(X(0), Y(108), X(120), Y(108), 'var(--red)', 1, 'stroke-dasharray="4 3"');
  g += line(X(0), Y(125), X(120), Y(125), 'var(--red)', 1.5, 'stroke-dasharray="4 3"');

  // Outer envelope (safe operating region)
  const envelope = [[0,0], [25,0], [25,55], [40,70], [80,118], [110,38], [75,20], [25,0]];
  g += poly(envelope, 'var(--accent)', 2, 'rgba(77,166,255,0.05)');

  // NO OPS zone (red rectangle)
  g += rect(30, 30, 40, 60, 'rgba(231,76,60,0.7)');
  
  // SURVEILLANCE zone (orange rectangle)
  g += rect(40, 30, 50, 65, 'rgba(240,180,41,0.7)');

  // BEP zone (45-84% flow band)
  g += `<rect x="${X(45)}" y="${Y(100)}" width="${X(84)-X(45)}" height="${Y(20)-Y(100)}" fill="rgba(62,207,142,0.15)"/>`;
  g += `<text x="${X(64)}" y="${Y(25)}" fill="var(--green)" font-size="9" text-anchor="middle">BEP 45-84%</text>`;

  // MELLLA boundary line (left side)
  g += line(X(25), Y(55), X(40), Y(70), 'var(--red)', 2);
  g += line(X(40), Y(70), X(80), Y(118), 'var(--red)', 2);

  // CAVITATION boundary line (bottom-right)
  g += line(X(75), Y(20), X(110), Y(38), 'var(--red)', 2);

  // Labels
  g += `<text x="${X(15)}" y="${Y(55)}" fill="var(--accent)" font-size="8" text-anchor="end">55%</text>`;
  g += `<text x="${X(15)}" y="${Y(70)}" fill="var(--accent)" font-size="8" text-anchor="end">70%</text>`;
  g += `<text x="${X(15)}" y="${Y(100)}" fill="var(--accent)" font-size="8" text-anchor="end">100%</text>`;
  g += `<text x="${X(15)}" y="${Y(108)}" fill="var(--red)" font-size="8" text-anchor="end">108%</text>`;
  g += `<text x="${X(15)}" y="${Y(125)}" fill="var(--red)" font-size="8" text-anchor="end">125%</text>`;

  // Current point
  const cx = X(Math.max(0, Math.min(120, F))), cy = Y(Math.max(0, Math.min(120, P)));
  g += `<circle cx="${cx}" cy="${cy}" r="6" fill="${z.color}" opacity="0.4"/>`;
  g += `<circle cx="${cx}" cy="${cy}" r="3" fill="${z.color}" stroke="#fff" stroke-width="1"/>`;

  card.querySelector('svg').innerHTML = g;
}

// ══════════════════════════════════════════════
// TRANSIENT SIMULATION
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
    if (e.target.value === 'intervene' && document.querySelectorAll('.schedule-row').length === 0) addScheduleRow();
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
    <input type="number" placeholder="APRM %" value="80" min="0" max="150" step="0.001" style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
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
    if (powers.length === 0) for (let i = 0; i < nSteps; i++) powers.push(SNAPSHOT.aprm / 100.0);
  }
  
  const history = simulateStatic(iodine01, SNAPSHOT.xenon01, powers, SNAPSHOT.type, SNAPSHOT.recirc);
  renderStaticResults(history, SNAPSHOT, gameMins, handsOff);
}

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
    sf *= (MODE_CONSTANTS[SNAPSHOT.type] || 1.30);
    const pressure = getVal('pressure') || 7100;
    if (SNAPSHOT.type === 'RBMK') { sf -= (SNAPSHOT.recirc / 100.0) * 1.5; sf += (7100 - pressure) * 0.0002; }
    else if (SNAPSHOT.type === 'Self-Circulating') { sf += (pressure - 7100) * 0.00015; sf -= (1.0 - (SNAPSHOT.recirc / 100.0)) * 0.0003; }
    else if (SNAPSHOT.type === 'ABWR') { sf += (pressure - 7100) * 0.00008; }
    return Math.max(0.0001, sf);
  };

  const ctxIodine = document.getElementById('liveChartIodine').getContext('2d');
  const ctxXenon = document.getElementById('liveChartXenon').getContext('2d');
  const ctxPeriod = document.getElementById('liveChartPeriod').getContext('2d');

  const getChartOptions = (yLabel) => ({
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: false } },
    scales: { x: { title: { display: true, text: 'Time (game-min)' }, ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: yLabel } } }
  });

  simChartI = new Chart(ctxIodine, { type: 'line', data: { labels: simLabels, datasets: [{ label: 'Iodine', data: simIodineData, borderColor: '#a78bfa', backgroundColor: 'rgba(167,139,250,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }, { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }] }, options: getChartOptions('Iodine (%)') });
  simChartX = new Chart(ctxXenon, { type: 'line', data: { labels: simLabels, datasets: [{ label: 'Xenon', data: simXenonData, borderColor: '#3ecf8e', backgroundColor: 'rgba(62,207,142,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }, { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }] }, options: getChartOptions('Xenon (%)') });
  simChartP = new Chart(ctxPeriod, { type: 'line', data: { labels: simLabels, datasets: [{ label: 'Period', data: simPeriodData, borderColor: '#f0b429', backgroundColor: 'rgba(240,180,41,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }, { label: 'Projection', data: [], borderColor: 'rgba(180,180,180,0.6)', backgroundColor: 'rgba(180,180,180,0.08)', borderWidth: 1.5, borderDash: [5,5], fill: true, pointRadius: 0 }] }, options: getChartOptions('Period (s)') });

  activeCharts.push(simChartI, simChartX, simChartP);

  const tickRateMs = 100;
  const gameSecPerTick = (tickRateMs / 1000) * GAME_SECONDS_PER_REAL_SECOND * speed;

  liveInterval = setInterval(() => {
    if (!simInfMode && simStep >= simPowers.length) { clearInterval(liveInterval); dynamicSimRunning = false; document.getElementById('liveClock').textContent = "COMPLETE"; return; }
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

    document.getElementById('liveClock').textContent = simInfMode ? `${currentGameMin.toFixed(1)} game-min (∞ running)` : `${currentGameMin.toFixed(1)} / ${totalGameMins.toFixed(1)} game-min`;
    document.getElementById('liveAPRM').textContent = (currentPower * 100).toFixed(3) + '%';
    document.getElementById('livePeriod').textContent = isFinite(period) ? period.toFixed(1) + 's' : '∞';

    const rateEl = document.getElementById('liveRate');
    if (isFinite(rate)) { rateEl.textContent = (rate > 0 ? '+' : '') + rate.toFixed(2) + '%/s'; rateEl.style.color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)'); }
    else { rateEl.textContent = '0.00%/s'; rateEl.style.color = 'var(--muted)'; }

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

function stopStopwatch() {
  stopwatchStopped = true;
  if (liveInterval) { clearInterval(liveInterval); liveInterval = null; }
  dynamicSimRunning = false;
  const clock = document.getElementById('liveClock');
  if (clock) clock.textContent = "STOPPED BY USER";
  const btn = document.getElementById('stopWatchBtn');
  if (btn) { btn.textContent = '⏹ Stopped'; btn.disabled = true; }
}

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
  const calib = MODE_CONSTANTS[snap.type] || 1.30;
  const pressure = getVal('pressure') || 7100;

  const sfAt = (i) => {
    const vc = calcVoidCoeff(history[i].power * 100, snap.recirc, snap.type);
    let rTerm = snap.rodTerm;
    if (snap.type === 'RBMK' && snap.rods >= 60 && snap.rods <= 80) rTerm *= 0.4;
    let sf = 2 * rTerm * snap.densityTerm * snap.fuelTerm * (1 - history[i].xenon) * vc;
    sf *= calib;
    if (snap.type === 'RBMK') { sf -= (snap.recirc / 100.0) * 1.5; sf += (7100 - pressure) * 0.0002; }
    else if (snap.type === 'Self-Circulating') { sf += (pressure - 7100) * 0.00015; sf -= (1.0 - (snap.recirc / 100.0)) * 0.0003; }
    else if (snap.type === 'ABWR') { sf += (pressure - 7100) * 0.00008; }
    return Math.max(0.0001, sf);
  };
  const periodAt = (i) => reactorPeriod(sfAt(i));

  const container = document.getElementById('transientResults');
  let html = `<div class="panel"><h2>Simulation Graphs</h2>
    <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div><div class="graph-container"><canvas id="chartIodine"></canvas></div>
    <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div><div class="graph-container"><canvas id="chartXenon"></canvas></div>
    <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s)</div><div class="graph-container"><canvas id="chartPeriod"></canvas></div>
    <div class="graph-title" style="color: var(--orange);">4. Fuel Remaining (%)</div><div class="graph-container"><canvas id="chartFuel"></canvas></div>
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
      html += `<tr><td>${(h.t/60).toFixed(1)}m</td><td>${(h.power*100).toFixed(3)}%</td><td>${(h.iodine*100).toFixed(1)}%</td><td>${(h.xenon*100).toFixed(1)}%</td><td style="color:${rateClr};">${rateStr}</td><td style="color:${sf >= 1 ? 'var(--red)' : 'var(--yellow)'};font-weight:600;">${(sf*100).toFixed(1)}%</td></tr>`;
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
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;color:var(--muted);margin-bottom:10px;">Based on end state: reactivity ${(finalSf*100).toFixed(1)}%, xenon ${(last.xenon*100).toFixed(1)}%</div>
    ${buildImprovementsHTML(finalSf, snap.recirc, snap.voidCoeff, snap.rodTerm, snap.densityTerm, snap.fuelTerm, endXenonTerm, last.power*100, snap.rods, last.xenon, snap.type)}
  </div>`;

  html += `<div class="panel" style="text-align: center;"><button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset Calculator & Start Over</button></div>`;

  container.innerHTML = html;
  container.classList.add('visible');

  const labels = [], iodineData = [], xenonData = [], periodData = [], fuelData = [];
  const stepSize = Math.max(1, Math.floor(history.length / 200));
  const startFuel = parseFloat(document.getElementById('fuel').value) || 54.21;
  
  const transientMultiplier = parseFloat(document.getElementById('transientBurnSpeed')?.value) || 0.795;
  
  for (let i = 0; i < history.length; i += stepSize) {
    labels.push((history[i].t / 60).toFixed(1));
    iodineData.push(history[i].iodine * 100);
    xenonData.push(history[i].xenon * 100);
    const p = periodAt(i);
    periodData.push(isFinite(p) ? Math.max(-500, Math.min(500, p)) : 500);
    
    const cumulativePower = history.slice(0, i + stepSize).reduce((sum, h) => sum + h.power, 0);
    const avgPower = cumulativePower / (i + stepSize);
    const hoursElapsed = (i + stepSize) / 3600;
    const burned = transientMultiplier * avgPower * hoursElapsed * 10;
    fuelData.push(Math.max(0, startFuel - burned));
  }

  const getChartOptions = (yLabel) => ({ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { title: { display: true, text: 'Time (game-min)' } }, y: { title: { display: true, text: yLabel } } } });

  activeCharts.push(new Chart(document.getElementById('chartIodine').getContext('2d'), { type: 'line', data: { labels, datasets: [{ data: iodineData, borderColor: '#a78bfa', backgroundColor: 'rgba(167,139,250,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] }, options: getChartOptions('Iodine (%)') }));
  activeCharts.push(new Chart(document.getElementById('chartXenon').getContext('2d'), { type: 'line', data: { labels, datasets: [{ data: xenonData, borderColor: '#3ecf8e', backgroundColor: 'rgba(62,207,142,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] }, options: getChartOptions('Xenon (%)') }));
  activeCharts.push(new Chart(document.getElementById('chartPeriod').getContext('2d'), { type: 'line', data: { labels, datasets: [{ data: periodData, borderColor: '#f0b429', backgroundColor: 'rgba(240,180,41,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] }, options: getChartOptions('Period (s)') }));
  activeCharts.push(new Chart(document.getElementById('chartFuel').getContext('2d'), { type: 'line', data: { labels, datasets: [{ data: fuelData, borderColor: '#ff8c42', backgroundColor: 'rgba(255,140,66,0.15)', borderWidth: 2, fill: true, pointRadius: 0 }] }, options: getChartOptions('Fuel (%)') }));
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

  let html = `<div class="panel"><h2>Reactor Period Drift Analysis</h2><div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;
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
  if (!isFinite(pStart) || !isFinite(pEnd)) html += `<li>Involves infinite period — reactor crosses criticality.</li>`;
  else if (pStart > 0 && pEnd > 0) html += `<li>Period ${pEnd > pStart ? 'LENGTHENING' : 'SHORTENING'} (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
  else if (pStart < 0 && pEnd < 0) html += `<li>Negative period ${Math.abs(pEnd) > Math.abs(pStart) ? 'LENGTHENING' : 'SHORTENING'} (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
  html += `</ul></div>`;

  if (handsOff) html += `<div class="verdict ok"><b>HANDS-OFF PERIOD VERDICT:</b><br>Doing nothing leads to period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.</div>`;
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

  let html = `<div class="panel"><h2>Duration Analysis</h2><div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;
  html += `<div class="period-line"><span class="time">Current state</span><span class="period">${startCat}</span></div>`;
  if (changeIdx === null) html += `<div class="period-line"><span class="time">Duration</span><span class="period">ENTIRE simulation (${totalMin.toFixed(1)} game-min)</span></div>`;
  else html += `<div class="period-line"><span class="time">Changes to ${cats[changeIdx]} at</span><span class="period">t = ${(history[changeIdx].t/60).toFixed(1)} game-min</span></div>`;
  html += `</div>`;

  html += `<div style="margin-top:14px;"><div class="timeline-row header"><div>Category</div><div>From</div><div>To</div><div>Duration</div></div>`;
  let segStart = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || cats[i] !== cats[segStart]) {
      const segEnd = i - 1;
      const tFrom = history[segStart].t / 60;
      const tTo = history[segEnd].t / 60;
      html += `<div class="timeline-row"><div class="cat">${cats[segStart]}</div><div>${tFrom.toFixed(1)}</div><div>${tTo.toFixed(1)}</div><div>${(tTo - tFrom).toFixed(1)}</div></div>`;
      segStart = i;
    }
  }
  html += `</div></div>`;
  return html;
}
