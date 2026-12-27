// ══════════════════════════════════════════════
// UI MODE & LOCKS
// ══════════════════════════════════════════════
function switchInputMode(mode) {
  const manualSection = document.getElementById('manualInputSection');
  const autoSection = document.getElementById('autoInputSection');
  const btnManual = document.getElementById('btnManual');
  const btnAuto = document.getElementById('btnAuto');

  // Manual Burn Controls
  const manualBurnBtn = document.getElementById('manualFuelBurnBtn');
  const manualDynDisplay = document.getElementById('manualDynamicFuelDisplay');
  const manualBurnInfo = document.getElementById('manualFuelBurnInfo');
  const manualBurnSpeed = document.getElementById('manualBurnSpeed'); // ✅ NEW

  // Auto Burn Controls
  const autoBurnBtn = document.getElementById('fuelBurnBtn');
  const autoDynDisplay = document.getElementById('dynamicFuelDisplay');
  const autoBurnInfo = document.getElementById('fuelBurnInfo');
  const autoBurnSpeed = document.getElementById('autoBurnSpeed'); // ✅ NEW

  if (mode === 'manual') {
    // Show Manual Section
    manualSection.style.display = 'block';
    autoSection.style.display = 'none';
    
    // Update Tab Buttons
    btnManual.style.background = 'var(--accent)';
    btnManual.style.color = 'white';
    btnAuto.style.background = 'var(--panel-2)';
    btnAuto.style.color = 'var(--text)';
    
    // ✅ Show Manual Burn Controls
    if (manualBurnBtn) manualBurnBtn.style.display = 'inline-block';
    if (manualDynDisplay) manualDynDisplay.style.display = 'inline-block';
    if (manualBurnInfo) manualBurnInfo.style.display = 'inline-block';
    if (manualBurnSpeed) manualBurnSpeed.style.display = 'inline-block'; 
    
    // ✅ Hide Auto Burn Controls
    if (autoBurnBtn) autoBurnBtn.style.display = 'none';
    if (autoDynDisplay) autoDynDisplay.style.display = 'none';
    if (autoBurnInfo) autoBurnInfo.style.display = 'none';
    if (autoBurnSpeed) autoBurnSpeed.style.display = 'none'; 
    
    stopLiveUpdates();
  } else {
    // Show Auto Section
    manualSection.style.display = 'none';
    autoSection.style.display = 'block';
    
    // Update Tab Buttons
    btnAuto.style.background = 'var(--accent)';
    btnAuto.style.color = 'white';
    btnManual.style.background = 'var(--panel-2)';
    btnManual.style.color = 'var(--text)';
    
    // ✅ Hide Manual Burn Controls
    if (manualBurnBtn) manualBurnBtn.style.display = 'none';
    if (manualDynDisplay) manualDynDisplay.style.display = 'none';
    if (manualBurnInfo) manualBurnInfo.style.display = 'none';
    if (manualBurnSpeed) manualBurnSpeed.style.display = 'none'; 
    
    // Auto controls only visible when fuel is locked
    if (lockedFields.fuel) {
      if (autoBurnBtn) autoBurnBtn.style.display = 'inline-block';
      if (autoDynDisplay) autoDynDisplay.style.display = 'inline-block';
      if (autoBurnInfo) autoBurnInfo.style.display = 'inline-block';
      if (autoBurnSpeed) autoBurnSpeed.style.display = 'inline-block'; // ✅ Show Auto Speed
    } else {
      if (autoBurnBtn) autoBurnBtn.style.display = 'none';
      if (autoDynDisplay) autoDynDisplay.style.display = 'none';
      if (autoBurnInfo) autoBurnInfo.style.display = 'none';
      if (autoBurnSpeed) autoBurnSpeed.style.display = 'none'; // ✅ Hide Auto Speed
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
    const autoBurnSpeed = document.getElementById('autoBurnSpeed'); // ✅ Ensure this is here
    
    if (burnBtn && dynDisplay && burnInfo) {
      if (lockedFields.fuel) {
        burnBtn.style.display = 'inline-block';
        dynDisplay.style.display = 'inline-block';
        burnInfo.style.display = 'inline-block';
        if (autoBurnSpeed) autoBurnSpeed.style.display = 'inline-block'; // ✅ Show it when locked
        
        if (fuelBurnEnabled) toggleFuelBurn();
      } else {
        burnBtn.style.display = 'none';
        dynDisplay.style.display = 'none';
        burnInfo.style.display = 'none';
        if (autoBurnSpeed) autoBurnSpeed.style.display = 'none'; // ✅ Hide it when unlocked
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
  
  const btns = [
    document.getElementById('manualFuelBurnBtn'),
    document.getElementById('fuelBurnBtn')
  ];
  
  btns.forEach(btn => {
    if (!btn) return;
    if (fuelBurnEnabled) {
      btn.textContent = '🔥 Fuel Auto-Burn: ON';
      btn.style.background = 'var(--orange)';
      btn.style.color = 'white';
      btn.style.borderColor = 'var(--orange)';
    } else {
      btn.textContent = '🔥 Fuel Auto-Burn: OFF';
      btn.style.background = 'var(--panel-2)';
      btn.style.color = 'var(--text)';
      btn.style.borderColor = 'var(--border)';
    }
  });

  if (fuelBurnEnabled) startFuelBurnSimulation();
  else stopFuelBurnSimulation();
}

function onReactorTypeChange() {
  const typeSelect = document.getElementById('reactorType');
  const type = typeSelect.value;
  const natEl = document.getElementById('natCircOut');
  const recircWarn = document.getElementById('rmkRecircWarning');
  const pressureField = document.getElementById('pressureField');

  // ✅ 1. Apply Unique Defaults based on Reactor Type
  const selectedOption = typeSelect.options[typeSelect.selectedIndex];
  if (selectedOption && selectedOption.getAttribute('data-defaults')) {
    try {
      const defaults = JSON.parse(selectedOption.getAttribute('data-defaults'));
      
      // Only update if the user hasn't manually locked/changed them significantly, 
      // or just force update to show the "Recommended" state.
      document.getElementById('aprm').value = defaults.aprm;
      document.getElementById('recirc').value = defaults.recirc;
      document.getElementById('temp').value = defaults.temp;
      document.getElementById('rods').value = defaults.rods;
      document.getElementById('fuel').value = defaults.fuel;
      document.getElementById('xenon').value = defaults.xenon;
      document.getElementById('pressure').value = defaults.pressure;
      
      // Update previews immediately
      updatePreviews();
    } catch (e) {
      console.error("Error parsing defaults:", e);
    }
  }

  // ✅ 2. Update UI Text & Warnings
  if (type === 'Stable') {
    natEl.textContent = "Natural Circulation: Minimal (Highly Dampened)";
    recircWarn.style.display = 'none';
  } else if (type === 'Classic') {
    natEl.textContent = "Natural Circulation: Moderate (Standard BWR)";
    recircWarn.style.display = 'none';
  } else if (type === 'Self-Circulating') {
    natEl.textContent = "Natural Circulation: High (Prone to Oscillation)";
    recircWarn.style.display = 'none';
  } else if (type === 'RBMK') {
    natEl.textContent = "Natural Circulation: Variable (INVERSE MCP LOGIC)";
    recircWarn.style.display = 'block';
    recircWarn.innerHTML = "⚠️ RBMK INVERSE: Increasing Recirculation (MCP) drives power DOWN. Keep Rods away from 60-80% zone!";
  }

  if (pressureField) pressureField.style.display = (type === 'Classic') ? 'none' : 'block';
  
  // Recalculate snapshot with new defaults
  if (document.getElementById('snapshotPanel').classList.contains('visible')) {
      calculateSnapshot();
  }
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
    if (inf) minsInput.value = '∞';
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

function calculateSnapshot() {
  if (fuelBurnEnabled) return;
  
  hideError();
  const type = document.getElementById('reactorType').value;
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const rods = getVal('rods');
  const fuel = getVal('fuel');
  const xenonPct = getVal('xenon');
  const pressure = getVal('pressure') || 7100;

  // ✅ UPDATED: APRM max limit increased to 150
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
    warnEl.textContent = "🚨 DANGER: Positive void coefficient. MCP (Recirculation) is INVERSE (Higher flow = LOWER power). Pressure drops INCREASE power.";
    warnEl.style.cssText = 'background:rgba(231,76,60,0.15);color:var(--red);border:1px solid var(--red);padding:12px;border-radius:6px;font-weight:bold;';
    rmkChecklist.style.display = 'block';
    rmkRodWarn.style.display = (rods >= 60 && rods <= 80) ? 'block' : 'none';
    
    // ✅ UPDATED V2.2 CHECKLIST
    rmkChecklist.innerHTML = `
      <h4 style="color: var(--accent); margin-bottom: 6px;">RBMK Specific Rules (V2.2):</h4>
      <ul style="margin-left: 18px; color: var(--muted); line-height: 1.6;">
        <li>1. <b>Voiding Fraction:</b> Typically 0-20%. >20% is safe ONLY if Drum Level > 1.5m.</li>
        <li>2. <b>Overheating:</b> Alarm at 60%. <b>AZ-3 trips at 55%</b> (drops power to 20% APRM).</li>
        <li>3. <b>Drum Level:</b> Keep > 1.0m (or 1.5m if Demand > 1000MW). High level (>1.0m) drops Steam Quality & power.</li>
        <li>4. <b>MCP (Recirculation):</b> INVERSE direction. Higher MCP flow = LOWER power. Startup: U1=60%, U2=69%.</li>
        <li>5. <b>Pressure:</b> Keep at 7.1 MPa (7100 kPa). Fluctuations cause major power disruptions.</li>
        <li>6. <b>Rod Control:</b> Auto-control NOT recommended (pulls in banks, messes up LPRM/Temp balance).</li>
      </ul>
    `;
  }

  document.getElementById('factorTable').innerHTML = `
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(1)}×0.8/100 ${type === 'RBMK' && rods >= 60 && rods <= 80 ? '× 0.4 (Penalty)' : ''} = ${rodTerm.toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${densityTerm.toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${fuelTerm.toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${xenonTerm.toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (APRM ${aprm.toFixed(3)}%, recirc ${recirc.toFixed(1)}%)</td></tr>
    <tr><td style="color:var(--green)">Calibration Mult</td><td style="color:var(--green)">× ${(MODE_CONSTANTS[type] || 1.406).toFixed(3)}</td></tr>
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

  if (!isLiveRefresh) document.getElementById('snapshotPanel').scrollIntoView({ behavior: 'smooth' });
}

function buildImprovementsHTML(sf, recirc, voidCoeff, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01, type) {
  const calib = MODE_CONSTANTS[type] || 1.406;
  let html = `<div class="improvement"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  // ✅ TYPE-SPECIFIC CRITICALITY ADVICE
  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    
    if (type === 'RBMK') {
      html += `<li><b>RBMK Trim:</b> Lower Recirculation slightly to INCREASE reactivity (Inverse Effect).</li>`;
      html += `<li><b>Pressure:</b> Ensure pressure is exactly 7100 kPa. Drops below 7000 kPa will spike power.</li>`;
    } else if (type === 'Self-Circulating') {
      html += `<li><b>Warning:</b> Self-Circulating is unstable at criticality. Avoid large recirculation changes.</li>`;
      html += `<li><b>Trim:</b> Adjust Recirculation ${recirc.toFixed(0)}% → 100% for small reactivity gain.</li>`;
    } else {
      // Stable / Classic
      if (recirc < 100) {
        const sensPerPct = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100;
        html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: +${(sensPerPct*(100-recirc)*100).toFixed(2)}% reactivity</li>`;
      }
    }
    html += `</ul></div>`;
    return html;
  }

  html += sf < 1 ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>` : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;
  html += `<ul>`;
  
  // ✅ 1. RECIRCULATION LOGIC (INVERSE FOR RBMK)
  if (type === 'RBMK') {
    if (sf < 1.0) {
      html += `<li><b>1. Recirculation (MCP):</b> LOWER recirculation from ${recirc.toFixed(0)}% to INCREASE power. (Inverse Effect: +${((recirc/100)*1.5*100).toFixed(2)}% potential gain)</li>`;
    } else {
      html += `<li><b>1. Recirculation (MCP):</b> RAISE recirculation to DECREASE power. (Inverse Effect)</li>`;
    }
  } else if (type === 'Self-Circulating') {
    const sensPerPct = (calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100) * 1.5; // 1.5x sensitivity
    if (sf < 1.0 && recirc < 100) html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>+${(sensPerPct*(100-recirc)*100).toFixed(2)}%</b> (High Sensitivity!)</li>`;
  } else {
    // Classic / Stable
    const sensPerPct = calib * 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - voidCoeff) / 100;
    if (recirc < 100) html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>+${(sensPerPct*(100-recirc)*100).toFixed(2)}%</b> reactivity</li>`;
  }

  // ✅ 2. ROD LOGIC (RBMK PENALTY ZONE)
  if (type === 'RBMK' && rods >= 60 && rods <= 80) {
    html += `<li><b>2. Control rods (RBMK):</b> ⚠️ You are in the Graphite Displacer Zone (60-80%). Pulling rods further will initially DROP power. Push rods BELOW 60% or ABOVE 80%.</li>`;
  } else {
    const rodSensPerPct = calib * 2 * 0.8 / 100 * densityTerm * fuelTerm * xenonTerm * voidCoeff;
    if (sf < 1.0 && rods < 100) html += `<li><b>2. Control rods:</b> ${rods.toFixed(0)}% → 100% gives <b>${(rodSensPerPct * (100 - rods)*100).toFixed(2)}%</b></li>`;
  }

  // ✅ 3. PRESSURE LOGIC (RBMK INVERSE)
  if (type === 'RBMK') {
     html += `<li><b>3. Pressure:</b> Keep at 7100 kPa. If Subcritical, LOWERING pressure will INCREASE reactivity.</li>`;
  }

  // ✅ 4. XENON
  if (xenon01 > 0 && sf < 1.0) {
    const gainFull = calib * 2 * rodTerm * densityTerm * fuelTerm * xenon01 * voidCoeff;
    html += `<li><b>${type === 'RBMK' ? '4' : '3'}. Xenon decay:</b> ${(xenon01*100).toFixed(1)}% → 0% gives <b>${(gainFull*100).toFixed(2)}%</b></li>`;
  }
  
  html += `</ul></div>`;
  return html;
}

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
    sf *= (MODE_CONSTANTS[SNAPSHOT.type] || 1.406);
    const pressure = getVal('pressure') || 7100;
    if (SNAPSHOT.type === 'RBMK') { sf -= (SNAPSHOT.recirc / 100.0) * 1.5; sf += (7100 - pressure) * 0.0002; }
    else if (SNAPSHOT.type === 'Self-Circulating') { sf += (pressure - 7100) * 0.0001; sf -= (1.0 - (SNAPSHOT.recirc / 100.0)) * 0.00025; }
    else if (SNAPSHOT.type === 'Stable') { sf += (pressure - 7100) * 0.00005; }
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
    
    // ✅ UPDATED: 3 decimal places for APRM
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
  const calib = MODE_CONSTANTS[snap.type] || 1.406;
  const pressure = getVal('pressure') || 7100;

  const sfAt = (i) => {
    const vc = calcVoidCoeff(history[i].power * 100, snap.recirc, snap.type);
    let rTerm = snap.rodTerm;
    if (snap.type === 'RBMK' && snap.rods >= 60 && snap.rods <= 80) rTerm *= 0.4;
    let sf = 2 * rTerm * snap.densityTerm * snap.fuelTerm * (1 - history[i].xenon) * vc;
    sf *= calib;
    if (snap.type === 'RBMK') { sf -= (snap.recirc / 100.0) * 1.5; sf += (7100 - pressure) * 0.0002; }
    else if (snap.type === 'Self-Circulating') { sf += (pressure - 7100) * 0.0001; sf -= (1.0 - (snap.recirc / 100.0)) * 0.00025; }
    else if (snap.type === 'Stable') { sf += (pressure - 7100) * 0.00005; }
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
      
      // ✅ UPDATED: 3 decimal places for Power/APRM in log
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

// ✅ NEW: V2.2 AZ Protection Risk Calculator
function updateAZProtectionStatus(type, aprm, pressure) {
  const box = document.getElementById('azProtectionBox');
  const list = document.getElementById('azStatusList');
  
  if (type !== 'RBMK') {
    box.style.display = 'none';
    return;
  }
  
  box.style.display = 'block';
  let risks = [];
  
  // AZ-5 (Scram) Thresholds
  if (aprm >= 125) risks.push(`<span style="color:var(--red);font-weight:bold;">🔴 CRITICAL: AZ-5 SCRAM TRIGGERED (APRM ≥ 125%)</span>`);
  else if (aprm > 110) risks.push(`<span style="color:var(--orange);font-weight:bold;">🟠 HIGH RISK: AZ-1 Trip (> 110% APRM)</span>`);
  
  // Pressure Thresholds (Converted MPa to kPa)
  if (pressure >= 10000) risks.push(`<span style="color:var(--red);font-weight:bold;">🔴 CRITICAL: AZ-5 SCRAM TRIGGERED (Pressure ≥ 10 MPa)</span>`);
  else if (pressure > 8500) risks.push(`<span style="color:var(--orange);font-weight:bold;">🟠 HIGH RISK: AZ-2 Trip (> 8.5 MPa)</span>`);
  
  // Safe Operating Range
  if (risks.length === 0) {
    list.innerHTML = `<span style="color:var(--green);">✅ All parameters within safe operating limits.</span><br>
      <span style="font-size:0.75rem;color:var(--muted);">AZ-1: >110% APRM | AZ-2: >8.5 MPa | AZ-5: >125% APRM or >10 MPa</span>`;
    box.style.borderLeftColor = 'var(--green)';
  } else {
    list.innerHTML = risks.join('<br>');
    box.style.borderLeftColor = aprm >= 125 || pressure >= 10000 ? 'var(--red)' : 'var(--orange)';
  }
}
