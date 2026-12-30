// ══════════════════════════════════════════════
// CONSTANTS & GLOBALS
// ══════════════════════════════════════════════
// 1 game-minute = 11 real-seconds (from header)
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11; 
const GAME_SCALING = 1 / 3600; // For transient iodine/xenon decay per game-second

function realSecToGameMin(realSec) {
  return (realSec * GAME_SECONDS_PER_REAL_SECOND) / 60;
}

function gameMinToRealSec(gameMin) {
  return (gameMin * 60) / GAME_SECONDS_PER_REAL_SECOND;
}

// ══════════════════════════════════════════════
// REACTOR MODE CALIBRATION CONSTANTS
// ══════════════════════════════════════════════
// Note: The PDF formula is the "base" truth. 
// We use these multipliers to tune the PDF's "Example" rod formula 
// to match the actual game's specific rod curve and feel.
const MODE_CONSTANTS = {
  'Stable': 1.35,
  'Classic': 1.30,            // ✅ Tuned to match PDF math + Game feel
  'Self-Circulating': 1.20,   // Highly sensitive to voids
  'RBMK': 1.10                // Unstable, relies on inverse MCP physics
};

// ══════════════════════════════════════════════
// VOID COEFFICIENT CALCULATION (PDF ACCURATE)
// ══════════════════════════════════════════════
function calcVoidCoeff(aprm, recirc, type) {
  const power = Math.max(0, Math.min(150, aprm)) / 100; // 0.0 to 1.5
  const r = Math.max(0, Math.min(100, recirc)) / 100;   // 0.0 to 1.0

  if (type === 'RBMK') {
    // RBMK has a POSITIVE void coefficient (more voids = more power).
    // RBMK Operations Guide confirms voiding fraction is typically 0-20%.
    return 1.0 + 0.3 * power; 
  }

  // ✅ PDF FORMULA (Page 6):
  // "local VoidCoefficient = 1 - 0.3 * NumberOfNeutrons / MaxNeutrons"
  // "BWR reactor have recirculation pumps. They should reduce the effect 
  // VoidCoefficient (therefore at full recirculation it should equal 1)."
  // 
  // Implementation: Recirculation reduces the void penalty proportionally.
  // At 0% recirc (r=0): full penalty (1 - 0.3*power)
  // At 100% recirc (r=1): no penalty (1.0)
  const basePenalty = 0.3 * power;
  const recircRelief = basePenalty * (1.0 - r); 
  
  let vc = 1.0 - recircRelief;

  // Clamp BWR types so they don't break the math at extremes
  return Math.max(0.2, Math.min(1.0, vc));
}

// ══════════════════════════════════════════════
// WATER DENSITY
// ══════════════════════════════════════════════
function calcWaterDensity(temp) {
  if (temp <= 0) return 1000;
  if (temp >= 374) return 0;
  const t = temp;
  // Standard IAPWS-97 simplified approximation for liquid water density
  const density = 1000 * (1 - (t + 288.9414) * Math.pow(t - 3.9863, 2) / (508929.2 * (t + 68.12963)));
  return Math.max(0, density);
}

// ══════════════════════════════════════════════
// CORE REACTIVITY (SomeFactors)
// ══════════════════════════════════════════════
function calcSomeFactors(rods, density, fuel, xenon01, voidCoeff, type, recirc, pressure) {
  // PDF Formula: 2 * (0.2 + RodsPulled * 0.8 / 100)
  let rodTerm = 0.2 + rods * 0.8 / 100.0;
  
  // RBMK Rod Inverse Effect (Graphite Displacer Penalty)
  // RBMK Operations Guide warns about the 60-80% rod zone.
  if (type === 'RBMK' && rods >= 60 && rods <= 80) rodTerm *= 0.4;

  const densityTerm = density / 1000.0;
  const fuelTerm = fuel / 100.0;

  // ✅ PDF FORMULA (Page 6): (1 - xenon / 4.5)
  // Note: xenon01 is 0.0 to 1.0 (e.g. 11% = 0.11). 4.5 is the fine-tuning constant.
  const xenonTerm = 1.0 - (xenon01 / 4.5);

  // Base reactivity formula strictly following PDF structure
  let sf = 2 * rodTerm * densityTerm * fuelTerm * xenonTerm * voidCoeff;
  
  // Apply Mode Calibration (to tune the PDF's "example" rod formula to the game)
  sf *= (MODE_CONSTANTS[type] || 1.30);

  // Type-specific physics adjustments
  if (type === 'RBMK') {
    // Inverse MCP Effect: RBMK Operations Guide confirms "more MCP flow = less power"
    sf -= (recirc / 100.0) * 1.5; 
    // Pressure Coefficient: Lower pressure = more power (positive void coeff)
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
