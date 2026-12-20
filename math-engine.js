// ══════════════════════════════════════════════
// CONSTANTS & GLOBAL STATE
// ══════════════════════════════════════════════
const GAME_SECONDS_PER_REAL_SECOND = 60 / 11;
const GAME_SCALING = 0.00025;

const MODE_CONSTANTS = {
  'Stable': 1.43,
  'Classic': 1.406,
  'Self-Circulating': 2.05,
  'RBMK': 1.0
};

const LIVE_API_URL = 'https://rbwr.hotment.dev/api/public/servers';

// State flags
let fuelConfirmed = false; // Tracks if user has confirmed their manual fuel input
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
let fuelBurnMultiplier = 0.54;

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

// Global sim state
let simIodine = 0, simXenon = 0, simStep = 0;
let simLabels = [], simIodineData = [], simXenonData = [], simPeriodData = [];
let simChartI = null, simChartX = null, simChartP = null;
let simPowers = [];
let simInfMode = false;
let activeCharts = [];
let liveInterval = null;
let SNAPSHOT = {};

// ══════════════════════════════════════════════
// UTILITIES & MATH ENGINE
// ══════════════════════════════════════════════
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

function calcWaterDensity(t) {
  return -0.000004467711 * t**3 - 0.000560288485 * t**2 - 0.429148844451 * t + 1010.035413387815;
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
