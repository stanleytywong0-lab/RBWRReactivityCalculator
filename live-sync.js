// ══════════════════════════════════════════════
// FUEL AUTO-BURN SIMULATION
// ══════════════════════════════════════════════
let simulatedFuelValue = null; // ✅ Independent fuel tracker

function toggleFuelBurn() {
  fuelBurnEnabled = !fuelBurnEnabled;
  
  // ✅ UPDATE BOTH MANUAL AND AUTO BUTTONS IDENTICALLY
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

  if (fuelBurnEnabled) {
    startFuelBurnSimulation();
  } else {
    stopFuelBurnSimulation();
  }
}

function startFuelBurnSimulation() {
  // Clear any existing interval first to prevent duplicates
  if (fuelBurnInterval) clearInterval(fuelBurnInterval);
  fuelBurnInterval = setInterval(() => { simulateFuelBurn(); }, 1000);
}

function stopFuelBurnSimulation() {
  if (fuelBurnInterval) { 
    clearInterval(fuelBurnInterval); 
    fuelBurnInterval = null; 
  }
  simulatedFuelValue = null; // ✅ Reset tracker when burning stops
}

function simulateFuelBurn() {
  if (!fuelBurnEnabled) return; 

  const fuelInput = document.getElementById('fuel');
  const aprmRaw = document.getElementById('aprm').value;
  const currentAPRM = parseFloat(aprmRaw) || 0;
  
  // Initialize independent tracker on first tick
  if (simulatedFuelValue === null) {
    simulatedFuelValue = parseFloat(fuelInput.value);
    if (isNaN(simulatedFuelValue) || simulatedFuelValue <= 0) return;
  }
  
  // ✅ USE DYNAMIC MULTIPLIER FROM API
  // If API hasn't sent it yet, default to 0.80 (U1 Normal) instead of 0.54
  const baseMultiplier = fuelBurnMultiplier || 0.80; 
  const burnRatePerHour = baseMultiplier * (currentAPRM / 100) * 10;
  const burnPerRealSecond = burnRatePerHour / 3600;
  
  simulatedFuelValue -= burnPerRealSecond;
  simulatedFuelValue = Math.max(0, simulatedFuelValue);
  
  // Force write to all displays every tick
  const formattedFuel = simulatedFuelValue.toFixed(2);
  
  // 1. Update hidden manual input
  fuelInput.value = formattedFuel;
  
  // 2. Update card display (Auto mode)
  const cardFuel = document.getElementById('cardFuel');
  if (cardFuel) cardFuel.textContent = formattedFuel + '%';

  // 3. UPDATE BOTH MANUAL AND AUTO DYNAMIC DISPLAYS
  const manualDynDisplay = document.getElementById('manualDynamicFuelDisplay');
  if (manualDynDisplay) {
    manualDynDisplay.textContent = formattedFuel + '%';
    manualDynDisplay.style.borderColor = 'var(--green)';
    setTimeout(() => { 
      if(manualDynDisplay) manualDynDisplay.style.borderColor = 'var(--accent)'; 
    }, 200);
  }
  
  const autoDynDisplay = document.getElementById('dynamicFuelDisplay');
  if (autoDynDisplay) {
    autoDynDisplay.textContent = formattedFuel + '%';
    autoDynDisplay.style.borderColor = 'var(--green)';
    setTimeout(() => { 
      if(autoDynDisplay) autoDynDisplay.style.borderColor = 'var(--accent)'; 
    }, 200);
  }
  
  // 4. Update burn rate text for BOTH modes
  const manualBurnInfo = document.getElementById('manualFuelBurnInfo');
  if (manualBurnInfo) manualBurnInfo.textContent = `-${burnRatePerHour.toFixed(2)}%/hr @ ${currentAPRM.toFixed(1)}%`;
  
  const autoBurnInfo = document.getElementById('fuelBurnInfo');
  if (autoBurnInfo) autoBurnInfo.textContent = `Burn rate: -${burnRatePerHour.toFixed(2)}% / hr (at ${currentAPRM.toFixed(1)}% APRM)`;
}

function updateFuelBurnMultiplier(newMultiplier) {
  fuelBurnMultiplier = newMultiplier;
}

// ══════════════════════════════════════════════
// BEHAVIORAL ANALYSIS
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

  const floor = 0.001;
  let flips = 0, lastSign = 0;
  for (const r of rates) {
    if (Math.abs(r) < floor) continue;
    const s = r > 0 ? 1 : -1;
    if (lastSign !== 0 && s !== lastSign) flips++;
    lastSign = s;
  }

  let isAcceleratingDrop = false;
  if (rates.length >= 3) {
    const recentRates = rates.slice(-3);
    const allNegative = recentRates.every(r => r < -0.002);
    const gettingSteeper = recentRates[recentRates.length - 1] < recentRates[0]; 
    if (allNegative && gettingSteeper) isAcceleratingDrop = true;
  }

  const vals = win.map(w => w.aprm);
  const amp = Math.max(...vals) - Math.min(...vals);

  const p = aprmHistory[aprmHistory.length - 2];
  const c = aprmHistory[aprmHistory.length - 1];
  const rodDelta = (p.rod != null && c.rod != null) ? Math.abs(c.rod - p.rod) : 0;
  const recDelta = (p.r1 != null && c.r1 != null ? Math.abs(c.r1 - p.r1) : 0) + (p.r2 != null && c.r2 != null ? Math.abs(c.r2 - p.r2) : 0);
  const perturbed = rodDelta > 0.1 || recDelta > 0.5;

  if (isAcceleratingDrop) { behaviorVerdict = '📉 Accelerating Drop → Self-Circulating'; behaviorConfidence = 85; }
  else if (flips >= 2 && amp > 1.0) { behaviorVerdict = '🌀 Oscillating → Self-Circulating'; behaviorConfidence = 80; }
  else if (perturbed && flips <= 1 && amp < 0.6) { behaviorVerdict = '📉 Settling → Stable/Classic'; behaviorConfidence = 65; }
  else if (flips === 0 && rates.length >= 3 && Math.abs(rates[rates.length-1]) > Math.abs(rates[0]) * 1.6 && rates.every(r => Math.abs(r) > floor) && (rates[rates.length-1] > 0) === (rates[0] > 0)) { behaviorVerdict = '🚀 Runaway → RBMK'; behaviorConfidence = 55; }
  else { behaviorVerdict = 'Steady (no perturbation yet)'; behaviorConfidence = 0; }
}

// ══════════════════════════════════════════════
// LIVE SERVER SYNC & API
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

    // ✅ READ MULTIPLIER FROM API FIRST
    if (data['Fuel Burn (default 0.54)'] != null && data['Fuel Burn (default 0.54)'] != undefined) {
        updateFuelBurnMultiplier(data['Fuel Burn (default 0.54)']);
        
        // ✅ FORCE OVERRIDE FOR UNIT 1 NORMAL SPEED
        // API sends 0.54, but U1 Normal actually uses 0.80
        if (currentLiveUnit === 'Unit1' && fuelBurnMultiplier === 0.54) {
            console.warn('[Burn Override] API sent 0.54 for U1, but Normal speed is 0.80. Forcing override.');
            fuelBurnMultiplier = 0.80;
        }
    }

    const aprmNow = data.APRM;
    const currentRod = data['Avg. Rod'];
    const currentRecirc1 = data.Recirc1;
    const currentRecirc2 = data.Recirc2;

    let touched = false;
    if (prevRod !== null && currentRod !== null && Math.abs(currentRod - prevRod) > 0.1) touched = true;
    if (prevRecirc1 !== null && currentRecirc1 !== null && Math.abs(currentRecirc1 - prevRecirc1) > 0.5) touched = true;
    if (prevRecirc2 !== null && currentRecirc2 !== null && Math.abs(currentRecirc2 - prevRecirc2) > 0.5) touched = true;
    
    isReactorTouched = touched;
    const aprmDelta = previousAPRM !== null ? (aprmNow - previousAPRM) / 5 : null;
    if (!touched && previousAPRM !== null && aprmNow !== null) purePhysicsAPRMRate = (aprmNow - previousAPRM) / 5;
    
    previousAPRM = aprmNow;
    prevRod = currentRod;
    prevRecirc1 = currentRecirc1;
    prevRecirc2 = currentRecirc2;

    // ✅ Use raw full-precision JSON numbers
    document.getElementById('cardAPRM').textContent = aprmNow !== null ? aprmNow + '%' : '—';
    const rateEl = document.getElementById('cardAPRMRate');
    if (aprmDelta !== null) {
      rateEl.textContent = `(${aprmDelta > 0 ? '+' : ''}${aprmDelta}%/s)`;
      rateEl.style.color = aprmDelta > 0 ? 'var(--red)' : (aprmDelta < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else { rateEl.textContent = ''; }
    
    document.getElementById('cardXenon').textContent = data.Xenon !== null ? (data.Xenon * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardIodine').textContent = data.Iodine !== null ? (data.Iodine * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardPressure').textContent = data.Pressure !== null ? data.Pressure.toFixed(1) + ' kPa' : '—';
    document.getElementById('cardFuel').textContent = (data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) ? data.EstimatedFuel.toFixed(2) + '%' : '—';

    // ✅ Pass exact raw JSON number to math engine
    if (!lockedFields.aprm && data.APRM !== null) document.getElementById('aprm').value = data.APRM;
    if (!lockedFields.xenon && data.Xenon !== null) document.getElementById('xenon').value = (data.Xenon * 100).toFixed(2);
    if (!lockedFields.iodine && data.Iodine !== null) document.getElementById('iodine').value = (data.Iodine * 100).toFixed(2);
    if (!lockedFields.pressure && data.Pressure !== null) document.getElementById('pressure').value = data.Pressure.toFixed(1);
    
    // ✅ NEVER overwrite fuel if Auto-Burn is currently running OR if sync is locked
    const fuelInput = document.getElementById('fuel');
    const currentFuelVal = parseFloat(fuelInput.value);

    if (!fuelBurnEnabled && !lockedFields.fuel && data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) {
        if (data.EstimatedFuel === 100 && currentFuelVal < 99) {
            console.warn('[Fuel Guard] Ignored API glitch: API sent 100%, keeping current value.');
            if (status) { status.textContent = `⚠️ API glitch detected: Fuel reset to 100% ignored. Keeping ${currentFuelVal.toFixed(2)}%`; status.style.color = 'var(--yellow)'; }
        } else {
            fuelInput.value = data.EstimatedFuel.toFixed(2);
            if (status && status.textContent.includes('API glitch detected')) { status.textContent = ''; status.style.color = 'var(--muted)'; }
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
    if ((data.EstimatedFuel === null || data.EstimatedFuel === undefined) && (fuelInput.value === '' || isNaN(parseFloat(fuelInput.value)))) missingFields.push('Fuel %');

    const warningEl = document.getElementById('liveDataWarning');
    if (missingFields.length > 0) { warningEl.style.display = 'block'; warningEl.innerHTML = `⚠️ <b>Live data missing for:</b> ${missingFields.join(', ')}.<br>Please enter these values manually in the input boxes.`; }
    else { warningEl.style.display = 'none'; }

    // ══════════════════════════════════════════════
    // Detect Reactor Type (Recirc + Behavioral + Toggle)
    // ══════════════════════════════════════════════
    if (typeDetectionEnabled) {
      recordAndAnalyzeBehavior(data);

      const recirc1 = data.Recirc1 || 0;
      const recirc2 = data.Recirc2 || 0;
      const nextRecirc = data.estimated_next_recirc;
      const override = document.getElementById('autoTypeOverride').value;
      
      // Check for Shutdown/SCRAM state
      const isScrammed = data['Reactor Scram State'] === true;
      const isLowPower = data.APRM < 5;
      
      let detectedType = 'Classic';

      if (override !== 'Auto') {
        detectedType = override;
      } else {
        // ✅ If SCRAMmed or APRM < 5, ignore recirculation and default to Classic
        if (isScrammed || isLowPower) {
          detectedType = 'Classic'; 
        } else {
          // Normal detection logic (only runs if reactor is active)
          if (nextRecirc !== undefined && nextRecirc === 0 && recirc1 === 0) detectedType = 'Self-Circulating';
          else if (recirc1 === 0 && recirc2 === 0) detectedType = 'Self-Circulating';
          else detectedType = 'Classic'; 

          if (behaviorVerdict.includes('Self-Circulating') && behaviorConfidence >= 60) detectedType = 'Self-Circulating';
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
        behEl.style.color = behaviorVerdict.includes('Self-Circ') ? 'var(--yellow)' : behaviorVerdict.includes('RBMK') ? 'var(--red)' : behaviorVerdict.includes('Stable') ? 'var(--green)' : 'var(--muted)';
      }
    } else {
      const behEl = document.getElementById('liveBehaviorText');
      if (behEl) behEl.textContent = 'Detection Paused';
    }

    const statusEl = document.getElementById('reactorStatusText');
    if (statusEl) {
      if (isReactorTouched) { statusEl.textContent = '⚠️ Operator Active (Inputs Changing) - Rate Unstable'; statusEl.style.color = 'var(--yellow)'; statusEl.style.borderColor = 'var(--yellow)'; }
      else { statusEl.textContent = `✅ Hands-Off (Pure Physics) - Rate: ${purePhysicsAPRMRate > 0 ? '+' : ''}${purePhysicsAPRMRate.toFixed(4)}%/s`; statusEl.style.color = 'var(--green)'; statusEl.style.borderColor = 'var(--green)'; }
    }

    // ✅ ONLY update previews/snapshot if NOT burning fuel
    if (!fuelBurnEnabled) {
      updatePreviews();
      isLiveRefresh = true;
      calculateSnapshot();
      isLiveRefresh = false;
    }

    if (dynamicSimRunning) { simIodine = (data.Iodine * 100) / 100.0; simXenon = (data.Xenon * 100) / 100.0; }
    else if (staticTransientActive) { reRunStaticTransient(); }

    lastUpdatedAt = Date.now();

    if (status && !silent) {
      status.textContent = isAutoRefresh ? `🔄 Live updated ${unit} (Job ID: ${jobId})` : `✅ Loaded ${unit} from Job ID: ${jobId}`;
      status.style.color = 'var(--green)';
    }
  } catch (error) {
    console.error('Load error:', error);
    if (status && !silent) { status.textContent = `❌ Failed: ${error.message}`; status.style.color = 'var(--red)'; }
  }
}

// ══════════════════════════════════════════════
// LIVE UPDATE TOGGLES
// ══════════════════════════════════════════════
function toggleLiveUpdates() {
  if (liveUpdateActive) stopLiveUpdates();
  else {
    if (!currentLiveJobId) { alert('Please load a server first (select a server and click "Load & Calculate").'); return; }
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

  // ✅ 5-SECOND UPDATE INTERVAL
  liveUpdateInterval = setInterval(() => { loadServerState(currentLiveJobId, currentLiveUnit, true); }, 5000);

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
  if (btn) { btn.textContent = '🔄 Live Updates: OFF'; btn.style.background = 'var(--panel-2)'; btn.style.color = 'var(--text)'; btn.style.borderColor = 'var(--border)'; }
}

// ══════════════════════════════════════════════
// UNIT SWITCH LISTENER & INIT
// ══════════════════════════════════════════════
document.querySelectorAll('input[name="liveUnit"]').forEach(radio => {
  radio.addEventListener('change', function() {
    currentLiveUnit = this.value;
    if (currentLiveJobId) {
      const wasActive = liveUpdateActive;
      if (wasActive) stopLiveUpdates();

      simStep = 0; simLabels = []; simIodineData = []; simXenonData = []; simPeriodData = [];
      if (simChartI) { simChartI.data.labels = []; simChartI.data.datasets[0].data = []; simChartI.data.datasets[1].data = []; simChartI.update(); }
      if (simChartX) { simChartX.data.labels = []; simChartX.data.datasets[0].data = []; simChartX.data.datasets[1].data = []; simChartX.update(); }
      if (simChartP) { simChartP.data.labels = []; simChartP.data.datasets[0].data = []; simChartP.data.datasets[1].data = []; simChartP.update(); }

      loadServerState(currentLiveJobId, currentLiveUnit);
      if (wasActive) startLiveUpdates();
    }
  });
});

// Initialize
switchInputMode('manual');
onReactorTypeChange();
updatePreviews();
updateRealTimePreview();
checkSaveOnLoad();
