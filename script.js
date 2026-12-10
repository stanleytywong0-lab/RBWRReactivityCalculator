// ══════════════════════════════════════════════
// Constants
// ══════════════════════════════════════════════
// 1 game-min = 11 real-sec -> 60 / 11 = 5.4545 game-sec per real-sec
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;   
const GAME_SCALING = 0.00025;

// ══════════════════════════════════════════════
// Helpers
// ══════════════════════════════════════════════
function gameMinToRealSec(gm) {
  return gm * 60.0 / GAME_SECONDS_PER_REAL_SECOND;
}
function realSecToGameMin(rs) {
  return rs * GAME_SECONDS_PER_REAL_SECOND / 60.0;
}

function getVal(id) { return parseFloat(document.getElementById(id).value); }

function showError(msg) {
  const el = document.getElementById('errorMsg');
  el.textContent = msg;
  el.classList.add('visible');
}
function hideError() {
  document.getElementById('errorMsg').classList.remove('visible');
}

function validateRange(value, min, max, name) {
  if (isNaN(value)) return `${name} is empty. Please enter a number.`;
  if (value < min || value > max) return `${name} must be between ${min} and ${max}.`;
  return null;
}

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
  // Hide panels
  document.getElementById('snapshotPanel').classList.remove('visible');
  document.getElementById('transientPanel').classList.remove('visible');
  document.getElementById('transientResults').classList.remove('visible');
  document.getElementById('transientResults').innerHTML = '';
  document.getElementById('saveBanner').style.display = 'none';
  
  // Clear charts memory
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  // Restore defaults
  document.getElementById('aprm').value = '80';
  document.getElementById('recirc').value = '50';
  document.getElementById('temp').value = '280';
  document.getElementById('rods').value = '60';
  document.getElementById('fuel').value = '54.21';
  document.getElementById('xenon').value = '44.4';
  
  updatePreviews();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function saveResult() {
  if (!SNAPSHOT || Object.keys(SNAPSHOT).length === 0) return;
  
  const saveData = {
    timestamp: new Date().toLocaleString(),
    inputs: {
      aprm: document.getElementById('aprm').value,
      recirc: document.getElementById('recirc').value,
      temp: document.getElementById('temp').value,
      rods: document.getElementById('rods').value,
      fuel: document.getElementById('fuel').value,
      xenon: document.getElementById('xenon').value
    }
  };

  localStorage.setItem('rbwr_save', JSON.stringify(saveData));
  
  // Update UI to show saved
  document.getElementById('saveBanner').style.display = 'block';
  document.getElementById('saveDateText').textContent = `Saved on: ${saveData.timestamp}`;
  alert('Calculation saved to your browser!');
}

function loadSave() {
  const saved = localStorage.getItem('rbwr_save');
  if (!saved) return;

  const data = JSON.parse(saved);
  document.getElementById('aprm').value = data.inputs.aprm;
  document.getElementById('recirc').value = data.inputs.recirc;
  document.getElementById('temp').value = data.inputs.temp;
  document.getElementById('rods').value = data.inputs.rods;
  document.getElementById('fuel').value = data.inputs.fuel;
  document.getElementById('xenon').value = data.inputs.xenon;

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
// Physics
// ══════════════════════════════════════════════
function calcWaterDensity(t) {
  return -0.000004467711 * t**3
       - 0.000560288485 * t**2
       - 0.429148844451 * t
       + 1010.035413387815;
}

function calcVoidCoeff(aprmPct, recircPct) {
  const aprmFrac = aprmPct / 100.0;
  const baseVoid = 1.0 - 0.3 * aprmFrac;
  const recircFrac = recircPct / 100.0;
  return baseVoid + (1.0 - baseVoid) * recircFrac;
}

function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff) {
  const rodTerm = 0.2 + rods * 0.8 / 100.0;
  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - xenon01;
  return 2.0 * rodTerm * densityTerm * fuelTerm * xenonTerm * voidCoeff;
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
// Input live previews
// ══════════════════════════════════════════════
function updatePreviews() {
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');

  if (!isNaN(aprm)) {
    const baseVoid = 1.0 - 0.3 * (aprm / 100.0);
    document.getElementById('baseVoidOut').textContent =
      `Base Void Coeff: ${baseVoid.toFixed(4)}`;
    if (!isNaN(recirc)) {
      const vc = calcVoidCoeff(aprm, recirc);
      document.getElementById('voidOut').textContent =
        `Void Coeff: ${vc.toFixed(4)}`;
    }
  } else {
    document.getElementById('baseVoidOut').textContent = 'Base Void Coeff: —';
  }
  if (!isNaN(temp)) {
    const d = calcWaterDensity(temp);
    document.getElementById('densityOut').textContent =
      `Water Density: ${d.toFixed(1)} kg/m³`;
  } else {
    document.getElementById('densityOut').textContent = 'Water Density: —';
  }
}

function updateRealTimePreview() {
  const unit = document.getElementById('timeUnit').value;
  const label = document.getElementById('durLabel');
  const mins = getVal('minutes');
  
  if (unit === 'real') {
    label.textContent = '(real-min)';
    if (!isNaN(mins) && mins > 0) {
      const gameMins = realSecToGameMin(mins * 60);
      document.getElementById('realTimeOut').textContent = 
        `≈ ${gameMins.toFixed(1)} game-min simulated`;
    } else {
      document.getElementById('realTimeOut').textContent = '≈ — game-min';
    }
  } else {
    label.textContent = '(game-min)';
    if (!isNaN(mins) && mins > 0) {
      const rs = gameMinToRealSec(mins);
      document.getElementById('realTimeOut').textContent =
        `≈ ${rs.toFixed(1)} real-sec (${(rs/60).toFixed(2)} real-min)`;
    } else {
      document.getElementById('realTimeOut').textContent = '≈ — real-sec';
    }
  }
}

['aprm','recirc','temp'].forEach(id => {
  document.getElementById(id).addEventListener('input', updatePreviews);
});
document.getElementById('minutes').addEventListener('input', updateRealTimePreview);

// ══════════════════════════════════════════════
// Snapshot calculation
// ══════════════════════════════════════════════
let SNAPSHOT = {};

function calculateSnapshot() {
  hideError();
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
  const baseVoid = 1.0 - 0.3 * (aprm / 100.0);
  const voidCoeff = calcVoidCoeff(aprm, recirc);
  const xenon01 = xenonPct / 100.0;

  const rodTerm = 0.2 + rods * 0.8 / 100.0;
  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - xenon01;

  const sf = calcSomeFactors(rods, density, fuel, xenon01, voidCoeff);
  const period = reactorPeriod(sf);
  const cat = criticalityCategory(sf);

  SNAPSHOT = { aprm, recirc, temp, rods, fuel, xenonPct, xenon01,
               density, baseVoid, voidCoeff, sf, period, cat,
               rodTerm, densityTerm, fuelTerm, xenonTerm };

  document.getElementById('factorTable').innerHTML = `
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(1)}×0.8/100 = ${rodTerm.toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${densityTerm.toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${fuelTerm.toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${xenonTerm.toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (APRM ${aprm.toFixed(1)}%, recirc ${recirc.toFixed(1)}%)</td></tr>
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
    buildImprovementsHTML(sf, recirc, baseVoid, rodTerm, densityTerm, fuelTerm, xenonTerm, aprm, rods, xenon01);

  document.getElementById('snapshotPanel').classList.add('visible');
  document.getElementById('snapshotPanel').scrollIntoView({ behavior: 'smooth' });
}

// ══════════════════════════════════════════════
// Improvements HTML
// ══════════════════════════════════════════════
function buildImprovementsHTML(sf, recirc, baseVoid, rodTerm, densityTerm,
                                fuelTerm, xenonTerm, aprm, rods, xenon01) {
  let html = `<div class="improvement"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    if (recirc < 100) {
      const sens = 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - baseVoid);
      const gain = sens * (100 - recirc) / 100;
      html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: <b>${(gain*100).toFixed(2)}%</b> reactivity</li>`;
    }
    html += `</ul></div>`;
    return html;
  }

  html += sf < 1
    ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>`
    : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;

  html += `<ul>`;

  if (recirc < 100 && baseVoid < 1.0) {
    const sensPerPct = 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * (1 - baseVoid) / 100;
    const totalGain = sensPerPct * (100 - recirc);
    html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>${(totalGain*100).toFixed(2)}%</b> reactivity (≈ ${(sensPerPct*100).toFixed(3)}% per 1% recirc)</li>`;
  }

  const rodSensPerPct = 2 * 0.8 / 100 * densityTerm * fuelTerm * xenonTerm * calcVoidCoeff(aprm, recirc);
  if (sf < 1.0 && rods < 100) {
    const gain = rodSensPerPct * (100 - rods);
    html += `<li><b>2. Control rods:</b> ${rods.toFixed(0)}% → 100% gives <b>${(gain*100).toFixed(2)}%</b> (≈ ${(rodSensPerPct*100).toFixed(3)}% per 1% rod pull)</li>`;
  }

  if (xenon01 > 0 && sf < 1.0) {
    const gainFull = 2 * rodTerm * densityTerm * fuelTerm * xenon01 * calcVoidCoeff(aprm, recirc);
    html += `<li><b>3. Xenon decay:</b> ${(xenon01*100).toFixed(1)}% → 0% gives <b>${(gainFull*100).toFixed(2)}%</b>`;
    const drops = [10, 25, 50].filter(d => d < xenon01 * 100);
    if (drops.length) {
      html += ` (partial: ` + drops.map(d => {
        const g = 2 * rodTerm * densityTerm * fuelTerm * (d/100) * calcVoidCoeff(aprm, recirc);
        return `−${d}% → ${(g*100).toFixed(2)}%`;
      }).join(', ') + `)`;
    }
    html += `</li>`;
  }

  html += `</ul></div>`;
  return html;
}

// ══════════════════════════════════════════════
// Transient UI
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
    document.getElementById('schedulePanel').style.display =
      e.target.value === 'intervene' ? 'block' : 'none';
    if (e.target.value === 'intervene' && document.querySelectorAll('.schedule-row').length === 0) {
      addScheduleRow();
    }
  });
});

function addScheduleRow() {
  const container = document.getElementById('scheduleRows');
  const row = document.createElement('div');
  row.className = 'schedule-row';
  row.style.cssText = 'display:flex;gap:8px;margin-bottom:8px;align-items:center;';
  row.innerHTML = `
    <input type="number" placeholder="game-min" value="10" min="0.1" max="600" step="0.1"
      style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">@</span>
    <input type="number" placeholder="APRM %" value="80" min="0" max="100" step="0.1"
      style="flex:1;background:var(--panel-2);border:1px solid var(--border);color:var(--text);padding:8px;border-radius:6px;">
    <span style="color:var(--muted);">%</span>
    <button class="secondary" style="padding:8px 12px;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(row);
}

// ══════════════════════════════════════════════
// Simulator
// ══════════════════════════════════════════════
function simulateTransient(iodine0, xenon0, powers, scaling, timeFactor = 1.0) {
  let iodine = iodine0;
  let xenon = xenon0;
  const history = [];

  for (let step = 0; step < powers.length; step++) {
    const power = powers[step];
    iodine += power * scaling;
    const iodineDecay = iodine * scaling;
    iodine -= iodineDecay;
    xenon += iodineDecay;
    xenon -= (2.0 / 3.0) * xenon * scaling * timeFactor;
    xenon -= power * xenon * scaling;
    iodine = Math.max(0, Math.min(1, iodine));
    xenon = Math.max(0, Math.min(1, xenon));
    history.push({ t: step, power, iodine, xenon });
  }
  return history;
}

// ══════════════════════════════════════════════
// Run transient
// ══════════════════════════════════════════════
let activeCharts = [];

function runTransient() {
  if (!SNAPSHOT.sf) {
    showError('Please run the snapshot calculation first.');
    return;
  }

  const iodinePct = getVal('iodine');
  const inputMins = getVal('minutes');
  const unit = document.getElementById('timeUnit').value;
  
  // Convert real-time minutes to game-minutes if necessary
  let gameMins = inputMins;
  if (unit === 'real') {
    gameMins = realSecToGameMin(inputMins * 60);
  }

  const errs = [
    validateRange(iodinePct, 0, 100, 'Iodine'),
    validateRange(gameMins, 0.1, 6000, 'Duration'),
  ].filter(e => e !== null);
  if (errs.length) { showError(errs[0]); return; }

  const behavior = document.querySelector('input[name="behavior"]:checked').value;
  const handsOff = behavior === 'handsoff';

  let powers = [];
  if (handsOff) {
    const nSteps = Math.floor(gameMins * 60);
    for (let i = 0; i < nSteps; i++) powers.push(SNAPSHOT.aprm / 100.0);
  } else {
    const rows = document.querySelectorAll('.schedule-row');
    if (rows.length === 0) {
      showError('Add at least one schedule segment.');
      return;
    }
    rows.forEach(row => {
      const inputs = row.querySelectorAll('input');
      const mins = parseFloat(inputs[0].value);
      const pct = parseFloat(inputs[1].value);
      if (isNaN(mins) || isNaN(pct)) return;
      const nSteps = Math.floor(mins * 60);
      for (let i = 0; i < nSteps; i++) powers.push(pct / 100.0);
    });
  }

  if (powers.length === 0) {
    showError('No simulation steps generated.');
    return;
  }

  const iodine01 = iodinePct / 100.0;
  const history = simulateTransient(iodine01, SNAPSHOT.xenon01, powers, GAME_SCALING);

  // Destroy old charts to prevent memory leaks
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  renderTransientResults(history, SNAPSHOT, gameMins, handsOff, powers.length);
  document.getElementById('transientResults').scrollIntoView({ behavior: 'smooth' });
}

// ══════════════════════════════════════════════
// Render transient results & graphs
// ══════════════════════════════════════════════
function renderTransientResults(history, snap, minutes, handsOff, nSteps) {
  const rodTerm = snap.rodTerm;
  const densityTerm = snap.densityTerm;
  const fuelTerm = snap.fuelTerm;
  const voidCoeff = snap.voidCoeff;

  const sfAt = (i) => 2 * rodTerm * densityTerm * fuelTerm * (1 - history[i].xenon) * voidCoeff;
  const periodAt = (i) => {
    const sf = sfAt(i);
    if (sf <= 0) return NaN;
    if (Math.abs(sf - 1) < 1e-9) return Infinity;
    let p = 1 / Math.log(sf);
    if (!isFinite(p)) return 1000; 
    return p;
  };

  const container = document.getElementById('transientResults');
  let html = '';

  // ── Graphs Container (APRM Removed) ──
  html += `<div class="panel">
    <h2>Simulation Graphs</h2>
    
    <div class="graph-title" style="color: var(--purple);">1. Iodine Concentration (%)</div>
    <div class="graph-container"><canvas id="chartIodine"></canvas></div>

    <div class="graph-title" style="color: var(--green);">2. Xenon Concentration (%)</div>
    <div class="graph-container"><canvas id="chartXenon"></canvas></div>

    <div class="graph-title" style="color: var(--yellow);">3. Reactor Period (s) — Positive = Rising, Negative = Falling</div>
    <div class="graph-container"><canvas id="chartPeriod"></canvas></div>
  </div>`;

  // ── Timetable log ──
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
        <th>Xe term</th><th>Reactivity</th>
      </tr></thead><tbody>`;

  const reportEvery = Math.max(1, Math.floor(history.length / 16));
  for (let i = 0; i < history.length; i++) {
    if (i % reportEvery === 0 || i === history.length - 1) {
      const h = history[i];
      const sf = sfAt(i);
      const mins = h.t / 60;
      html += `<tr>
        <td>${mins.toFixed(1)}m</td>
        <td>${(h.power*100).toFixed(1)}%</td>
        <td>${(h.iodine*100).toFixed(1)}%</td>
        <td>${(h.xenon*100).toFixed(1)}%</td>
        <td>${(1-h.xenon).toFixed(3)}</td>
        <td style="color:${sf >= 1 ? 'var(--red)' : 'var(--yellow)'};font-weight:600;">${(sf*100).toFixed(1)}%</td>
      </tr>`;
    }
  }
  html += `</tbody></table></div>`;

  // ── Summary ──
  const first = history[0];
  const last = history[history.length - 1];
  const finalSf = sfAt(history.length - 1);
  const finalCat = criticalityCategory(finalSf);
  const dir = last.xenon > snap.xenon01 ? 'RISING' : 'FALLING';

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
          <td style="color:${last.xenon>snap.xenon01?'var(--red)':'var(--yellow)'};">${((last.xenon-snap.xenon01)*100>0?'+':'')}${((last.xenon-snap.xenon01)*100).toFixed(1)}% (${dir})</td></tr>
      <tr><td>Iodine</td><td>${(first.iodine*100).toFixed(1)}%</td>
          <td>${(last.iodine*100).toFixed(1)}%</td>
          <td>${((last.iodine-first.iodine)*100>0?'+':'')}${((last.iodine-first.iodine)*100).toFixed(1)}%</td></tr>
      <tr><td>Reactivity</td><td>${(sfAt(0)*100).toFixed(1)}%</td>
          <td>${(finalSf*100).toFixed(1)}%</td>
          <td style="color:${finalSf>sfAt(0)?'var(--red)':'var(--yellow)'};">${((finalSf-sfAt(0))*100>0?'+':'')}${((finalSf-sfAt(0))*100).toFixed(1)}%</td></tr>
    </table>
    <div class="status ${finalCat.cls}">Final: ${finalCat.sym} ${finalCat.label}</div>
  </div>`;

  // ── Period drift ──
  html += renderPeriodDrift(history, sfAt, periodAt, handsOff);

  // ── Duration analysis ──
  html += renderDuration(history, sfAt, snap);

  // ── Post-transient improvements ──
  const endXenonTerm = 1 - last.xenon;
  const endVoid = calcVoidCoeff(last.power * 100, snap.recirc);
  const endBaseVoid = 1 - 0.3 * last.power;
  html += `<div class="panel">
    <h2>Post-Transient Improvement Methods</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;color:var(--muted);margin-bottom:10px;">
      Based on end state: reactivity ${(finalSf*100).toFixed(1)}%, xenon ${(last.xenon*100).toFixed(1)}%
    </div>
    ${buildImprovementsHTML(finalSf, snap.recirc, endBaseVoid, rodTerm, densityTerm,
                             fuelTerm, endXenonTerm, last.power*100, snap.rods, last.xenon)}
  </div>`;

  // ── Reset Button ──
  html += `<div class="panel" style="text-align: center;">
    <button class="secondary" style="border-color: var(--red); color: var(--red);" onclick="resetAll()">🔄 Reset Calculator & Start Over</button>
  </div>`;

  container.innerHTML = html;
  container.classList.add('visible');

  // ── Build Chart.js Data ──
  const labels = [];       
  const iodineData = [];
  const xenonData = [];
  const periodData = [];

  // Sample max 200 points so the browser doesn't freeze
  const stepSize = Math.max(1, Math.floor(history.length / 200)); 
  
  for (let i = 0; i < history.length; i += stepSize) {
    labels.push((history[i].t / 60).toFixed(1));
    iodineData.push(history[i].iodine * 100);
    xenonData.push(history[i].xenon * 100);
    periodData.push(periodAt(i));
  }
  if (history.length > 0 && (history.length - 1) % stepSize !== 0) {
    const i = history.length - 1;
    labels.push((history[i].t / 60).toFixed(1));
    iodineData.push(history[i].iodine * 100);
    xenonData.push(history[i].xenon * 100);
    periodData.push(periodAt(i));
  }

  // ── Chart Configuration Helper with Axis Labels ──
  const getChartOptions = (yLabel) => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: function(context) {
            let label = context.dataset.label || '';
            if (label) { label += ': '; }
            if (context.parsed.y !== null) {
              label += context.parsed.y.toFixed(2);
              if (context.dataset.yAxisID === 'y1') label += ' s';
              else label += ' %';
            }
            return label;
          }
        }
      }
    },
    scales: {
      x: {
        title: { display: true, text: 'Time (game-min)', color: '#8899a8', font: {size: 11} },
        ticks: { color: '#8899a8', maxTicksLimit: 10 },
        grid: { color: 'rgba(47,58,71,0.5)' }
      },
      y: {
        title: { display: true, text: yLabel, color: '#8899a8', font: {size: 11} },
        ticks: { color: '#8899a8' },
        grid: { color: 'rgba(47,58,71,0.5)' }
      }
    }
  });

  // ── 1. Iodine Graph ──
  const ctxIodine = document.getElementById('chartIodine').getContext('2d');
  activeCharts.push(new Chart(ctxIodine, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Iodine',
        data: iodineData,
        borderColor: '#a78bfa',
        backgroundColor: 'rgba(167,139,250,0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0
      }]
    },
    options: getChartOptions('Concentration (%)')
  }));

  // ── 2. Xenon Graph ──
  const ctxXenon = document.getElementById('chartXenon').getContext('2d');
  activeCharts.push(new Chart(ctxXenon, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Xenon',
        data: xenonData,
        borderColor: '#3ecf8e',
        backgroundColor: 'rgba(62,207,142,0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0
      }]
    },
    options: getChartOptions('Concentration (%)')
  }));

  // ── 3. Reactor Period Graph ──
  const ctxPeriod = document.getElementById('chartPeriod').getContext('2d');
  activeCharts.push(new Chart(ctxPeriod, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Reactor Period',
        data: periodData,
        borderColor: '#f0b429',
        backgroundColor: 'rgba(240,180,41,0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0
      }]
    },
    options: getChartOptions('Period (seconds)')
  }));
}

// ══════════════════════════════════════════════
// Period drift renderer
// ══════════════════════════════════════════════
function renderPeriodDrift(history, sfAt, periodAt, handsOff) {
  const n = history.length;
  const idxs = [0, Math.floor(n/2), n-1];
  const labels = ['Start', 'Middle', 'End'];

  const periodLabel = (p) => {
    if (isNaN(p)) return { text: 'undefined (SomeFactors ≤ 0)', cls: 'period-nan' };
    if (!isFinite(p)) return { text: 'INFINITE (critical / stable)', cls: 'period-inf' };
    if (p > 0) return { text: `+${p.toFixed(2)} s (POWER RISING)`, cls: 'period-pos' };
    return { text: `${p.toFixed(2)} s (POWER FALLING)`, cls: 'period-neg' };
  };

  let html = `<div class="panel">
    <h2>Reactor Period Drift Analysis</h2>
    ${handsOff ? '<div style="font-family:\'Consolas\',monospace;font-size:0.8rem;color:var(--purple);margin-bottom:8px;">Mode: HANDS-OFF (no operator input)</div>' : ''}
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;

  labels.forEach((lab, i) => {
    const idx = idxs[i];
    const p = periodAt(idx);
    const pl = periodLabel(p);
    const tMin = history[idx].t / 60;
    html += `<div class="period-line">
      <span class="time">${lab} (${tMin.toFixed(1)}m)</span>
      <span class="period ${pl.cls}">${pl.text}</span>
    </div>`;
  });
  html += `</div>`;

  const signs = [];
  for (let i = 0; i < n; i++) {
    const p = periodAt(i);
    if (isNaN(p)) signs.push('nan');
    else if (!isFinite(p)) signs.push('inf');
    else if (p > 0) signs.push('+');
    else signs.push('-');
  }
  const changes = [];
  for (let i = 1; i < n; i++) if (signs[i] !== signs[i-1]) changes.push({ i, from: signs[i-1], to: signs[i] });

  html += `<div class="improvement">`;
  if (changes.length === 0) {
    html += `<h4>Period sign: STABLE (${signs[0]} the whole time)</h4>`;
    if (signs[0] === '+') html += `<div>→ Power was RISING for the entire simulation.</div>`;
    else if (signs[0] === '-') html += `<div>→ Power was FALLING for the entire simulation.</div>`;
    else if (signs[0] === 'inf') html += `<div>→ Reactor was CRITICAL (stable) the entire time.</div>`;
    else html += `<div>→ Period undefined the entire time.</div>`;
  } else {
    html += `<h4>Period sign changes: ${changes.length} detected</h4><ul>`;
    changes.slice(0, 5).forEach(c => {
      html += `<li>t = ${(history[c.i].t/60).toFixed(1)} game-min: <b>${c.from} → ${c.to}</b></li>`;
    });
    if (changes.length > 5) html += `<li>... and ${changes.length-5} more</li>`;
    html += `</ul>`;
  }
  html += `</div>`;

  const pStart = periodAt(0);
  const pEnd = periodAt(n-1);
  html += `<div class="improvement"><h4>Drift direction (start → end)</h4><ul>`;
  if (!isFinite(pStart) || !isFinite(pEnd)) {
    html += `<li>Involves infinite period — reactor crosses criticality.</li>`;
  } else if (isNaN(pStart) || isNaN(pEnd)) {
    html += `<li>Period undefined at one end — check SomeFactors.</li>`;
  } else if (pStart > 0 && pEnd > 0) {
    if (pEnd > pStart) {
      html += `<li>Period LENGTHENING (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
      html += `<li style="color:var(--green);">→ Drifting TOWARD critical (slowing).</li>`;
    } else {
      html += `<li>Period SHORTENING (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
      html += `<li style="color:var(--red);">→ Drifting AWAY from critical (faster).</li>`;
    }
  } else if (pStart < 0 && pEnd < 0) {
    if (Math.abs(pEnd) > Math.abs(pStart)) {
      html += `<li>Negative period LENGTHENING (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
      html += `<li style="color:var(--red);">→ Power falling FASTER (away from critical).</li>`;
    } else {
      html += `<li>Negative period SHORTENING (${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s)</li>`;
      html += `<li style="color:var(--green);">→ Power falling SLOWER (recovering).</li>`;
    }
  }
  html += `</ul></div>`;

  if (handsOff) {
    html += `<div class="verdict`;
    if (signs[0] === '-' || (signs[0] === '+' && pEnd < pStart)) html += ' warn';
    if (signs[0] === 'inf' || (pStart !== pEnd && signs[0] !== signs[n-1])) html += ' ok';
    html += `"><b>HANDS-OFF PERIOD VERDICT:</b><br>`;
    if (signs[0] === '+' && signs[n-1] === '+') {
      html += `If you do nothing: power KEEPS RISING. Period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.<br>`;
      if (pEnd < pStart) html += `⚠ Period is SHORTENING — power rises faster over time.`;
      else html += `Period is lengthening — rise slows (approaching stable).`;
    } else if (signs[0] === '-' && signs[n-1] === '-') {
      html += `If you do nothing: power KEEPS FALLING. Period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.<br>`;
      if (Math.abs(pEnd) < Math.abs(pStart)) html += `Period is lengthening (less negative) — fall slows.`;
      else html += `⚠ Period is shortening (more negative) — fall accelerates.`;
    } else if (signs[0] === 'inf' || signs[n-1] === 'inf') {
      html += `Period reaches INFINITE (critical) during the window. Reactor self-stabilizes at criticality.`;
    } else if (signs[0] !== signs[n-1]) {
      html += `Period FLIPS SIGN during the window. Reactor crosses criticality — power direction reverses.`;
    } else {
      html += `Period stays undefined — check SomeFactors values.`;
    }
    html += `</div>`;
  }

  html += `</div>`;
  return html;
}

// ══════════════════════════════════════════════
// Duration renderer
// ══════════════════════════════════════════════
function renderDuration(history, sfAt, snap) {
  const n = history.length;
  const cats = [];
  for (let i = 0; i < n; i++) cats.push(criticalityCategory(sfAt(i)).label);

  const startCat = cats[0];
  let changeIdx = null;
  for (let i = 1; i < n; i++) if (cats[i] !== startCat) { changeIdx = i; break; }

  const endCat = cats[n-1];
  let finalStartIdx = n-1;
  for (let i = n-1; i >= 0; i--) if (cats[i] !== endCat) { finalStartIdx = i+1; break; }

  const totalMin = history[n-1].t / 60;

  const xe0 = history[0].xenon;
  const xeF = history[n-1].xenon;
  let eqTimeMin = 0;
  if (Math.abs(xeF - xe0) > 1e-6) {
    const target = xe0 + 0.95 * (xeF - xe0);
    let eqIdx = n-1;
    for (let i = 0; i < n; i++) {
      const xe = history[i].xenon;
      if ((xeF > xe0 && xe >= target) || (xeF < xe0 && xe <= target)) { eqIdx = i; break; }
    }
    eqTimeMin = history[eqIdx].t / 60;
  }

  let html = `<div class="panel">
    <h2>Duration Analysis</h2>
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;

  html += `<div class="period-line"><span class="time">Current state</span><span class="period">${startCat}</span></div>`;
  if (changeIdx === null) {
    html += `<div class="period-line"><span class="time">Duration</span><span class="period">ENTIRE simulation (${totalMin.toFixed(1)} game-min)</span></div>`;
  } else {
    const durMin = history[changeIdx].t / 60;
    html += `<div class="period-line"><span class="time">Changes to ${cats[changeIdx]} at</span><span class="period">t = ${durMin.toFixed(1)} game-min (${gameMinToRealSec(durMin).toFixed(1)} real-sec)</span></div>`;
  }
  const finalDur = totalMin - history[finalStartIdx].t / 60;
  html += `<div class="period-line"><span class="time">Final state (${endCat}) holds</span><span class="period">${finalDur.toFixed(1)} game-min (${gameMinToRealSec(finalDur).toFixed(1)} real-sec)</span></div>`;
  html += `<div class="period-line"><span class="time">Xenon equilibrium (95%) reached at</span><span class="period">t = ${eqTimeMin.toFixed(1)} game-min</span></div>`;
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
// Init
// ══════════════════════════════════════════════
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
