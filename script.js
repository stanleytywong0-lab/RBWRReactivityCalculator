const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;
const GAME_SCALING = 0.00025;

// ══════════════════════════════════════════════
// Per-Mode Calibration Multipliers (CRITICAL)
// ══════════════════════════════════════════════
const MODE_CONSTANTS = {
  'Stable': 1.43,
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
function getVal(id) {
  const el = document.getElementById(id);
  return el ? parseFloat(el.value) : NaN;
}

// Safe DOM helpers to prevent null errors
function setHTML(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}
function setStyle(id, prop, val) {
  const el = document.getElementById(id);
  if (el) el.style[prop] = val;
}
function showError(msg) {
  const el = document.getElementById('errorMsg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
}
function hideError() {
  const el = document.getElementById('errorMsg');
  if (el) el.classList.remove('visible');
}

function validateRange(value, min, max, name) {
  if (isNaN(value)) return `${name} is empty. Please enter a number.`;
  if (value < min || value > max) return `${name} must be between ${min} and ${max}.`;
  return null;
}

// ══════════════════════════════════════════════
// Reactor Type Change: Hide Steam Pressure in Classic
// ══════════════════════════════════════════════
function onReactorTypeChange() {
  const typeEl = document.getElementById('reactorType');
  if (!typeEl) return;
  const type = typeEl.value;
  const natEl = document.getElementById('natCircOut');
  const recircWarn = document.getElementById('rmkRecircWarning');

  if (natEl) {
    if (type === 'Stable') natEl.textContent = "Natural Circulation: Minimal";
    else if (type === 'Classic') natEl.textContent = "Natural Circulation: Moderate";
    else if (type === 'Self-Circulating') natEl.textContent = "Natural Circulation: High";
    else if (type === 'RBMK') natEl.textContent = "Natural Circulation: Variable";
  }

  if (recircWarn) recircWarn.style.display = (type === 'RBMK') ? 'block' : 'none';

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
  const typeEl = document.getElementById('reactorType');
  if (!typeEl) return;
  const type = typeEl.value;
  const aprm = getVal('aprm');
  const recirc = getVal('recirc');
  const temp = getVal('temp');
  const pressure = getVal('pressure');
  const vp = VOID_PARAMS[type] || VOID_PARAMS.Classic;

  if (!isNaN(aprm)) {
    const baseVoid = type === 'RBMK' ? 1.0 + 0.3 * (aprm/100) : 1.0 - vp.voidSlope * (aprm/100);
    setText('baseVoidOut', `Base Void Coeff: ${baseVoid.toFixed(4)}`);

    if (!isNaN(recirc)) {
      const vc = calcVoidCoeff(aprm, recirc, type);
      setText('voidOut', `Void Coeff: ${vc.toFixed(4)}`);
    }
  } else {
    setText('baseVoidOut', 'Base Void Coeff: —');
  }

  if (!isNaN(temp)) {
    const d = calcWaterDensity(temp);
    setText('densityOut', `Water Density: ${d.toFixed(1)} kg/m³`);
  } else {
    setText('densityOut', 'Water Density: —');
  }

  const pOut = document.getElementById('pressureOut');
  if (pOut) {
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
  const unitEl = document.getElementById('timeUnit');
  if (!unitEl) return;
  const unit = unitEl.value;
  const label = document.getElementById('durLabel');
  const mins = getVal('minutes');

  if (unit === 'real') {
    if (label) label.textContent = '(real-min)';
    if (!isNaN(mins) && mins > 0) {
      const gameMins = realSecToGameMin(mins * 60);
      setText('realTimeOut', `≈ ${gameMins.toFixed(1)} game-min simulated`);
    } else {
      setText('realTimeOut', '≈ — game-min');
    }
  } else {
    if (label) label.textContent = '(game-min)';
    if (!isNaN(mins) && mins > 0) {
      const rs = gameMinToRealSec(mins);
      setText('realTimeOut', `≈ ${rs.toFixed(1)} real-sec (${(rs/60).toFixed(2)} real-min)`);
    } else {
      setText('realTimeOut', '≈ — real-sec');
    }
  }
}
const minutesEl = document.getElementById('minutes');
if (minutesEl) minutesEl.addEventListener('input', updateRealTimePreview);

// ══════════════════════════════════════════════
// Reset & Save System
// ══════════════════════════════════════════════
function clearInputs() {
  ['aprm', 'recirc', 'temp', 'rods', 'fuel', 'xenon'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  setText('baseVoidOut', 'Base Void Coeff: —');
  setText('voidOut', 'Void Coeff: —');
  setText('densityOut', 'Water Density: —');
  hideError();
}

function resetAll() {
  clearInputs();
  const sp = document.getElementById('snapshotPanel');
  if (sp) sp.classList.remove('visible');
  const tp = document.getElementById('transientPanel');
  if (tp) tp.classList.remove('visible');
  const tr = document.getElementById('transientResults');
  if (tr) {
    tr.classList.remove('visible');
    tr.innerHTML = '';
  }
  const sb = document.getElementById('saveBanner');
  if (sb) sb.style.display = 'none';

  if (window.liveInterval) clearInterval(window.liveInterval);
  activeCharts.forEach(c => c.destroy());
  activeCharts = [];

  const rt = document.getElementById('reactorType');
  if (rt) rt.value = 'Classic';
  onReactorTypeChange();

  const defaults = { aprm: '57.69', recirc: '37', temp: '287', pressure: '7100', rods: '72.03', fuel: '69.13', xenon: '14.6' };
  Object.keys(defaults).forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = defaults[id];
  });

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
  setStyle('saveBanner', 'display', 'block');
  setText('saveDateText', `Saved on: ${saveData.timestamp}`);
  alert('Calculation saved to your browser!');
}

function loadSave() {
  const saved = localStorage.getItem('rbwr_save');
  if (!saved) return;
  const data = JSON.parse(saved);
  if (data.inputs.type) {
    const rt = document.getElementById('reactorType');
    if (rt) rt.value = data.inputs.type;
  }
  const fields = ['aprm', 'recirc', 'temp', 'pressure', 'rods', 'fuel', 'xenon'];
  fields.forEach(f => {
    if (data.inputs[f] !== undefined) {
      const el = document.getElementById(f);
      if (el) el.value = data.inputs[f];
    }
  });
  onReactorTypeChange();
  updatePreviews();
  calculateSnapshot();
  setStyle('saveBanner', 'display', 'none');
}

function deleteSave() {
  localStorage.removeItem('rbwr_save');
  setStyle('saveBanner', 'display', 'none');
}

function checkSaveOnLoad() {
  const saved = localStorage.getItem('rbwr_save');
  if (saved) {
    const data = JSON.parse(saved);
    setStyle('saveBanner', 'display', 'block');
    setText('saveDateText', `Saved on: ${data.timestamp}`);
  }
}

// ══════════════════════════════════════════════
// Snapshot Logic (1D)
// ══════════════════════════════════════════════
let SNAPSHOT = {};

function calculateSnapshot() {
  hideError();
  const typeEl = document.getElementById('reactorType');
  if (!typeEl) return;
  const type = typeEl.value;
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

  if (warnEl) {
    warnEl.style.display = 'block';
    if (type === 'Stable') {
      warnEl.textContent = "✅ Highly resistant to xenon/pressure fluctuations.";
      warnEl.style.background = 'rgba(62,207,142,0.15)';
      warnEl.style.color = 'var(--green)';
      warnEl.style.border = '1px solid var(--green)';
      if (rmkRodWarn) rmkRodWarn.style.display = 'none';
      if (rmkChecklist) rmkChecklist.style.display = 'none';
    } else if (type === 'Classic') {
      warnEl.textContent = "⚖️ Balanced. Standard real-world BWR response.";
      warnEl.style.background = 'rgba(77,166,255,0.15)';
      warnEl.style.color = 'var(--accent)';
      warnEl.style.border = '1px solid var(--accent)';
      if (rmkRodWarn) rmkRodWarn.style.display = 'none';
      if (rmkChecklist) rmkChecklist.style.display = 'none';
    } else if (type === 'Self-Circulating') {
      warnEl.textContent = "⚠️ Prone to thermal-hydraulic oscillations if recirculation is mismatched with power. Keep rod adjustments symmetrical.";
      warnEl.style.background = 'rgba(240,180,41,0.15)';
      warnEl.style.color = 'var(--yellow)';
      warnEl.style.border = '1px solid var(--yellow)';
      if (rmkRodWarn) rmkRodWarn.style.display = 'none';
      if (rmkChecklist) rmkChecklist.style.display = 'none';
    } else if (type === 'RBMK') {
      warnEl.textContent = "🚨 DANGER: Positive void coefficient. Beware the Rod Inverse Effect (60-80% rods) and Inverse Recirculation (Increasing recirc drives power DOWN).";
      warnEl.style.background = 'rgba(231,76,60,0.15)';
      warnEl.style.color = 'var(--red)';
      warnEl.style.border = '1px solid var(--red)';
      if (rmkChecklist) rmkChecklist.style.display = 'block';
      if (rmkRodWarn) rmkRodWarn.style.display = (rods >= 60 && rods <= 80) ? 'block' : 'none';
    }
  }

  setHTML('factorTable', `
    <tr><td>Rod term</td><td>0.2 + ${rods.toFixed(2)}×0.8/100 = ${(0.2 + rods*0.8/100).toFixed(4)}</td></tr>
    <tr><td>Density term</td><td>${density.toFixed(1)} / 1000 = ${(density/1000).toFixed(4)}</td></tr>
    <tr><td>Fuel term</td><td>${fuel.toFixed(2)} / 100 = ${(fuel/100).toFixed(4)}</td></tr>
    <tr><td>Xenon term</td><td>1 − ${xenon01.toFixed(4)} = ${(1 - xenon01).toFixed(4)}</td></tr>
    <tr><td>Void coeff</td><td>${voidCoeff.toFixed(4)} (${type})</td></tr>
    <tr><td>Calibration</td><td>× ${MODE_CONSTANTS[type]}</td></tr>
  `);

  const sfValEl = document.getElementById('sfValue');
  if (sfValEl) {
    sfValEl.textContent = (sf * 100).toFixed(1) + '%';
    sfValEl.style.color = cat.cls === 'critical' ? 'var(--green)'
      : cat.cls === 'super' ? 'var(--red)' : 'var(--yellow)';
  }

  const badge = document.getElementById('statusBadge');
  if (badge) {
    badge.className = 'status ' + cat.cls;
    badge.textContent = `${cat.sym}  ${cat.label}`;
  }

  const pEl = document.getElementById('periodInfo');
  if (pEl) {
    if (isFinite(period) && !isNaN(period)) {
      const dir = period > 0 ? 'doubling' : 'halving';
      pEl.innerHTML = `Reactor Period: <b>${period > 0 ? '+' : ''}${period.toFixed(2)} s</b> per e-fold
        (power ${dir} every ${(Math.abs(period) * Math.log(2)).toFixed(2)} s)`;
    } else if (period === Infinity) {
      pEl.innerHTML = `Reactor Period: <b>infinite</b> (stable)`;
    } else {
      pEl.textContent = '';
    }
  }

  const rEl = document.getElementById('rateInfo');
  if (rEl) {
    if (isFinite(rate)) {
      const color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
      rEl.innerHTML = `APRM Rate of Change: <span style="color:${color}"><b>${rate > 0 ? '+' : ''}${rate.toFixed(3)}% / sec</b></span>`;
    } else {
      rEl.textContent = '';
    }
  }

  const rlEl = document.getElementById('realLifeInfo');
  if (rlEl) {
    const rl = realLifeEstimate(sf);
    if (rl) {
      if (rl.dir === 'stable') {
        rlEl.textContent = 'Real-life (physics): power is stable.';
      } else {
        rlEl.textContent = `Real-life (physics): power ${rl.dir} every ${rl.halfLife.toFixed(2)} s (e-fold period ${rl.period > 0 ? '+' : ''}${rl.period.toFixed(2)} s).`;
      }
    }
  }

  // RESTORED: Hands-Off Projection (30 game-min)
  const handsOffEl = document.getElementById('snapshotHandsOff');
  if (handsOffEl) {
    const handsOffHist = projectHandsOff(SNAPSHOT, 30);
    handsOffEl.innerHTML = buildHandsOffSummaryHTML(handsOffHist, SNAPSHOT, 30);
  }

  // RESTORED: Quantitative Improvement Methods
  const improvementsEl = document.getElementById('snapshotImprovements');
  if (improvementsEl) {
    improvementsEl.innerHTML = buildImprovementsHTML(SNAPSHOT);
  }

  const sp = document.getElementById('snapshotPanel');
  if (sp) {
    sp.classList.add('visible');
    sp.scrollIntoView({ behavior: 'smooth' });
  }
}

// ══════════════════════════════════════════════
// Hands-Off Projection & Summary
// ══════════════════════════════════════════════
function projectHandsOff(snap, gameMinutes) {
  const nSteps = Math.max(1, Math.floor(gameMinutes * 60));
  const powers = [];
  for (let i = 0; i < nSteps; i++) powers.push(snap.aprm / 100.0);
  // Fixed: start iodine at 0 (not snap.xenon01)
  return simulate1D(0, snap.xenon01, powers, snap.type, snap.recirc, snap.rods, snap.density, snap.fuel, snap.pressure);
}

function buildHandsOffSummaryHTML(history, snap, minutes) {
  if (!history || history.length < 2) return '<div class="improvement">No history.</div>';
  const n = history.length;
  const idxs = [0, Math.floor(n/2), n-1];
  const labels = ['Start', 'Middle', 'End'];

  const periodAt = (i) => reactorPeriod(history[i].sf);

  const periodLabel = (p) => {
    if (isNaN(p)) return { text: 'undefined', cls: 'period-nan' };
    if (!isFinite(p)) return { text: 'INFINITE (critical)', cls: 'period-inf' };
    if (p > 0) return { text: `+${p.toFixed(2)} s (POWER RISING)`, cls: 'period-pos' };
    return { text: `${p.toFixed(2)} s (POWER FALLING)`, cls: 'period-neg' };
  };

  let html = `<div class="improvement"><h4>Hands-Off: Do Nothing for ${minutes} game-min (APRM held at ${snap.aprm.toFixed(1)}%)</h4>`;
  labels.forEach((lab, i) => {
    const idx = idxs[i];
    const p = periodAt(idx);
    const pl = periodLabel(p);
    const tMin = history[idx].t / 60;
    const sfPct = (history[idx].sf * 100).toFixed(2);
    html += `<div class="period-line"><span class="time">${lab} (${tMin.toFixed(1)}m) · SF ${sfPct}%</span><span class="period ${pl.cls}">${pl.text}</span></div>`;
  });

  const signs = [];
  for (let i = 0; i < n; i++) {
    const p = periodAt(i);
    if (isNaN(p)) signs.push('nan');
    else if (!isFinite(p)) signs.push('inf');
    else if (p > 0) signs.push('+');
    else signs.push('-');
  }

  html += `<div style="margin-top:8px;">`;
  if (!signs.includes('nan')) {
    if (!signs.includes('+') && !signs.includes('-') && signs.includes('inf')) {
      html += `Period sign: STABLE (inf the whole time) → Reactor is CRITICAL (stable).`;
    } else if (!signs.includes('-') && !signs.includes('inf')) {
      html += `Period sign: STABLE (+ the whole time) → Power was RISING for the entire window.`;
    } else if (!signs.includes('+') && !signs.includes('inf')) {
      html += `Period sign: STABLE (- the whole time) → Power was FALLING for the entire window.`;
    } else {
      html += `Period sign changes detected (${signs.filter((s,i)=>i>0 && s!==signs[i-1]).length}).`;
    }
  }
  html += `</div>`;

  const pStart = periodAt(0);
  const pEnd = periodAt(n-1);
  const sfStart = history[0].sf;
  const sfEnd = history[n-1].sf;

  html += `<ul style="margin-top:8px;">`;
  if (!isFinite(pStart) || !isFinite(pEnd)) {
    html += `<li>Involves infinite period — reactor crosses criticality.</li>`;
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
      html += `<li style="color:var(--green);">→ Power falling SLOWER (recovering toward critical).</li>`;
    }
  } else if (signs[0] !== signs[n-1]) {
    html += `<li>Period FLIPS SIGN during window — reactor crosses criticality.</li>`;
  }
  html += `</ul>`;

  // Verdict
  const verdictClass = (sfEnd < sfStart && sfEnd < 1) ? 'warn' : (Math.abs(sfEnd - 1) < 0.02 ? 'ok' : 'warn');
  html += `<div class="verdict ${verdictClass}" style="margin-top:8px;"><b>HANDS-OFF VERDICT:</b><br>`;
  if (signs[0] === '+' && signs[n-1] === '+') {
    html += `If you do nothing: power KEEPS RISING. Period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.<br>`;
    if (pEnd < pStart) html += `⚠ Period is SHORTENING — power rises faster over time.`;
    else html += `Period is lengthening — rise slows (approaching stable).`;
  } else if (signs[0] === '-' && signs[n-1] === '-') {
    html += `If you do nothing: power KEEPS FALLING. Period: ${pStart.toFixed(2)}s → ${pEnd.toFixed(2)}s.<br>`;
    if (Math.abs(pEnd) < Math.abs(pStart)) html += `Period is shortening (less negative) — fall slows (recovering toward critical).`;
    else html += `⚠ Period is lengthening (more negative) — fall accelerates (drifting away from critical).`;
  } else if (signs[0] === 'inf' || signs[n-1] === 'inf') {
    html += `Period reaches INFINITE (critical) during the window. Reactor self-stabilizes at criticality.`;
  } else if (signs[0] !== signs[n-1]) {
    html += `Period FLIPS SIGN during the window. Reactor crosses criticality — power direction reverses.`;
  } else {
    html += `Period stays undefined — check SomeFactors values.`;
  }
  html += `</div></div>`;
  return html;
}

// ══════════════════════════════════════════════
// Quantitative Improvement Methods
// ══════════════════════════════════════════════
function buildImprovementsHTML(snap) {
  const { type, aprm, recirc, temp, pressure, rods, fuel, xenonPct, xenon01, density, voidCoeff, sf } = snap;
  let html = `<div class="improvement"><h4>Current reactivity: ${(sf*100).toFixed(1)}% of critical</h4>`;
  html += `<div>Gap to critical: <b>${((1 - sf) * 100).toFixed(1)}%</b></div>`;

  const evalSF = (rds, den, fl, xe01, vc, typ, prs) =>
    calcSomeFactors(rds, den, fl, xe01, vc, typ, prs);

  if (Math.abs(sf - 1.0) < 0.02) {
    html += `<div style="color:var(--green);margin-top:6px;">✅ Already critical. Small trims available:</div><ul>`;
    if (recirc < 100 && type !== 'RBMK') {
      const vc100 = calcVoidCoeff(aprm, 100, type);
      const sf100 = evalSF(rods, density, fuel, xenon01, vc100, type, pressure);
      const gain = (sf100 - sf) * 100;
      html += `<li>Recirc ${recirc.toFixed(0)}% → 100%: <b>${gain >= 0 ? '+' : ''}${gain.toFixed(2)}%</b> reactivity</li>`;
    }
    html += `</ul></div>`;
    return html;
  }

  html += sf < 1
    ? `<div style="margin-top:6px;">Reactor is SUBCRITICAL. To raise reactivity:</div>`
    : `<div style="margin-top:6px;">Reactor is SUPERCRITICAL. To lower reactivity:</div>`;

  html += `<ul>`;

  // 1. Recirculation
  if (type === 'RBMK') {
    html += `<li><b>1. Recirculation (RBMK):</b> Inverse effect is on maintenance (not active in 1D).</li>`;
  } else if (recirc < 100) {
    const vc100 = calcVoidCoeff(aprm, 100, type);
    const sf100 = evalSF(rods, density, fuel, xenon01, vc100, type, pressure);
    const totalGain = (sf100 - sf) * 100;
    const perPct = recirc < 100 ? totalGain / (100 - recirc) : 0;
    html += `<li><b>1. Recirculation:</b> ${recirc.toFixed(0)}% → 100% gives <b>${totalGain >= 0 ? '+' : ''}${totalGain.toFixed(2)}%</b> reactivity (≈ ${perPct >= 0 ? '+' : ''}${perPct.toFixed(3)}% per 1% recirc)`;
    const targets = [Math.min(100, recirc + 10), Math.min(100, recirc + 20), 100].filter((v, i, a) => v > recirc && a.indexOf(v) === i);
    if (targets.length) {
      html += `<br><span style="color:var(--muted);">`;
      targets.forEach(t => {
        const vcT = calcVoidCoeff(aprm, t, type);
        const sfT = evalSF(rods, density, fuel, xenon01, vcT, type, pressure);
        const g = (sfT - sf) * 100;
        html += `• ${recirc.toFixed(0)}% → ${t.toFixed(0)}%: ${g >= 0 ? '+' : ''}${g.toFixed(2)}% &nbsp;`;
      });
      html += `</span>`;
    }
    html += `</li>`;
  } else if (sf > 1 && recirc > 0 && type !== 'RBMK') {
    const vc0 = calcVoidCoeff(aprm, 0, type);
    const sf0 = evalSF(rods, density, fuel, xenon01, vc0, type, pressure);
    const gain = (sf0 - sf) * 100;
    html += `<li><b>1. Recirculation:</b> Reducing to 0% lowers reactivity by <b>${gain.toFixed(2)}%</b></li>`;
  }

  // 2. Control Rods
  if (rods < 100) {
    const sf100r = evalSF(100, density, fuel, xenon01, voidCoeff, type, pressure);
    const totalGain = (sf100r - sf) * 100;
    const perPct = (100 - rods) > 0 ? totalGain / (100 - rods) : 0;
    html += `<li><b>2. Control rods:</b> ${rods.toFixed(2)}% → 100% gives <b>${totalGain >= 0 ? '+' : ''}${totalGain.toFixed(2)}%</b> (≈ ${perPct >= 0 ? '+' : ''}${perPct.toFixed(3)}% per 1% rod pull)</li>`;
  } else if (sf > 1 && rods > 0) {
    const sf0r = evalSF(0, density, fuel, xenon01, voidCoeff, type, pressure);
    const gain = (sf0r - sf) * 100;
    html += `<li><b>2. Control rods:</b> Inserting all rods lowers reactivity by <b>${gain.toFixed(2)}%</b></li>`;
  }

  // 3. Xenon decay
  if (xenonPct > 0) {
    const sf0xe = evalSF(rods, density, fuel, 0, voidCoeff, type, pressure);
    const fullGain = (sf0xe - sf) * 100;
    html += `<li><b>3. Xenon decay:</b> ${xenonPct.toFixed(1)}% → 0% gives <b>${fullGain >= 0 ? '+' : ''}${fullGain.toFixed(2)}%</b>`;
    const drops = [10, 25, 50].filter(d => d < xenonPct);
    if (drops.length) {
      html += `<br><span style="color:var(--muted);">Partial: ` + drops.map(d => {
        const newXe01 = Math.max(0, xenon01 - d/100);
        const sfD = evalSF(rods, density, fuel, newXe01, voidCoeff, type, pressure);
        const g = (sfD - sf) * 100;
        return `−${d}% → ${g >= 0 ? '+' : ''}${g.toFixed(2)}%`;
      }).join(', ') + `</span>`;
    }
    html += `</li>`;
  }

  // 4. Steam Pressure (if applicable)
  if (type !== 'Classic' && type !== 'RBMK' && Math.abs(pressure - 7100) > 1) {
    const sf7100 = evalSF(rods, density, fuel, xenon01, voidCoeff, type, 7100);
    const gainP = (sf7100 - sf) * 100;
    html += `<li><b>4. Steam pressure:</b> Adjusting to 7100 kPa baseline gives <b>${gainP >= 0 ? '+' : ''}${gainP.toFixed(2)}%</b></li>`;
  }

  // 5. Core Cooling (-10°C)
  if (temp > 30) {
    const newTemp = temp - 10;
    const newDensity = calcWaterDensity(newTemp);
    const sfCool = evalSF(rods, newDensity, fuel, xenon01, voidCoeff, type, pressure);
    const gainCool = (sfCool - sf) * 100;
    html += `<li><b>5. Cool core by 10°C:</b> ${temp.toFixed(0)}°C → ${newTemp.toFixed(0)}°C gives <b>${gainCool >= 0 ? '+' : ''}${gainCool.toFixed(2)}%</b></li>`;
  }

  html += `</ul>`;
  html += `<div style="color:var(--muted);margin-top:6px;">Tip: Combine levers — small changes from several levers can close the gap.</div>`;
  html += `</div>`;
  return html;
}

// ══════════════════════════════════════════════
// Transient Logic (1D Iodine/Xenon loop)
// ══════════════════════════════════════════════
function showTransientPanel() {
  const tp = document.getElementById('transientPanel');
  if (tp) {
    tp.classList.add('visible');
    tp.scrollIntoView({ behavior: 'smooth' });
  }
}
function hideTransientPanel() {
  const tp = document.getElementById('transientPanel');
  if (tp) tp.classList.remove('visible');
}

document.querySelectorAll('input[name="behavior"]').forEach(r => {
  r.addEventListener('change', (e) => {
    const sp = document.getElementById('schedulePanel');
    if (sp) sp.style.display = e.target.value === 'intervene' ? 'block' : 'none';
    if (e.target.value === 'intervene' && document.querySelectorAll('.schedule-row').length === 0) {
      addScheduleRow();
    }
  });
});

function addScheduleRow() {
  const container = document.getElementById('scheduleRows');
  if (!container) return;
  const unitEl = document.getElementById('timeUnit');
  const unit = unitEl ? unitEl.value : 'game';
  const placeholderText = unit === 'real' ? 'real-min' : 'game-min';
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
  const unitEl = document.getElementById('timeUnit');
  const unit = unitEl ? unitEl.value : 'game';
  let gameMins = unit === 'real' ? realSecToGameMin(inputMins * 60) : inputMins;

  const errs = [validateRange(iodinePct, 0, 100, 'Iodine'), validateRange(gameMins, 0.1, 6000, 'Duration')].filter(e => e !== null);
  if (errs.length) { showError(errs[0]); return; }

  const behaviorEl = document.querySelector('input[name="behavior"]:checked');
  const behavior = behaviorEl ? behaviorEl.value : 'handsoff';
  const handsOff = behavior === 'handsoff';
  const simModeEl = document.querySelector('input[name="simMode"]:checked');
  const simMode = simModeEl ? simModeEl.value : 'static';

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
    const tr = document.getElementById('transientResults');
    if (tr) tr.scrollIntoView({ behavior: 'smooth' });
  } else {
    const speedEl = document.querySelector('input[name="simSpeed"]:checked');
    const speed = speedEl ? parseFloat(speedEl.value) : 1;
    renderDynamicUI(gameMins, handsOff);
    startDynamicSimulation(iodine01, SNAPSHOT.xenon01, powers, gameMins, speed, handsOff);
  }
}

function startDynamicSimulation(iodine0, xenon0, powers, totalGameMins, speed, handsOff) {
  let step = 0;
  let iodine = iodine0;
  let xenon = xenon0;

  const labels = [], iodineData = [], xenonData = [], periodData = [];
  const ci = document.getElementById('liveChartIodine');
  const cx = document.getElementById('liveChartXenon');
  const cp = document.getElementById('liveChartPeriod');
  if (!ci || !cx || !cp) return;

  const ctxIodine = ci.getContext('2d');
  const ctxXenon = cx.getContext('2d');
  const ctxPeriod = cp.getContext('2d');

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
      setText('liveClock', "COMPLETE");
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
    const rate = (isFinite(per) && per !== 0) ? curPowerPct / per : 0;

    setText('liveClock', `${(step/60).toFixed(1)} / ${totalGameMins.toFixed(1)} game-min`);
    setText('liveAPRM', curPowerPct.toFixed(1) + '%');
    setText('livePeriod', isFinite(per) ? per.toFixed(1) + 's' : '∞');

    const rateEl = document.getElementById('liveRate');
    if (rateEl) {
      if (isFinite(rate)) {
        rateEl.textContent = (rate > 0 ? '+' : '') + rate.toFixed(3) + '%/s';
        rateEl.style.color = rate > 0 ? 'var(--red)' : (rate < 0 ? 'var(--yellow)' : 'var(--muted)');
      } else {
        rateEl.textContent = '0.000%/s';
        rateEl.style.color = 'var(--muted)';
      }
    }

    chartI.update(); chartX.update(); chartP.update();
  }, tickRateMs);
}

// ══════════════════════════════════════════════
// Result Rendering (with Period Drift & Duration)
// ══════════════════════════════════════════════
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
    ${handsOff ? '<div style="font-family:\'Consolas\',monospace;font-size:0.8rem;color:var(--purple);margin-bottom:8px;">Mode: HANDS-OFF (no operator input)</div>' : ''}
    <div style="font-family:'Consolas',monospace;font-size:0.85rem;">`;

  labels.forEach((lab, i) => {
    const idx = idxs[i];
    const p = periodAt(idx);
    const pl = periodLabel(p);
    const tMin = history[idx].t / 60;
    html += `<div class="period-line"><span class="time">${lab} (${tMin.toFixed(1)}m)</span><span class="period ${pl.cls}">${pl.text}</span></div>`;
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
      if (Math.abs(pEnd) < Math.abs(pStart)) html += `Period is shortening (less negative) — fall slows (recovering).`;
      else html += `⚠ Period is lengthening (more negative) — fall accelerates.`;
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

  let html = `<div class="panel"><h2>Duration Analysis</h2>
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

function renderDynamicUI(totalMins, handsOff) {
  const container = document.getElementById('transientResults');
  if (!container) return;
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
  container.scrollIntoView({ behavior: 'smooth' });
}

function renderStaticResults(history, snap, minutes, handsOff) {
  const sfAt = (i) => history[i].sf;
  const periodAt = (i) => reactorPeriod(history[i].sf);

  const container = document.getElementById('transientResults');
  if (!container) return;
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

  html += renderPeriodDrift(history, sfAt, periodAt, handsOff);
  html += renderDuration(history, sfAt, snap);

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

  const ci = document.getElementById('chartIodine');
  const cx = document.getElementById('chartXenon');
  const cp = document.getElementById('chartPeriod');
  if (ci) activeCharts.push(new Chart(ci.getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: iodineData, borderColor: '#a78bfa', borderWidth: 2, fill: true, backgroundColor: 'rgba(167,139,250,0.1)', pointRadius: 0 }] }, options: getChartOptions('Iodine (%)')
  }));
  if (cx) activeCharts.push(new Chart(cx.getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: xenonData, borderColor: '#3ecf8e', borderWidth: 2, fill: true, backgroundColor: 'rgba(62,207,142,0.1)', pointRadius: 0 }] }, options: getChartOptions('Xenon (%)')
  }));
  if (cp) activeCharts.push(new Chart(cp.getContext('2d'), {
    type: 'line', data: { labels, datasets: [{ data: periodData, borderColor: '#f0b429', borderWidth: 2, fill: true, backgroundColor: 'rgba(240,180,41,0.1)', pointRadius: 0 }] }, options: getChartOptions('Period (s)')
  }));
}

function onTimeUnitChange() {
  const unitEl = document.getElementById('timeUnit');
  if (!unitEl) return;
  const unit = unitEl.value;
  setText('scheduleLabel', `Power Schedule (${unit === 'real' ? 'real-min' : 'game-min'} @ APRM %)`);
  document.querySelectorAll('.schedule-row input[type="number"]').forEach((input, index) => {
    if (index % 2 === 0) input.placeholder = unit === 'real' ? 'real-min' : 'game-min';
  });
  updateRealTimePreview();
}

function toggleSimMode() {
  const modeEl = document.querySelector('input[name="simMode"]:checked');
  const mode = modeEl ? modeEl.value : 'static';
  const sp = document.getElementById('speedPanel');
  if (sp) sp.style.display = mode === 'dynamic' ? 'block' : 'none';
}

// Init
onReactorTypeChange();
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
