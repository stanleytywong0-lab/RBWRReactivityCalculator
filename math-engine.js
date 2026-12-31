// ══════════════════════════════════════════════
// CONSTANTS & GLOBALS
// ══════════════════════════════════════════════
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11; 
const GAME_SCALING = 1 / 3600; 

function realSecToGameMin(realSec) { return (realSec * GAME_SECONDS_PER_REAL_SECOND) / 60; }
function gameMinToRealSec(gameMin) { return (gameMin * 60) / GAME_SECONDS_PER_REAL_SECOND; }

// ══════════════════════════════════════════════
// CALIBRATION CONFIG (NEW PHYSICS MODEL)
// ══════════════════════════════════════════════
// New model: sf = K * rodTerm * density^a * xenonTerm * voidCoeff
// voidCoeff = 1 - voidPower*P^2 - voidRecirc*P*(1-r)
// 
// ⚠️ IMPORTANT: Run the console calibrator to get the exact numbers for your anchors.
const CALIB = {
  'Classic':          { K: 1.900, a: 1.00, voidPower: 0.66, voidRecirc: 0.10 },
  'ABWR':             { K: 1.900, a: 1.00, voidPower: 0.55, voidRecirc: 0.10 }, // Placeholder
  'Self-Circulating': { K: 1.700, a: 1.00, voidPower: 0.70, voidRecirc: 0.05 }, // Placeholder
  'RBMK':             { K: 1.100, a: 1.00, voidPower: 0.30, voidRecirc: 0.00 }  // Placeholder
};

// ✅ LEGACY FALLBACK (Required to prevent crashes in ui-and-sim.js)
// Used by the UI text and "Improvement Methods" estimates.
const MODE_CONSTANTS = { 'Classic': 1.25, 'ABWR': 1.38, 'Self-Circulating': 1.20, 'RBMK': 1.10 };

// ══════════════════════════════════════════════
// VOID COEFFICIENT CALCULATION (RESTRUCTURED)
// ══════════════════════════════════════════════
function calcVoidCoeff(aprm, recirc, type) {
  const power = Math.max(0, Math.min(150, aprm)) / 100;
  const r = Math.max(0, Math.min(100, recirc)) / 100;

  // RBMK keeps positive void coefficient
  if (type === 'RBMK') return 1.0 + 0.3 * power; 

  const cfg = CALIB[type] || CALIB['Classic'];
  
  // ✅ FIX: Void is now driven by POWER (quadratic self-braking) + a small recirc modifier.
  // This prevents the old bug where 100% recirc forced vc=1.0 at high power.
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
// CORE REACTIVITY (SomeFactors)
// ══════════════════════════════════════════════
function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure) {
  const cfg = CALIB[type] || CALIB['Classic'];
  
  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  // Density can be raised to a power 'a' if the calibrator suggests it (usually 1.0)
  const densityTerm = Math.pow(density / 1000.0, cfg.a);
  
  const xenonTerm = 1.0 - (xenon01 / 4.5);

  // ✅ FIX: Fuel is intentionally omitted from the snapshot reactivity calculation.
  // In-game, rod position already compensates for fuel depletion. Including fuel 
  // here double-penalises low-fuel reactors (which caused the 62%/70% bug).
  let sf = 2 * rodTerm * densityTerm * xenonTerm * voidCoeff;
  sf *= cfg.K;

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
