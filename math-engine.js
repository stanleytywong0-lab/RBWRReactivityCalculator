// ══════════════════════════════════════════════
// CONSTANTS & GLOBALS
// ══════════════════════════════════════════════
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11; 
const GAME_SCALING = 1 / 3600; 

function realSecToGameMin(realSec) {
  return (realSec * GAME_SECONDS_PER_REAL_SECOND) / 60;
}

function gameMinToRealSec(gameMin) {
  return (gameMin * 60) / GAME_SECONDS_PER_REAL_SECOND;
}

// ══════════════════════════════════════════════
// REACTOR MODE CALIBRATION CONSTANTS
// ══════════════════════════════════════════════
const MODE_CONSTANTS = {
  'Stable': 1.40,             // ✅ Slightly higher to match Stable's forgiving physics
  'Classic': 1.30,            
  'Self-Circulating': 1.20,   
  'RBMK': 1.10                
};

// ══════════════════════════════════════════════
// VOID COEFFICIENT CALCULATION (PDF ACCURATE)
// ══════════════════════════════════════════════
function calcVoidCoeff(aprm, recirc, type) {
  const power = Math.max(0, Math.min(150, aprm)) / 100;
  const r = Math.max(0, Math.min(100, recirc)) / 100;

  if (type === 'RBMK') {
    return 1.0 + 0.3 * power; 
  }

  // ✅ FIX: Stable mode has a much weaker void coefficient to prevent oscillations.
  // We use 0.1 instead of 0.3 so the calculator doesn't over-penalize boiling.
  let basePenalty;
  if (type === 'Stable') {
    basePenalty = 0.1 * power; 
  } else {
    basePenalty = 0.3 * power; // Classic and Self-Circulating
  }

  const recircRelief = basePenalty * (1.0 - r); 
  let vc = 1.0 - recircRelief;

  return Math.max(0.2, Math.min(1.0, vc));
}

// ══════════════════════════════════════════════
// WATER DENSITY
// ══════════════════════════════════════════════
function calcWaterDensity(temp) {
  if (temp <= 0) return 1000;
  if (temp >= 374) return 0;
  const t = temp;
  const density = 1000 * (1 - (t + 288.9414) * Math.pow(t - 3.9863, 2) / (508929.2 * (t + 68.12963)));
  return Math.max(0, density);
}

// ══════════════════════════════════════════════
// CORE REACTIVITY (SomeFactors)
// ══════════════════════════════════════════════
function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure) {
  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;
  const xenonTerm = 1.0 - (xenon01 / 4.5);

  let sf = 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * voidCoeff;
  sf *= (MODE_CONSTANTS[type] || 1.30);

  if (type === 'RBMK') {
    sf -= (recirc / 100.0) * 1.5; 
    sf += (7100 - pressure) * 0.0002; 
  } else if (type === 'Self-Circulating') {
    sf += (pressure - 7100) * 0.0001;
    sf -= (1.0 - (recirc / 100.0)) * 0.00025;
  } else if (type === 'Stable') {
    sf += (pressure - 7100) * 0.00005;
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
