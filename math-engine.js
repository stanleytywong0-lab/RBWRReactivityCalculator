// ══════════════════════════════════════════════
// CONSTANTS & GLOBALS
// ══════════════════════════════════════════════
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;
const GAME_SCALING = 1 / 3600;

function realSecToGameMin(realSec) { return (realSec * GAME_SECONDS_PER_REAL_SECOND) / 60; }
function gameMinToRealSec(gameMin) { return (gameMin * 60) / GAME_SECONDS_PER_REAL_SECOND; }

// ══════════════════════════════════════════════
// CALIBRATION CONFIG (new physics: void driven by POWER)
// ══════════════════════════════════════════════
const CALIB = {
  'Classic':          { K: 1.900, a: 1.00, voidPower: 0.66, voidRecirc: 0.10 },
  'ABWR':             { K: 1.900, a: 1.00, voidPower: 0.55, voidRecirc: 0.10 },
  'Self-Circulating': { K: 1.700, a: 1.00, voidPower: 0.70, voidRecirc: 0.05 },
  'RBMK':             { K: 1.100, a: 1.00, voidPower: 0.30, voidRecirc: 0.00 }
};

// ✅ LEGACY FALLBACK (ui-and-sim.js still references MODE_CONSTANTS)
const MODE_CONSTANTS = { 'Classic': 1.25, 'ABWR': 1.38, 'Self-Circulating': 1.20, 'RBMK': 1.10 };

// ══════════════════════════════════════════════
// FLOW-ENVELOPE CURVES (unique names → no clash with ui-and-sim.js)
// ══════════════════════════════════════════════
// Self-Circ natural-circulation band (flow as function of power)
const SC_NC_UPPER = [[12,0],[35,20],[55,40],[70,60],[78,80],[84,100],[88,120]]; // right (natural circ)
const SC_NC_LOWER = [[18,0],[33,20],[48,40],[58,60],[64,80],[70,100],[74,120]]; // left (dipole edge)
const SC_DIPOLE_RIGHT = 70; // flow at right edge of DIPOLE at high power

// ABWR MELLLA left boundary (power threshold as function of flow)
// and CAVITATION bottom boundary (power threshold as function of flow)
function abwrMellaPower(F) {
  if (F <= 25) return 55;
  if (F <= 40) return 55 + (F - 25);                 // slope 1
  return 70 + (63 / 40) * (F - 40);                  // slope ~1.575 up to (80,118)
}
function abwrCavitationPower(F) {
  if (F < 75) return 0;
  if (F > 110) return 38;
  return 20 + (18 / 35) * (F - 75);
}

// ══════════════════════════════════════════════
// VOID COEFFICIENT
// ══════════════════════════════════════════════
function calcVoidCoeff(aprm, recirc, type) {
  const power = Math.max(0, Math.min(150, aprm)) / 100;
  const r = Math.max(0, Math.min(100, recirc)) / 100;

  if (type === 'RBMK') return 1.0 + 0.3 * power;

  const cfg = CALIB[type] || CALIB['Classic'];
  const vc = 1.0 - cfg.voidPower * power * power - cfg.voidRecirc * power * (1.0 - r);
  return Math.max(0.15, Math.min(1.0, vc));
}

// ══════════════════════════════════════════════
// WATER DENSITY
// ══════════════════════════════════════════════
function calcWaterDensity(temp) {
  if (temp <= 0) return 1000;
  if (temp >= 374) return 0;
  const t = temp;
  return 1000 * (1 - (t + 288.9414) * Math.pow(t - 3.9863, 2) / (508929.2 * (t + 68.12963)));
}

// ══════════════════════════════════════════════
// FLOW-AT-POWER HELPER (unique name → no clash)
// ══════════════════════════════════════════════
function flowAtPowerMC(poly, P) {
  if (P <= poly[0][1]) return poly[0][0];
  for (let i = 1; i < poly.length; i++) {
    if (P <= poly[i][1]) {
      const [f0, p0] = poly[i - 1], [f1, p1] = poly[i];
      return f0 + (f1 - f0) * ((P - p0) / (p1 - p0));
    }
  }
  return poly[poly.length - 1][0];
}

// ══════════════════════════════════════════════
// FLOW-ZONE REACTIVITY MODIFIERS (your corrected physics)
// ══════════════════════════════════════════════
function selfCircFlowDelta(P, F) {
  const lo = flowAtPowerMC(SC_NC_LOWER, P);
  const hi = flowAtPowerMC(SC_NC_UPPER, P);
  let d = 0;
  // ✅ Overcooling: right of natural-circ curve → denser cold water resists boiling → MORE reactivity
  if (F > hi) d += 0.00025 * Math.min(F - hi, 25);
  // ✅ Gap between dipole and natural-circ → unstable flow → LESS reactivity
  if (P >= 50 && F > SC_DIPOLE_RIGHT && F <= hi) d -= 0.0002 * (F - SC_DIPOLE_RIGHT);
  // Dipole itself = NO OPS → strong penalty
  if (P >= 60 && P <= 105 && F >= 58 && F <= SC_DIPOLE_RIGHT) d -= 0.0006;
  return d;
}

function abwrFlowDelta(P, F) {
  let d = 0;
  const mellaP = abwrMellaPower(F);
  // ✅ MELLLA / instability (low flow at high power) → MORE void → LESS reactivity
  if (F <= 80 && P > mellaP) d -= 0.0004 * Math.min(P - mellaP, 30);
  // ✅ Overcooling at low power (cavitation side) → denser water → MORE reactivity
  const cavP = abwrCavitationPower(F);
  if (F >= 75 && P < cavP) d += 0.0002 * Math.min(cavP - P, 20);
  // ✅ BEP 45-84% flow → stable, optimal → tiny efficiency bonus
  if (F >= 45 && F <= 84 && P >= 20) d += 0.0001;
  return d;
}

// ══════════════════════════════════════════════
// CORE REACTIVITY (SomeFactors) — with flow modifiers
// ══════════════════════════════════════════════
function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure) {
  const cfg = CALIB[type] || CALIB['Classic'];

  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  const densityTerm = Math.pow(density / 1000.0, cfg.a);
  const xenonTerm = 1.0 - (xenon01 / 4.5);

  // Fuel intentionally omitted: rod position already compensates fuel depletion in-game.
  let sf = 2 * rodTerm * densityTerm * xenonTerm * voidCoeff;
  sf *= cfg.K;

  // ✅ Apply flow-zone reactivity modifiers for the self-circulating / ABWR envelopes
  if (type === 'Self-Circulating' || type === 'ABWR') {
    const P = Math.max(0, Math.min(150, parseFloat(document.getElementById('aprm')?.value) || 0));
    const F = Math.max(0, Math.min(100, recirc));
    sf += (type === 'Self-Circulating') ? selfCircFlowDelta(P, F) : abwrFlowDelta(P, F);
  }

  if (type === 'RBMK') {
    sf -= (recirc / 100.0) * 1.5;
    sf += (7100 - pressure) * 0.0002;
  } else if (type === 'Self-Circulating') {
    sf += (pressure - 7100) * 0.00015;
    sf -= (1.0 - (recirc / 100.0)) * 0.0003;
  } else if (type === 'ABWR') {
    sf += (pressure - 7100) * 0.00008;
  }

  return Math.max(0.0001, sf);
}

// ══════════════════════════════════════════════
// REACTOR PERIOD & CRITICALITY
// ══════════════════════════════════════════════
function reactorPeriod(sf) {
  if (Math.abs(sf - 1.0) < 0.001) return Infinity;
  const l_star = 0.05;
  return l_star / (sf - 1.0);
}

function criticalityCategory(sf) {
  if (Math.abs(sf - 1.0) < 0.02) return { label: 'CRITICAL', sym: '⚖️', cls: 'critical' };
  if (sf > 1.05) return { label: 'STRONGLY SUPERCRITICAL', sym: '▲ ▲', cls: 'super' };
  if (sf > 1.0) return { label: 'SUPERCRITICAL', sym: '▲', cls: 'super' };
  if (sf < 0.95) return { label: 'STRONGLY SUBCRITICAL', sym: '▼ ▼', cls: 'sub' };
  return { label: 'SUBCRITICAL', sym: '▼', cls: 'sub' };
}

function realLifeEstimate(sf) {
  if (Math.abs(sf - 1.0) < 0.01) return { dir: 'stable', period: Infinity, halfLife: Infinity };
  const period = reactorPeriod(sf);
  const halfLife = Math.abs(period * Math.log(2));
  const dir = sf > 1 ? 'doubling' : 'halving';
  return { dir, period, halfLife };
}

// ══════════════════════════════════════════════
// UI HELPERS
// ══════════════════════════════════════════════
function getVal(id) {
  const el = document.getElementById(id);
  if (!el) return NaN;
  const v = parseFloat(el.value);
  return isNaN(v) ? NaN : v;
}

function validateRange(val, min, max, name) {
  if (isNaN(val)) return `${name} is required.`;
  if (val < min || val > max) return `${name} must be between ${min} and ${max}.`;
  return null;
}

function showError(msg) {
  const el = document.getElementById('errorMsg');
  if (el) { el.textContent = '⚠️ ' + msg; el.style.display = 'block'; }
}

function hideError() {
  const el = document.getElementById('errorMsg');
  if (el) { el.style.display = 'none'; el.textContent = ''; }
}
