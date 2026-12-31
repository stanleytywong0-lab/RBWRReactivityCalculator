// ════════════════════════════════════════════════
// API CONFIGURATION
// ════════════════════════════════════════════════
const LIVE_API_URL = 'https://rbwr.hotment.dev/api/public/servers';

// NOTE: All shared state variables are declared in ui-and-sim.js. Do not redeclare them here.

// ════════════════════════════════════════════════
// FUEL AUTO-BURN SIMULATION
// ════════════════════════════════════════════════
function updateManualBurnRate() {
  if (fuelBurnEnabled) simulateFuelBurn();
}

function onBurnSpeedChange() {
  if (fuelBurnEnabled) simulateFuelBurn();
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

function startFuelBurnSimulation() {
  if (fuelBurnInterval) clearInterval(fuelBurnInterval);
  fuelBurnInterval = setInterval(() => { simulateFuelBurn(); }, 1000);
}

function stopFuelBurnSimulation() {
  if (fuelBurnInterval) { clearInterval(fuelBurnInterval); fuelBurnInterval = null; }
  simulatedFuelValue = null;
}

function simulateFuelBurn() {
  if (!fuelBurnEnabled) return;
  const fuelInput = document.getElementById('fuel');
  const aprmRaw = document.getElementById('aprm').value;
  const currentAPRM = parseFloat(aprmRaw) || 0;
  if (simulatedFuelValue === null) {
    simulatedFuelValue = parseFloat(fuelInput.value);
    if (isNaN(simulatedFuelValue) || simulatedFuelValue <= 0) return;
  }

  const manualSection = document.getElementById('manualInputSection');
  const isManualMode = manualSection && manualSection.style.display !== 'none';

  let baseMultiplier = 0.795;

  if (isManualMode) {
    const manualSpeedSelect = document.getElementById('manualBurnSpeed');
    if (manualSpeedSelect && manualSpeedSelect.value) baseMultiplier = parseFloat(manualSpeedSelect.value);
  } else {
    const autoSpeedSelect = document.getElementById('autoBurnSpeed');
    if (autoSpeedSelect && autoSpeedSelect.style.display !== 'none' && autoSpeedSelect.value) {
      baseMultiplier = parseFloat(autoSpeedSelect.value);
    } else {
      const manualSpeedSelect = document.getElementById('manualBurnSpeed');
      if (manualSpeedSelect && manualSpeedSelect.value) baseMultiplier = parseFloat(manualSpeedSelect.value);
    }
  }

  const burnRatePerHour = baseMultiplier * (currentAPRM / 100) * 10;
  const burnPerRealSecond = burnRatePerHour / 3600;
  simulatedFuelValue -= burnPerRealSecond;
  simulatedFuelValue = Math.max(0, simulatedFuelValue);
  const formattedFuel = simulatedFuelValue.toFixed(2);
  fuelInput.value = formattedFuel;
  const cardFuel = document.getElementById('cardFuel');
  if (cardFuel) cardFuel.textContent = formattedFuel + '%';
  const manualDynDisplay = document.getElementById('manualDynamicFuelDisplay');
  if (manualDynDisplay) {
    manualDynDisplay.textContent = formattedFuel + '%';
    manualDynDisplay.style.borderColor = 'var(--green)';
    setTimeout(() => { if(manualDynDisplay) manualDynDisplay.style.borderColor = 'var(--accent)'; }, 200);
  }
  const autoDynDisplay = document.getElementById('dynamicFuelDisplay');
  if (autoDynDisplay) {
    autoDynDisplay.textContent = formattedFuel + '%';
    autoDynDisplay.style.borderColor = 'var(--green)';
    setTimeout(() => { if(autoDynDisplay) autoDynDisplay.style.borderColor = 'var(--accent)'; }, 200);
  }

  const isU2 = (typeof currentLiveUnit !== 'undefined' && currentLiveUnit === 'Unit2');
  const powerLabel = isU2 ? 'RTP' : 'APRM';

  const manualBurnInfo = document.getElementById('manualFuelBurnInfo');
  if (manualBurnInfo) manualBurnInfo.textContent = `-${burnRatePerHour.toFixed(2)}%/hr @ ${currentAPRM.toFixed(3)}% ${powerLabel}`;
  const autoBurnInfo = document.getElementById('fuelBurnInfo');
  if (autoBurnInfo) autoBurnInfo.textContent = `Burn rate: -${burnRatePerHour.toFixed(2)}% / hr (at ${currentAPRM.toFixed(3)}% ${powerLabel})`;
}

function resolveFuelBurnMultiplier(apiValue) {
  if (apiValue == null || apiValue === undefined) return 0.795;
  if (FUEL_BURN_MAP[apiValue] !== undefined) return FUEL_BURN_MAP[apiValue];
  return apiValue * FUEL_BURN_SCALE;
}

function updateFuelBurnMultiplier(apiValue) {
  fuelBurnMultiplier = resolveFuelBurnMultiplier(apiValue);
}

// ════════════════════════════════════════════════
// BEHAVIORAL ANALYSIS
// ════════════════════════════════════════════════
function recordAndAnalyzeBehavior(data) {
  const now = Date.now();
  const rod = data['Avg. Rod'];
  const r1 = data.Recirc1;
  const r2 = data.Recirc2;
  const aprm = data.APRM;
  if (aprm == null) return;
  aprmHistory.push({ t: now, aprm, rod, r1, r2 });
  if (aprmHistory.length > 24) aprmHistory.shift();
  if (aprmHistory.length < 4) { behaviorVerdict = ''; return; }
  const win = aprmHistory.slice(-12);
  const rates = [];
  for (let i = 1; i < win.length; i++) {
    const dt = (win[i].t - win[i-1].t) / 1000;
    if (dt > 0) rates.push((win[i].aprm - win[i-1].aprm) / dt);
  }
  if (rates.length < 3) { behaviorVerdict = ''; return; }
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
  if (isAcceleratingDrop) { behaviorVerdict = '📉 Accelerating Drop'; behaviorConfidence = 85; }
  else if (flips >= 2 && amp > 1.0) { behaviorVerdict = '🌀 Oscillating'; behaviorConfidence = 80; }
  else if (perturbed && flips <= 1 && amp < 0.6) { behaviorVerdict = '📉 Settling'; behaviorConfidence = 65; }
  else { behaviorVerdict = 'Steady'; behaviorConfidence = 0; }
}

// ════════════════════════════════════════════════
// MODAL CONTROLS
// ════════════════════════════════════════════════
function openServerModal() {
  document.getElementById('serverModal').style.display = 'flex';
  document.getElementById('modalServerSearch').value = '';
  filterServerList();
}

function closeServerModal() {
  document.getElementById('serverModal').style.display = 'none';
}

function selectServerFromModal(jobId) {
  document.getElementById('selectedServerDisplay').textContent = jobId;
  currentLiveJobId = jobId;
  const unit = document.querySelector('input[name="liveUnit"]:checked').value;
  currentLiveUnit = unit;
  closeServerModal();
  loadServerState(jobId, unit);
}

// ════════════════════════════════════════════════
// SERVER LIST RENDERING & FILTERING
// ════════════════════════════════════════════════
function renderServerList(serversToRender) {
  const grid = document.getElementById('serverGrid');
  grid.innerHTML = ''; 

  if (serversToRender.length === 0) {
    grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--muted); padding: 40px; font-size: 1.1rem;">No servers found matching your criteria.</div>';
    return;
  }

  serversToRender.forEach(s => {
    const card = document.createElement('div');
    card.className = 'server-card';
    card.onclick = () => selectServerFromModal(s.jobId);

    const u1 = s.state && s.state.Unit1 ? s.state.Unit1 : {};
    const u2 = s.state && s.state.Unit2 ? s.state.Unit2 : {};

    const u1Aprm = (u1.APRM != null) ? u1.APRM.toFixed(1) : '—';
    const u1Rods = (u1['Avg. Rod'] != null) ? u1['Avg. Rod'].toFixed(1) : '—';
    const u2Aprm = (u2.APRM != null) ? u2.APRM.toFixed(1) : '—';
    const u2Rods = (u2['Avg. Rod'] != null) ? u2['Avg. Rod'].toFixed(1) : '—';

    const isPriv = s.isPrivate ? '🔒' : '🌍';

    card.innerHTML = `
      <div class="server-card-header">
        <span>${isPriv} Job ID</span>
        <span style="color: var(--text); word-break: break-all; font-size: 0.75rem; text-align: right;">${s.jobId}</span>
      </div>
      <div class="server-card-body">
        <div class="server-unit">
          <div class="server-unit-title">UNIT 1</div>
          <div class="server-unit-stats">APRM: ${u1Aprm}%<br>Rods: ${u1Rods}%</div>
        </div>
        <div class="server-unit">
          <div class="server-unit-title">UNIT 2</div>
          <div class="server-unit-stats">APRM: ${u2Aprm}%<br>Rods: ${u2Rods}%</div>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

function filterServerList() {
  const searchText = document.getElementById('modalServerSearch').value.toLowerCase();
  const hidePrivate = document.getElementById('modalHidePrivate').checked;

  const filtered = allFetchedServers.filter(s => {
    if (hidePrivate && s.isPrivate) return false;
    if (searchText) {
      const jobId = s.jobId.toLowerCase();
      const u1 = s.state && s.state.Unit1 ? s.state.Unit1 : {};
      const u2 = s.state && s.state.Unit2 ? s.state.Unit2 : {};

      const u1Rods = (u1['Avg. Rod'] != null) ? u1['Avg. Rod'].toFixed(1) : '';
      const u1Aprm = (u1.APRM != null) ? u1.APRM.toFixed(1) : '';
      const u2Rods = (u2['Avg. Rod'] != null) ? u2['Avg. Rod'].toFixed(1) : '';
      const u2Aprm = (u2.APRM != null) ? u2.APRM.toFixed(1) : '';

      const searchableText = `${jobId} ${u1Rods} ${u1Aprm} ${u2Rods} ${u2Aprm}`;
      if (!searchableText.includes(searchText)) return false;
    }
    return true;
  });

  renderServerList(filtered);
}

async function fetchLiveServers() {
  const btn = document.getElementById('fetchServersBtn');
  const status = document.getElementById('serverStatus');
  const now = Date.now();
  if (now - lastFetchTime < FETCH_COOLDOWN_MS) {
    const waitSec = ((FETCH_COOLDOWN_MS - (now - lastFetchTime)) / 1000).toFixed(1);
    if (status) { status.textContent = `⏳ Please wait ${waitSec}s...`; status.style.color = 'var(--yellow)'; }
    return;
  }
  lastFetchTime = now;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Loading...'; }
  if (status) { status.textContent = 'Fetching server list...'; status.style.color = 'var(--muted)'; }
  try {
    const response = await fetch(LIVE_API_URL);
    if (response.status === 429) throw new Error('Rate limited. Wait a minute.');
    const json = await response.json();
    if (!json.success || !json.data || !json.data.servers) throw new Error('Invalid API response');
    const allServers = json.data.servers;
    const currentTime = Date.now();
    allFetchedServers = allServers.filter(s => {
      if (!s || !s.state) return false;
      if (!s.lastHeartbeat) return false;
      const lastBeat = new Date(s.lastHeartbeat).getTime();
      return (currentTime - lastBeat) < 120000; 
    });
    allFetchedServers.sort((a, b) => {
      const ta = a.lastHeartbeat ? new Date(a.lastHeartbeat).getTime() : 0;
      const tb = b.lastHeartbeat ? new Date(b.lastHeartbeat).getTime() : 0;
      return tb - ta;
    });
    filterServerList();
    if (status) { status.textContent = `✅ Loaded ${allFetchedServers.length} active servers`; status.style.color = 'var(--green)'; }
  } catch (error) {
    if (status) { status.textContent = `❌ Failed: ${error.message}`; status.style.color = 'var(--red)'; }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '📡 Refresh List'; }
  }
}

function loadSelectedServer() {
  if (!currentLiveJobId) { 
    alert('Please select a server from the Browser first.'); 
    return; 
  }
  loadServerState(currentLiveJobId, currentLiveUnit);
}

// ════════════════════════════════════════════════
// CORE LOAD STATE (V71 UPDATED)
// ════════════════════════════════════════════════
async function loadServerState(jobId, unit = 'Unit1', silent = false) {
  const status = document.getElementById('serverStatus');
  const isAutoRefresh = liveUpdateActive;
  if (!isAutoRefresh && !silent && status) { status.textContent = 'Loading server state...'; status.style.color = 'var(--muted)'; }
  
  try {
    const response = await fetch(LIVE_API_URL);
    const json = await response.json();
    const server = json.data.servers.find(s => s.jobId === jobId);
    
    if (!server || !server.state) {
      if (status && !silent) { 
        status.textContent = `⚠️ Server ${jobId.substring(0,8)}... is no longer active.`; 
        status.style.color = 'var(--yellow)'; 
      }
      currentLiveJobId = null; 
      document.getElementById('selectedServerDisplay').textContent = 'None';
      return; 
    }
    
    const data = server.state[unit];
    if (!data) throw new Error(`${unit} data not available`);

    const apiBurnValue = data['Fuel Burn (default 0.54)'];
    if (apiBurnValue != null && apiBurnValue !== undefined) updateFuelBurnMultiplier(apiBurnValue);
    else fuelBurnMultiplier = 0.795;

    const aprmNow = data.APRM;
    const rtpNow  = data.RTP;
    const truePower = (unit === 'Unit2' && rtpNow != null) ? rtpNow : aprmNow;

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
    previousAPRM = aprmNow; prevRod = currentRod; prevRecirc1 = currentRecirc1; prevRecirc2 = currentRecirc2;

    document.getElementById('cardAPRM').textContent = aprmNow !== null ? aprmNow.toFixed(3) + '%' : '—';
    const rateEl = document.getElementById('cardAPRMRate');
    if (aprmDelta !== null) {
      rateEl.textContent = `(${aprmDelta > 0 ? '+' : ''}${aprmDelta}%/s)`;
      rateEl.style.color = aprmDelta > 0 ? 'var(--red)' : (aprmDelta < 0 ? 'var(--yellow)' : 'var(--muted)');
    } else { rateEl.textContent = ''; }
    document.getElementById('cardXenon').textContent = data.Xenon !== null ? (data.Xenon * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardIodine').textContent = data.Iodine !== null ? (data.Iodine * 100).toFixed(2) + '%' : '—';
    document.getElementById('cardPressure').textContent = data.Pressure !== null ? data.Pressure.toFixed(1) + ' kPa' : '—';
    document.getElementById('cardFuel').textContent = (data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) ? data.EstimatedFuel.toFixed(2) + '%' : '—';

    if (!lockedFields.aprm && truePower !== null) document.getElementById('aprm').value = truePower;
    if (!lockedFields.xenon && data.Xenon !== null) document.getElementById('xenon').value = (data.Xenon * 100).toFixed(2);
    if (!lockedFields.iodine && data.Iodine !== null) document.getElementById('iodine').value = (data.Iodine * 100).toFixed(2);
    if (!lockedFields.pressure && data.Pressure !== null) document.getElementById('pressure').value = data.Pressure.toFixed(1);

    // ✅ SIMPLE FUEL UPDATE
    const fuelInput = document.getElementById('fuel');
    if (!fuelBurnEnabled && !lockedFields.fuel && data.EstimatedFuel !== null && data.EstimatedFuel !== undefined) {
        if (data.EstimatedFuel === 100 && parseFloat(fuelInput.value) < 50) {
            // Ignored API glitch: API sent 100%, keeping current value.
        } else {
            fuelInput.value = data.EstimatedFuel.toFixed(2);
        }
    }

    if (data['Reactor Temp'] !== null) document.getElementById('temp').value = data['Reactor Temp'].toFixed(1);
    if (data['Avg. Rod'] !== null) document.getElementById('rods').value = data['Avg. Rod'].toFixed(2);

    // ✅ V71 RECIRC — use real pumps when running, fit only when pumps off
    const recircInput = document.getElementById('recirc');
    const r1 = data.Recirc1;
    const r2 = data.Recirc2;
    const aprmForFlow = parseFloat(data.APRM) || 0;
    const rodsForFlow = parseFloat(data['Avg. Rod']) || 0;
    const estNext = parseFloat(data['estimated_next_recirc']);
    const pumpsOff = (r1 == null || r1 === 0) && (r2 == null || r2 === 0);
    let finalRecirc;

    if (!pumpsOff && r1 != null && r1 > 0) {
        finalRecirc = r1; // ABWR / Classic / RBMK real pump flow
    } else if (!isNaN(estNext)) {
        // ✅ V71 self-circ: rod bonus has diminishing returns (cap at 15%)
        const rodBonus = Math.min(rodsForFlow / 3, 15);
        finalRecirc = Math.max(0, Math.min(100, estNext + rodBonus));
        console.log(`[V71 Core Flow] est ${estNext} + rodBonus ${rodBonus.toFixed(1)} = ${finalRecirc.toFixed(1)}%`);
    } else if (pumpsOff) {
        // Fallback fit (also capped)
        const rodBonus = Math.min(rodsForFlow / 3, 15);
        finalRecirc = Math.max(0, Math.min(100, 0.40 * aprmForFlow + 1.35 * rodsForFlow));
    } else {
        finalRecirc = 0;
    }
    recircInput.value = finalRecirc.toFixed(1);

    // ✅ V71: Read Self-Circ specific fields for the Operating Map
    if (data.ReactorLevel !== null && data.ReactorLevel !== undefined) {
        const lvlInput = document.getElementById('level');
        if (lvlInput) lvlInput.value = parseFloat(data.ReactorLevel).toFixed(2);
    }
    const fwtVal = data.FeedwaterTemp ?? data.FWTemp ?? data['Feedwater Temp'];
    if (fwtVal !== null && fwtVal !== undefined) {
        const fwtInput = document.getElementById('fwt');
        if (fwtInput) fwtInput.value = parseFloat(fwtVal).toFixed(1);
    }
    const phfVal = data.PreHeaterFlow ?? data.PHF ?? data['Pre-Heater Flow'];
    if (phfVal !== null && phfVal !== undefined) {
        const phfInput = document.getElementById('preheater');
        if (phfInput) phfInput.value = parseFloat(phfVal).toFixed(1);
    }

    const calib = document.getElementById('calibWarning');
    if (calib) {
      if (unit === 'Unit2' && rtpNow != null && aprmNow != null) {
        const diff = Math.abs(aprmNow - rtpNow);
        if (diff > 1.5) {
          calib.style.display = 'block';
          calib.style.background = 'rgba(240,180,41,0.15)';
          calib.style.color = 'var(--yellow)';
          calib.style.borderColor = 'var(--yellow)';
          calib.innerHTML = `⚠️ APRM gauge is <b>${diff.toFixed(2)}%</b> off from RTP.<br>Turn the <b>Adj. APRM Offset</b> knob to match RTP — using RTP (${rtpNow.toFixed(3)}%) for burn & physics.`;
        } else {
          calib.style.display = 'block';
          calib.style.background = 'rgba(62,207,142,0.12)';
          calib.style.color = 'var(--green)';
          calib.style.borderColor = 'var(--green)';
          calib.innerHTML = `✅ APRM calibrated to RTP (Δ ${diff.toFixed(2)}%). Using RTP (${rtpNow.toFixed(3)}%) for burn & physics.`;
        }
      } else {
        calib.style.display = 'none';
      }
    }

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

    // ✅ SIMPLE TYPE DETECTION (Fixed: Self-Circ only when APRM > 10% AND recirc still near 0%)
    if (typeDetectionEnabled) {
      const override = document.getElementById('autoTypeOverride').value;
      const isScrammed = data['Reactor Scram State'] === true;
      const isLowPower = data.APRM < 5;
      let detectedType = 'Classic';

      if (override !== 'Auto') {
        detectedType = override;
      } else {
        if (isScrammed || isLowPower) {
          detectedType = 'Classic';
        } 
        else if (data.APRM > 10 && 
                 (currentRecirc1 == null || parseFloat(currentRecirc1) < 1) && 
                 (currentRecirc2 == null || parseFloat(currentRecirc2) < 1)) {
          detectedType = 'Self-Circulating';
        } else {
          detectedType = 'Classic';
        }
      }

      document.getElementById('reactorType').value = detectedType;
      if (typeof onReactorTypeChange === 'function') onReactorTypeChange();
      
      const typeEl = document.getElementById('liveDetectedType');
      if (typeEl) {
        const suffix = override !== 'Auto' ? ' (Forced)' : '';
        typeEl.textContent = `Detected Reactor Type: ${detectedType}${suffix}`;
        if (detectedType === 'RBMK') typeEl.style.color = 'var(--red)';
        else if (detectedType === 'Self-Circulating') typeEl.style.color = 'var(--yellow)';
        else if (detectedType === 'ABWR') typeEl.style.color = 'var(--green)';
        else typeEl.style.color = 'var(--accent)';
      }
      
      const behEl = document.getElementById('liveBehaviorText');
      if (behEl) behEl.textContent = behaviorVerdict + (behaviorConfidence ? `  (${behaviorConfidence}%)` : '');
    } else {
      const behEl = document.getElementById('liveBehaviorText');
      if (behEl) behEl.textContent = 'Detection Paused';
    }

    // ✅ STATUS TEXT (Removed Hands-Off line)
    const statusEl = document.getElementById('reactorStatusText');
    if (statusEl) {
      if (isReactorTouched) { 
        statusEl.textContent = '⚠️ Operator Active (Inputs Changing) - Rate Unstable'; 
        statusEl.style.color = 'var(--yellow)'; 
        statusEl.style.borderColor = 'var(--yellow)';
        statusEl.style.display = 'block';
      } else { 
        statusEl.style.display = 'none'; 
      }
    }

    // ✅ ALWAYS CALCULATE SNAPSHOT
    if (typeof updatePreviews === 'function') updatePreviews(); 
    isLiveRefresh = true; 
    if (typeof calculateSnapshot === 'function') calculateSnapshot(); 
    isLiveRefresh = false; 

    if (dynamicSimRunning) { simIodine = (data.Iodine * 100) / 100.0; simXenon = (data.Xenon * 100) / 100.0; }
    else if (staticTransientActive) { if (typeof reRunStaticTransient === 'function') reRunStaticTransient(); }

    lastUpdatedAt = Date.now();
    document.getElementById('selectedServerDisplay').textContent = jobId;
    if (status && !silent) { status.textContent = isAutoRefresh ? `🔄 Live updated ${unit} (Job ID: ${jobId})` : `✅ Loaded ${unit} from Job ID: ${jobId}`; status.style.color = 'var(--green)'; }
    
  } catch (error) {
    if (status && !silent) { status.textContent = `❌ Failed: ${error.message}`; status.style.color = 'var(--red)'; }
  }
}

// ════════════════════════════════════════════════
// LIVE UPDATE TOGGLES
// ════════════════════════════════════════════════
function toggleLiveUpdates() {
  if (liveUpdateActive) stopLiveUpdates();
  else {
    if (!currentLiveJobId) { alert('Please load a server first.'); return; }
    startLiveUpdates();
  }
}

function startLiveUpdates() {
  liveUpdateActive = true;
  const btn = document.getElementById('liveToggleBtn');
  btn.textContent = '🔄 Live Updates: ON';
  btn.style.background = 'var(--green)'; btn.style.color = 'white'; btn.style.borderColor = 'var(--green)';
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

// ════════════════════════════════════════════════
// INPUT MODE SWITCHING (FIXED - now defined here)
// ════════════════════════════════════════════════
function switchInputMode(mode) {
  const manualSection = document.getElementById('manualInputSection');
  const autoSection = document.getElementById('autoInputSection');
  const manualBtn = document.getElementById('btnManual');
  const autoBtn = document.getElementById('btnAuto');

  if (mode === 'manual') {
    if (manualSection) manualSection.style.display = 'block';
    if (autoSection) autoSection.style.display = 'none';
    if (manualBtn) { manualBtn.classList.add('active'); manualBtn.style.background = 'var(--accent)'; manualBtn.style.color = 'var(--bg)'; }
    if (autoBtn) { autoBtn.classList.remove('active'); autoBtn.style.background = 'var(--panel-2)'; autoBtn.style.color = 'var(--text)'; }
  } else if (mode === 'auto') {
    if (manualSection) manualSection.style.display = 'none';
    if (autoSection) autoSection.style.display = 'block';
    if (autoBtn) { autoBtn.classList.add('active'); autoBtn.style.background = 'var(--accent)'; autoBtn.style.color = 'var(--bg)'; }
    if (manualBtn) { manualBtn.classList.remove('active'); manualBtn.style.background = 'var(--panel-2)'; manualBtn.style.color = 'var(--text)'; }
  }

  // Refresh fuel burn UI for the new mode
  if (typeof updateManualBurnRate === 'function') updateManualBurnRate();
  if (typeof onBurnSpeedChange === 'function') onBurnSpeedChange();
}

// Expose globally so HTML onclick handlers work immediately
window.switchInputMode = switchInputMode;

// ════════════════════════════════════════════════
// INITIALIZATION (deferred to DOM ready)
// ════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  switchInputMode('manual');
  if (typeof onReactorTypeChange === 'function') onReactorTypeChange();
  if (typeof updatePreviews === 'function') updatePreviews();
  if (typeof updateRealTimePreview === 'function') updateRealTimePreview();
  if (typeof checkSaveOnLoad === 'function') checkSaveOnLoad();
});
