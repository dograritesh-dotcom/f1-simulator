'use strict';

// ── Track data ────────────────────────────────────────────────────────────────
const TRACKS = {
  monza:       { name:'Monza',        baseLap:80.294,  topSpeed:362, corners:11, type:'low-df',    tyreLife:28 },
  monaco:      { name:'Monaco',       baseLap:73.166,  topSpeed:290, corners:19, type:'high-df',   tyreLife:35 },
  silverstone: { name:'Silverstone',  baseLap:88.461,  topSpeed:326, corners:18, type:'medium-df', tyreLife:22 },
  spa:         { name:'Spa',          baseLap:104.701, topSpeed:342, corners:20, type:'medium-df', tyreLife:24 },
  suzuka:      { name:'Suzuka',       baseLap:91.567,  topSpeed:318, corners:18, type:'medium-df', tyreLife:26 },
  singapore:   { name:'Singapore',    baseLap:101.905, topSpeed:297, corners:23, type:'high-df',   tyreLife:38 },
  hungaroring: { name:'Hungaroring',  baseLap:77.069,  topSpeed:306, corners:14, type:'high-df',   tyreLife:32 },
  bahrain:     { name:'Bahrain',      baseLap:91.779,  topSpeed:319, corners:15, type:'medium-df', tyreLife:24 },
};

// ── Setup state ───────────────────────────────────────────────────────────────
const setup = {
  frontWingAngle: 7, frontFlap: 50, divePlane: 3,
  rearWingAngle: 8, beamWing: 5,
  diffuserAngle: 18, floorRake: 8,
  drsEnabled: true, drsGap: 85,
  frontRideHeight: 35, rearRideHeight: 90,
  frontSpring: 180, rearSpring: 220,
  frontDamperSlow: 8, rearDamperSlow: 10,
  frontDamperFast: 5, rearDamperFast: 6,
  frontARB: 5, rearARB: 6,
  frontCamber: -25, rearCamber: -15,
  frontToe: -1, rearToe: 2,
  compound: 'C4',
  pressureFL: 24, pressureFR: 24, pressureRL: 22, pressureRR: 22,
  tempFront: 95, tempRear: 100,
  blanketFront: 70, blanketRear: 70,
  engineMode: '2', fuelLoad: 70, fuelMix: 3,
  mgukMode: 'auto', mgukDeploy: 75,
  mguhMode: 'harvest', ersStore: 80,
  waterRad: 40, oilRad: 35,
  brakeBias: 57, brakeMigration: 0,
  frontDuct: 40, rearDuct: 30,
  absLevel: 3, brakeRamp: 60,
  brakeTempFront: 550, brakeTempRear: 500,
  diffOnThrottle: 80, diffOffThrottle: 60,
};

const DEFAULT_SETUP = JSON.parse(JSON.stringify(setup));

// ── Tab navigation ─────────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('panel-' + key).classList.add('active');
  });
});

// ── Live update debounce ──────────────────────────────────────────────────────
let _liveDebounce = null;
function scheduleLiveUpdate() {
  clearTimeout(_liveDebounce);
  _liveDebounce = setTimeout(() => {
    const activeView = document.querySelector('.content-tab.active')?.dataset.view;
    if (activeView === 'lapsim') updateLapSimLive();
    if (typeof refreshDriverModeSetup === 'function') refreshDriverModeSetup();
    broadcastStateChange();
  }, 300);
}

function updateLapSimLive() {
  updateSimLapInfo();
  // Re-run stint if it has data
  if (stintLapChart?.data?.labels?.length) runStintSim();
}

// ── Slider binding ────────────────────────────────────────────────────────────
document.querySelectorAll('.slider').forEach(slider => {
  const key = slider.dataset.key;
  slider.addEventListener('input', () => {
    setup[key] = parseFloat(slider.value);
    document.getElementById('val-' + key).textContent = slider.value;
    updateSummary();
    scheduleLiveUpdate();
  });
});

document.querySelectorAll('.select').forEach(sel => {
  const key = sel.dataset.key;
  sel.addEventListener('change', () => {
    setup[key] = sel.value;
    updateSummary();
    scheduleLiveUpdate();
  });
});

document.querySelectorAll('input[data-type="bool"]').forEach(cb => {
  const key = cb.dataset.key;
  cb.addEventListener('change', () => {
    setup[key] = cb.checked;
    updateSummary();
    scheduleLiveUpdate();
  });
});

// ── Compound selection ─────────────────────────────────────────────────────────
function selectCompound(btn) {
  document.querySelectorAll('.compound-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  setup.compound = btn.dataset.compound;
  updateSummary();
}

// ── Gear ratio sliders ────────────────────────────────────────────────────────
const GEAR_DEFAULTS = [3.45, 2.72, 2.17, 1.78, 1.52, 1.33, 1.18, 1.05];
const gearRatiosEl = document.getElementById('gearRatios');
GEAR_DEFAULTS.forEach((def, i) => {
  const row = document.createElement('div');
  row.className = 'gear-row';
  const min = (def * 0.88).toFixed(2), max = (def * 1.12).toFixed(2);
  row.innerHTML = `
    <span class="gear-label">G${i+1}</span>
    <input type="range" class="slider" min="${min}" max="${max}" step="0.01" value="${def}" data-gear="${i}" />
    <span class="val" id="gr-${i}">${def.toFixed(2)}</span>`;
  gearRatiosEl.appendChild(row);
  row.querySelector('input').addEventListener('input', e => {
    document.getElementById('gr-' + i).textContent = parseFloat(e.target.value).toFixed(2);
  });
});

// ── Physics model ─────────────────────────────────────────────────────────────
function computeMetrics() {
  const track = TRACKS[document.getElementById('trackSelect').value];

  // Downforce score 0-100
  const dfScore = Math.min(100, Math.max(0,
    setup.frontWingAngle * 4 +
    setup.rearWingAngle * 4 +
    setup.diffuserAngle * 1.5 +
    setup.beamWing * 2 -
    setup.floorRake * 0.5 +
    setup.frontFlap * 0.15
  ));

  // Drag score 0-100
  const dragScore = Math.min(100, Math.max(0,
    setup.frontWingAngle * 3.5 +
    setup.rearWingAngle * 4.5 +
    setup.divePlane * 1.5 +
    setup.beamWing * 1.8
  ));

  // Aero balance (0 = full oversteer, 100 = full understeer, 50 = neutral)
  const frontDf = setup.frontWingAngle * 4 + setup.frontFlap * 0.2;
  const rearDf  = setup.rearWingAngle  * 5 + setup.beamWing * 2.5 + setup.diffuserAngle * 1.8;
  const balanceScore = Math.min(100, Math.max(0, (frontDf / (frontDf + rearDf)) * 100));

  // Top speed
  const dragPenalty = dragScore * 0.18;
  const topSpeed = Math.round(track.topSpeed - dragPenalty + (setup.drsEnabled ? 12 : 0)
    + (parseInt(setup.engineMode) - 2) * 4
    + (setup.mgukDeploy - 75) * 0.08);

  // Tyre multipliers
  const compoundMap = { C1: 1.04, C2: 1.02, C3: 1.0, C4: 0.98, C5: 0.96, Inter: 1.05 };
  const compMult = compoundMap[setup.compound] || 1.0;

  // Pressure penalty
  const optFL = 24, optRL = 22;
  const pressPenalty = (Math.abs(setup.pressureFL - optFL) + Math.abs(setup.pressureFR - optFL) +
    Math.abs(setup.pressureRL - optRL) + Math.abs(setup.pressureRR - optRL)) * 0.005;

  // Fuel load penalty (heavier = slower)
  const fuelPenalty = (setup.fuelLoad - 70) * 0.035;

  // Engine mode
  const engineBonus = (parseInt(setup.engineMode) - 2) * 0.08;

  // ERS
  const ersBonus = (setup.mgukDeploy - 75) * 0.002;

  // Ride height aero
  const rideHeightPenalty = (setup.frontRideHeight - 35) * 0.003 + (setup.rearRideHeight - 90) * 0.002;

  // Suspension mechanical grip
  const springBalance = Math.abs(setup.frontSpring - 180) + Math.abs(setup.rearSpring - 220);
  const suspPenalty = springBalance * 0.0003;

  // ARB penalty (too stiff = tyre wear)
  const arbPenalty = (setup.frontARB + setup.rearARB - 11) * 0.008;

  // Downforce benefit on slow circuits
  const dfBenefit = track.type === 'high-df' ? -(dfScore - 50) * 0.006 :
                    track.type === 'low-df'  ?  (dfScore - 50) * 0.008 : 0;

  const lapMultiplier = compMult + pressPenalty + fuelPenalty - engineBonus - ersBonus
    + rideHeightPenalty + suspPenalty + arbPenalty + dfBenefit;

  const lapTime = track.baseLap * lapMultiplier;
  const baseTime = track.baseLap;
  const delta = lapTime - baseTime;

  // Tyre life
  const arbFactor = (setup.frontARB + setup.rearARB) / 22;
  const compLifeMap = { C1: 40, C2: 35, C3: 28, C4: 22, C5: 16, Inter: 30 };
  const tyreLife = Math.round(
    (compLifeMap[setup.compound] || 22) * (1 - arbFactor * 0.15)
    * (1 - (setup.pressureFL - 22) * 0.01)
    * track.tyreLife / 22
  );

  return { dfScore, dragScore, balanceScore, topSpeed, lapTime, delta, tyreLife, track };
}

function formatLap(s) {
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(3).padStart(6, '0');
  return `${m}:${rem}`;
}

function formatDelta(d) {
  const sign = d > 0 ? '+' : '';
  return sign + d.toFixed(3) + 's vs baseline';
}

// ── Update summary cards ───────────────────────────────────────────────────────
function updateSummary() {
  const m = computeMetrics();

  // Downforce card
  const dfLabel = m.dfScore > 70 ? 'High' : m.dfScore > 40 ? 'Medium' : 'Low';
  document.getElementById('card-downforce').textContent = dfLabel;
  document.getElementById('bar-downforce').style.width = m.dfScore + '%';

  // Drag card
  const dragLabel = m.dragScore > 70 ? 'High' : m.dragScore > 40 ? 'Medium' : 'Low';
  document.getElementById('card-drag').textContent = dragLabel;
  document.getElementById('bar-drag').style.width = m.dragScore + '%';

  // Balance card
  const bal = m.balanceScore;
  const balLabel = bal > 60 ? 'Understeer' : bal < 40 ? 'Oversteer' : 'Neutral';
  document.getElementById('card-balance').textContent = balLabel;
  document.getElementById('bar-balance').style.width = bal + '%';

  // Lap time
  document.getElementById('card-laptime').textContent = formatLap(m.lapTime);
  const deltaEl = document.getElementById('card-laptime-delta');
  deltaEl.textContent = formatDelta(m.delta);
  deltaEl.style.color = m.delta <= 0 ? 'var(--green)' : 'var(--orange)';

  // Top speed
  document.getElementById('card-topspeed').textContent = m.topSpeed + ' km/h';

  // Tyre life
  document.getElementById('card-tyrelife').textContent = m.tyreLife + ' laps';
  document.getElementById('bar-tyre').style.width = Math.min(100, m.tyreLife / 0.4) + '%';

  updateCharts(m);
}

// ── Charts ────────────────────────────────────────────────────────────────────
let speedChart, aeroChart, radarChart, tyreChart;

function buildSpeedTrace(track) {
  const pts = 60;
  const corners = track.corners;
  const base = track.topSpeed;
  const data = [];
  for (let i = 0; i < pts; i++) {
    const phase = (i / pts) * Math.PI * 2 * (corners / 5);
    const spd = base * (0.62 + 0.38 * Math.abs(Math.sin(phase)));
    data.push(Math.round(spd));
  }
  return data;
}

function initCharts() {
  const chartDefaults = {
    responsive: true,
    maintainAspectRatio: true,
    animation: { duration: 300 },
    plugins: { legend: { display: false } },
  };

  const gridColor  = 'rgba(58,58,72,0.6)';
  const tickColor  = '#7a7a90';

  // Speed trace
  speedChart = new Chart(document.getElementById('speedChart'), {
    type: 'line',
    data: {
      labels: Array.from({ length: 60 }, (_, i) => i),
      datasets: [{
        data: buildSpeedTrace(TRACKS.monza),
        borderColor: '#e10600',
        borderWidth: 2,
        pointRadius: 0,
        fill: true,
        backgroundColor: 'rgba(225,6,0,0.08)',
        tension: 0.4,
      }],
    },
    options: {
      ...chartDefaults,
      scales: {
        x: { display: false },
        y: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: { size: 10 } },
          title: { display: true, text: 'Speed (km/h)', color: tickColor, font: { size: 10 } },
        },
      },
    },
  });

  // Aero bar chart
  aeroChart = new Chart(document.getElementById('aeroChart'), {
    type: 'bar',
    data: {
      labels: ['Front DF', 'Rear DF', 'Drag', 'DRS Gain', 'Floor'],
      datasets: [{
        data: [0, 0, 0, 0, 0],
        backgroundColor: ['rgba(0,144,255,0.7)', 'rgba(225,6,0,0.7)', 'rgba(255,140,0,0.7)', 'rgba(0,214,107,0.7)', 'rgba(255,215,0,0.7)'],
        borderRadius: 4,
      }],
    },
    options: {
      ...chartDefaults,
      indexAxis: 'y',
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: { size: 10 } },
          max: 100,
        },
        y: {
          grid: { display: false },
          ticks: { color: tickColor, font: { size: 10 } },
        },
      },
    },
  });

  // Radar chart
  radarChart = new Chart(document.getElementById('radarChart'), {
    type: 'radar',
    data: {
      labels: ['Straight Speed', 'Corner Entry', 'Mid-Corner', 'Exit Traction', 'Braking', 'Tyre Life'],
      datasets: [{
        data: [70, 60, 65, 58, 72, 65],
        borderColor: 'rgba(225,6,0,0.9)',
        backgroundColor: 'rgba(225,6,0,0.12)',
        pointBackgroundColor: 'rgba(225,6,0,1)',
        pointRadius: 4,
        borderWidth: 2,
      }],
    },
    options: {
      ...chartDefaults,
      scales: {
        r: {
          min: 0, max: 100,
          grid: { color: gridColor },
          angleLines: { color: gridColor },
          pointLabels: { color: tickColor, font: { size: 10 } },
          ticks: { display: false },
        },
      },
    },
  });

  // Tyre wear line chart
  tyreChart = new Chart(document.getElementById('tyreChart'), {
    type: 'line',
    data: {
      labels: Array.from({ length: 50 }, (_, i) => i + 1),
      datasets: [
        { label: 'Front',  data: [], borderColor: '#0090ff', borderWidth: 2, pointRadius: 0, tension: 0.4 },
        { label: 'Rear',   data: [], borderColor: '#e10600', borderWidth: 2, pointRadius: 0, tension: 0.4 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      animation: { duration: 300 },
      plugins: {
        legend: {
          display: true,
          labels: { color: tickColor, font: { size: 10 }, boxWidth: 12 },
        },
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: { size: 10 }, maxTicksLimit: 10 },
          title: { display: true, text: 'Lap', color: tickColor, font: { size: 10 } },
        },
        y: {
          min: 0, max: 100,
          grid: { color: gridColor },
          ticks: { color: tickColor, font: { size: 10 } },
          title: { display: true, text: 'Grip %', color: tickColor, font: { size: 10 } },
        },
      },
    },
  });

  updateSummary();
}

function updateCharts(m) {
  const track = m.track;

  // Speed trace — scale by top speed
  const trace = buildSpeedTrace(track).map(v => Math.round(v * (m.topSpeed / track.topSpeed)));
  speedChart.data.datasets[0].data = trace;
  speedChart.update('none');

  // Aero chart
  const frontDf = Math.min(100, setup.frontWingAngle * 5 + setup.frontFlap * 0.3);
  const rearDf  = Math.min(100, setup.rearWingAngle * 6 + setup.beamWing * 3);
  const drag    = Math.min(100, m.dragScore);
  const drsGain = setup.drsEnabled ? Math.min(100, setup.drsGap / 1.2) : 0;
  const floor   = Math.min(100, setup.diffuserAngle * 3.2 + Math.max(0, setup.floorRake * 2));
  aeroChart.data.datasets[0].data = [frontDf, rearDf, drag, drsGain, floor];
  aeroChart.update('none');

  // Radar chart
  const straightSpeed = Math.min(100, 110 - m.dragScore * 0.6);
  const cornerEntry   = Math.min(100, 40 + m.dfScore * 0.4 + (70 - setup.brakeBias) * 0.5);
  const midCorner     = Math.min(100, 40 + m.dfScore * 0.5 - Math.abs(m.balanceScore - 50) * 0.3);
  const exitTraction  = Math.min(100, 40 + setup.diffOnThrottle * 0.4 + m.dfScore * 0.2);
  const braking       = Math.min(100, 40 + setup.brakeBias * 0.5 + setup.absLevel * 2);
  const tyreLifeScore = Math.min(100, m.tyreLife * 2);
  radarChart.data.datasets[0].data = [straightSpeed, cornerEntry, midCorner, exitTraction, braking, tyreLifeScore];
  radarChart.update('none');

  // Tyre wear
  const degradRate  = 1 / m.tyreLife;
  const frontData   = [], rearData = [];
  for (let lap = 1; lap <= 50; lap++) {
    const fWear = Math.max(0, 100 - (lap * degradRate * 100 * 1.05));
    const rWear = Math.max(0, 100 - (lap * degradRate * 100 * 0.95));
    frontData.push(parseFloat(fWear.toFixed(1)));
    rearData.push(parseFloat(rWear.toFixed(1)));
  }
  tyreChart.data.datasets[0].data = frontData;
  tyreChart.data.datasets[1].data = rearData;
  tyreChart.update('none');
}

// ── Content view tabs ─────────────────────────────────────────────────────────
let _activeView = 'setup';

document.querySelectorAll('.content-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;

    // Tear down driver mode when leaving
    if (_activeView === 'drivermode' && view !== 'drivermode') {
      if (typeof stopDriverMode === 'function') stopDriverMode();
      // Leaving Driver Mode ends any online race (the MP UI lives here)
      if (typeof mpLeave === 'function' && window.MP && window.MP.connected) mpLeave();
    }
    // Stop fireworks + audio when leaving credits
    if (_activeView === 'credits' && view !== 'credits') {
      if (typeof stopCredits === 'function') stopCredits();
    }

    _activeView = view;
    document.querySelectorAll('.content-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    document.getElementById('view-setup').style.display      = view === 'setup'      ? 'contents' : 'none';
    document.getElementById('view-track').style.display      = view === 'track'      ? 'flex'     : 'none';
    document.getElementById('view-lapsim').style.display     = view === 'lapsim'     ? 'flex'     : 'none';
    document.getElementById('view-drivermode').style.display = view === 'drivermode' ? 'flex'     : 'none';
    document.getElementById('view-garage').style.display     = view === 'garage'     ? 'flex'     : 'none';
    document.getElementById('view-strategy').style.display   = view === 'strategy'   ? 'flex'     : 'none';
    document.getElementById('view-academy').style.display    = view === 'academy'    ? 'flex'     : 'none';
    document.getElementById('view-credits').style.display    = view === 'credits'    ? 'block'    : 'none';

    if (view === 'track') {
      const trackKey = document.getElementById('trackSelect').value;
      drawTrack('trackCanvas', trackKey);
      renderTrackInfo(trackKey);
      renderCornerTable(trackKey);
    }
    if (view === 'lapsim') initLapSimView();
    if (view === 'drivermode') {
      const trackKey = document.getElementById('trackSelect').value;
      if (typeof initDriverMode === 'function') initDriverMode('dmCanvas', trackKey);
    }
    if (view === 'garage') {
      if (typeof initGarageMode === 'function') initGarageMode();
    }
    if (view === 'strategy') {
      if (typeof initStrategyView === 'function') initStrategyView();
    }
    if (view === 'academy') {
      if (typeof initAcademyView === 'function') initAcademyView();
    }
  });
});

function renderCornerTable(trackKey) {
  const el = document.getElementById('cornerTable');
  if (!el) return;
  const t = TRACK_DATA[trackKey];
  if (!t) return;
  const spd = t.speedProfile || [];
  el.innerHTML = (t.cornerMarkers || []).map((cm, i) => {
    const speed = spd[Math.floor(cm.t * spd.length)] || '—';
    const isDRS = (t.drs || []).some(z => cm.t >= z.s && cm.t <= z.e);
    const isBrake = (t.braking || []).some(z => cm.t >= z.s && cm.t <= z.e);
    return `
    <div class="corner-row">
      <span class="cr-num">${cm.num}</span>
      <span class="cr-name">${cm.name}</span>
      <span class="cr-speed">${speed} km/h</span>
      ${isDRS ? '<span class="cr-badge drs-badge">DRS</span>' : ''}
      ${isBrake ? '<span class="cr-badge brake-badge">BRAKE</span>' : ''}
    </div>`;
  }).join('');
}

// ── Track selector ────────────────────────────────────────────────────────────
document.getElementById('trackSelect').addEventListener('change', () => {
  const trackKey = document.getElementById('trackSelect').value;
  updateSummary();
  runSimulation();
  const activeView = document.querySelector('.content-tab.active')?.dataset.view;
  if (activeView === 'track') {
    drawTrack('trackCanvas', trackKey);
    renderTrackInfo(trackKey);
    renderCornerTable(trackKey);
  }
  if (activeView === 'drivermode') {
    if (typeof stopDriverMode === 'function') stopDriverMode();
    if (typeof initDriverMode === 'function') initDriverMode('dmCanvas', trackKey);
  }
  if (activeView === 'strategy') {
    if (typeof initStrategyView === 'function') initStrategyView();
  }
});

// ── Run Simulation ────────────────────────────────────────────────────────────
function runSimulation() {
  const m = computeMetrics();
  const log = document.getElementById('simLog');
  log.innerHTML = '';

  const notes = [];

  // Aero balance
  if (m.balanceScore > 60)
    notes.push({ type:'warn', msg:'Understeer tendency — reduce rear wing angle or increase front wing to balance.' });
  else if (m.balanceScore < 38)
    notes.push({ type:'warn', msg:'Oversteer risk — increase rear downforce or soften front ARB.' });
  else
    notes.push({ type:'good', msg:'Aerodynamic balance is neutral — good for consistent cornering.' });

  // Track-specific aero advice
  const track = TRACKS[document.getElementById('trackSelect').value];
  if (track.type === 'low-df' && m.dfScore > 65)
    notes.push({ type:'tip', msg:`${track.name} is a low-downforce circuit — consider reducing wing angles for higher straight-line speed.` });
  if (track.type === 'high-df' && m.dfScore < 55)
    notes.push({ type:'tip', msg:`${track.name} is a high-downforce circuit — more wing and diffuser angle will benefit cornering.` });

  // Tyre pressure
  const pressureDev = Math.abs(setup.pressureFL - 24) + Math.abs(setup.pressureRL - 22);
  if (pressureDev > 3)
    notes.push({ type:'warn', msg:'Tyre pressures are off optimal — this will cost grip and increase wear.' });
  else
    notes.push({ type:'good', msg:'Tyre pressures are within optimal window.' });

  // ERS
  if (setup.mgukDeploy > 90)
    notes.push({ type:'warn', msg:'MGU-K deploy is very high — monitor battery charge over a race stint.' });
  else if (setup.mgukDeploy < 50)
    notes.push({ type:'info', msg:'Conservative MGU-K deploy — consider increasing for qualifying pace.' });

  // Fuel
  if (setup.fuelLoad > 100)
    notes.push({ type:'warn', msg:'Heavy fuel load adds significant mass — lap time penalty is substantial.' });
  else if (setup.fuelLoad < 30)
    notes.push({ type:'tip', msg:'Low fuel load — ideal for qualifying. Ensure you have enough for the stint if racing.' });

  // Brake bias
  if (setup.brakeBias > 62)
    notes.push({ type:'warn', msg:'Brake bias very front-heavy — risk of front flat spots under heavy braking.' });
  else if (setup.brakeBias < 50)
    notes.push({ type:'warn', msg:'Rearward brake bias may cause rear locking. Increase front bias for stability.' });
  else
    notes.push({ type:'good', msg:`Brake bias ${setup.brakeBias}% front is balanced for this setup.` });

  // Ride height
  if (setup.frontRideHeight < 25)
    notes.push({ type:'warn', msg:'Very low front ride height — risk of bottoming and plank wear over kerbs.' });

  // Suspension
  if (setup.frontSpring > 350 || setup.rearSpring > 350)
    notes.push({ type:'tip', msg:'Very stiff springs will reduce mechanical grip — consider softening for bumpy circuits.' });

  // Lap time
  notes.push({
    type: m.delta <= 0 ? 'good' : 'info',
    msg: `Estimated lap time: ${formatLap(m.lapTime)} (${m.delta >= 0 ? '+' : ''}${m.delta.toFixed(3)}s vs baseline). Top speed: ${m.topSpeed} km/h.`,
  });

  notes.push({ type:'info', msg:`Projected tyre life: ${m.tyreLife} laps on ${setup.compound}. Optimal pit window: lap ${m.tyreLife}.` });

  notes.forEach(n => {
    const div = document.createElement('div');
    div.className = 'log-line ' + n.type;
    div.textContent = n.msg;
    log.appendChild(div);
  });
}

// ── Reset ─────────────────────────────────────────────────────────────────────
function resetSetup() {
  Object.assign(setup, JSON.parse(JSON.stringify(DEFAULT_SETUP)));
  document.querySelectorAll('.slider[data-key]').forEach(s => {
    const k = s.dataset.key;
    if (setup[k] !== undefined) {
      s.value = setup[k];
      document.getElementById('val-' + k).textContent = setup[k];
    }
  });
  document.querySelectorAll('.select[data-key]').forEach(s => {
    s.value = setup[s.dataset.key];
  });
  document.getElementById('drsEnabled').checked = setup.drsEnabled;
  selectCompound(document.querySelector('[data-compound="C4"]'));
  updateSummary();
  runSimulation();
}

// ── Load preset ───────────────────────────────────────────────────────────────
const PRESETS = {
  monza: { frontWingAngle:2, rearWingAngle:3, diffuserAngle:12, fuelLoad:55, mgukDeploy:90, brakeBias:56, frontSpring:200, rearSpring:250, compound:'C3', drsEnabled:true },
  monaco: { frontWingAngle:12, rearWingAngle:14, diffuserAngle:26, fuelLoad:80, mgukDeploy:60, brakeBias:59, frontSpring:120, rearSpring:150, compound:'C5', drsEnabled:false },
  singapore: { frontWingAngle:11, rearWingAngle:13, diffuserAngle:24, fuelLoad:78, mgukDeploy:65, brakeBias:58, frontSpring:130, rearSpring:160, compound:'C4', drsEnabled:true },
};

function loadPreset() {
  const trackKey = document.getElementById('trackSelect').value;
  const preset = PRESETS[trackKey];
  if (!preset) {
    const log = document.getElementById('simLog');
    const div = document.createElement('div');
    div.className = 'log-line info';
    div.textContent = `No specific preset for ${TRACKS[trackKey].name} — showing current setup.`;
    log.insertBefore(div, log.firstChild);
    return;
  }
  Object.assign(setup, preset);
  document.querySelectorAll('.slider[data-key]').forEach(s => {
    const k = s.dataset.key;
    if (setup[k] !== undefined) {
      s.value = setup[k];
      document.getElementById('val-' + k).textContent = setup[k];
    }
  });
  if (preset.compound) {
    const btn = document.querySelector(`[data-compound="${preset.compound}"]`);
    if (btn) selectCompound(btn);
  }
  if (preset.drsEnabled !== undefined) {
    document.getElementById('drsEnabled').checked = preset.drsEnabled;
    setup.drsEnabled = preset.drsEnabled;
  }
  updateSummary();
  runSimulation();
}

// ── Boot ──────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  initCharts();
  runSimulation();
  if (typeof renderF1School === 'function') renderF1School();
  broadcastStateChange();

  // Init audio on first user gesture (browser requirement)
  const initOnce = () => {
    if (typeof initAudio === 'function') initAudio();
    document.removeEventListener('click', initOnce);
    document.removeEventListener('keydown', initOnce);
  };
  document.addEventListener('click',   initOnce);
  document.addEventListener('keydown', initOnce);
});

// ── Lap Simulation ────────────────────────────────────────────────────────────
let selectedDriverIdx = 0;

// ── Unified session state broadcast ──────────────────────────────────────────
function getSelectedDriver() {
  return DRIVER_GRID[selectedDriverIdx] || DRIVER_GRID[0];
}
function broadcastStateChange() {
  updateSessionBanner();
  document.dispatchEvent(new CustomEvent('f1StateChanged', {
    detail: { driver: getSelectedDriver(), setup, trackKey: document.getElementById('trackSelect')?.value || 'monza' }
  }));
}

// ── F1 Academy ────────────────────────────────────────────────────────────────
const ACADEMY_CONCEPTS = [
  {
    id: 'frontWing', category: 'aero', icon: '🛩️',
    title: 'Front Wing',
    tagline: "The car's airflow conductor — generates front grip and feeds clean air to the floor",
    stripeColor: '#e10600',
    bars: [{ label: 'Downforce', value: 70, color: '#e10600' }, { label: 'Drag', value: 55, color: '#ff8c00' }, { label: 'Sensitivity', value: 80, color: '#a855f7' }],
    teams: [{ name: 'McLaren', color: '#FF8000', text: '#000' }, { name: 'Red Bull', color: '#3671C6', text: '#fff' }],
    setupPanel: 'aero',
    howItWorks: ['5-element flap structure creates downforce via pressure differential', 'Outwash vanes push tyre wake away from the car body', 'Endplates manage airflow around the front tyres', 'Cascade winglets condition air toward the floor edges', 'Adjusting angle changes balance: more angle = more grip but more drag'],
    teamPhilosophy: ['McLaren: Maximum outwash, complex endplate geometry', 'Red Bull: High-energy floor feed, curved flap transition', 'Ferrari: Strong central load, less outwash focus', 'Mercedes: Balanced approach, efficient trailing edge'],
    dts: '"The front wing is the car\'s handshake with the air. Get it wrong and the whole car suffers." — F1 aerodynamicist'
  },
  {
    id: 'rearWing', category: 'aero', icon: '🦅',
    title: 'Rear Wing',
    tagline: 'Main rear downforce source — the constant battle between grip and drag',
    stripeColor: '#e10600',
    bars: [{ label: 'Downforce', value: 85, color: '#e10600' }, { label: 'Drag', value: 75, color: '#ff8c00' }, { label: 'DRS Gain', value: 65, color: '#00d66b' }],
    teams: [{ name: 'All Teams', color: '#7a7a90', text: '#fff' }],
    setupPanel: 'aero',
    howItWorks: ['Dual-element design: main plane + upper flap', 'Spoon-shaped centre reduces drag vs square profile', 'Wide endplate cutouts reduce tip vortex drag', 'DRS opens the upper flap, reducing drag by ~10-12km/h', 'Beam wing below energises diffuser airflow'],
    teamPhilosophy: ['Low drag tracks (Monza): flat angle, maximum DRS gain', 'High downforce tracks (Monaco): steep angle, maximum grip', 'Red Bull: advanced DRS activation geometry', 'Mercedes: tight packaging between wing and engine cover'],
    dts: '"At Monza, teams run so little rear wing the car barely has rear downforce. It\'s knife-edge." — Toto Wolff'
  },
  {
    id: 'floor', category: 'aero', icon: '🏔️',
    title: 'Floor & Ground Effect',
    tagline: 'The biggest downforce source on a modern F1 car — the invisible magic underneath',
    stripeColor: '#a855f7',
    bars: [{ label: 'Downforce', value: 95, color: '#a855f7' }, { label: 'Sensitivity', value: 90, color: '#ff8c00' }, { label: 'Drag', value: 20, color: '#ff8c00' }],
    teams: [{ name: 'Red Bull', color: '#3671C6', text: '#fff' }, { name: 'McLaren', color: '#FF8000', text: '#000' }],
    setupPanel: 'aero',
    howItWorks: ['Venturi tunnels accelerate air under the car, creating low pressure', 'Floor fences create vortices that seal the tunnels from dirty air', 'Vortex generators maintain attached airflow during yaw and roll', 'Ride height critically affects tunnel efficiency — lower = more downforce', 'Floor edge winglets manage tyre wake and improve sealing'],
    teamPhilosophy: ['Red Bull 2022-24: High-rake concept, powerful tunnel entry', 'McLaren 2024: Complex edge wing geometry, aggressive sealing vortices', 'Ferrari: Wide floor philosophy, different tunnel shaping', 'Mercedes: Low-rake, relying on clean underbody flow'],
    dts: '"Ground effect gives downforce for almost no drag penalty. That\'s why teams spend 60% of CFD time on the floor." — Adrian Newey'
  },
  {
    id: 'diffuser', category: 'aero', icon: '🔥',
    title: 'Diffuser',
    tagline: 'Expands air from under the car — supercharging rear downforce and traction',
    stripeColor: '#ff8c00',
    bars: [{ label: 'Downforce', value: 80, color: '#ff8c00' }, { label: 'Traction', value: 75, color: '#00d66b' }, { label: 'Drag', value: 15, color: '#ff8c00' }],
    teams: [{ name: 'Red Bull', color: '#3671C6', text: '#fff' }, { name: 'Ferrari', color: '#E8002D', text: '#fff' }],
    setupPanel: 'aero',
    howItWorks: ['7-vane structure controls how air expands as it exits the floor', 'Higher expansion ratio = more downforce but more pitch sensitive', 'Diffuser fences separate channels to prevent cross-contamination', 'Beam wing above energises stalled diffuser airflow', 'Rear tyre squirt limits diffuser width at edges'],
    teamPhilosophy: ['Red Bull: Tightly packaged, high-expansion ratio', 'Ferrari: Wide diffuser, bathtub sidepod philosophy feeds it well', 'McLaren: Aggressive vane layout, strong beam wing interaction', 'Mercedes: Conservative expansion, high reliability'],
    dts: '"The diffuser is like a jet engine nozzle in reverse — it sucks the car to the road." — Ross Brawn'
  },
  {
    id: 'sidepods', category: 'aero', icon: '💨',
    title: 'Sidepods',
    tagline: 'House the radiators while sculpting airflow to the floor — a packaging masterpiece',
    stripeColor: '#0090ff',
    bars: [{ label: 'Cooling', value: 85, color: '#0090ff' }, { label: 'Drag', value: 50, color: '#ff8c00' }, { label: 'Floor Feed', value: 70, color: '#a855f7' }],
    teams: [{ name: 'Red Bull', color: '#3671C6', text: '#fff' }, { name: 'Mercedes', color: '#27F4D2', text: '#000' }],
    setupPanel: 'engine',
    howItWorks: ['Aggressive undercuts create low-pressure zones that pull air under the pod', 'Coke-bottle taper accelerates airflow toward the rear diffuser', 'Upper shoulder geometry conditions air over the engine cover', 'Cooling inlet size: bigger = more cooling but more drag', 'Turning vanes guide airflow from front wing into sidepod region'],
    teamPhilosophy: ['Red Bull 2022-24: Extreme undercut, minimal sidepod volume', 'Mercedes 2022: Near-zero sidepod concept (revolutionary)', 'Ferrari: Bathtub sidepods, wide inlet', 'McLaren: Smooth taper, outwash-first design'],
    dts: '"When Red Bull showed their radical sidepods everyone in the pitlane went quiet." — Anonymous F1 engineer'
  },
  {
    id: 'suspension', category: 'mech', icon: '🔩',
    title: 'Suspension Geometry',
    tagline: 'Controls tyre contact patch, weight transfer, and mechanical grip',
    stripeColor: '#00d66b',
    bars: [{ label: 'Mech Grip', value: 85, color: '#00d66b' }, { label: 'Tyre Life', value: 70, color: '#ffd700' }, { label: 'Balance', value: 80, color: '#0090ff' }],
    teams: [{ name: 'Red Bull', color: '#3671C6', text: '#fff' }, { name: 'McLaren', color: '#FF8000', text: '#000' }],
    setupPanel: 'suspension',
    howItWorks: ['Double wishbone front and rear — F1 standard since the 1960s', 'Push rod front: better aero packaging, cleaner airflow to floor', 'Pull rod rear: lower centre of gravity, better traction', 'Anti-roll bars connect left/right wheels to manage roll stiffness', 'Camber angle keeps tyre flat in corners for maximum contact area'],
    teamPhilosophy: ["Red Bull/McLaren 2024: Pull rod rear, push rod front (optimal)", 'Anti-dive geometry prevents nose dive under heavy braking', 'Camber tuning: maximum negative = best cornering grip, more tyre wear', 'Toe settings: rear toe-in = stability, front toe-out = agility'],
    dts: '"McLaren\'s 2024 suspension breakthrough gave them 0.3s of mechanical grip nobody else had." — F1 technical analyst'
  },
  {
    id: 'brakes', category: 'mech', icon: '🛑',
    title: 'Brake System',
    tagline: 'Carbon ceramic discs that glow 1000°C — the art of late braking',
    stripeColor: '#e10600',
    bars: [{ label: 'Stopping Power', value: 95, color: '#e10600' }, { label: 'Heat Mgmt', value: 80, color: '#ff8c00' }, { label: 'Balance', value: 75, color: '#0090ff' }],
    teams: [{ name: 'All Teams', color: '#7a7a90', text: '#fff' }],
    setupPanel: 'brakes',
    howItWorks: ['Carbon-carbon disc and pad — withstands 1,000°C+', 'Brake ducts channel cooling air directly to disc faces', 'Brake bias shifts front/rear split — driver adjustable mid-corner', 'ABS is banned — drivers manually modulate brake pressure', 'MGU-K adds regenerative braking effect via energy recovery'],
    teamPhilosophy: ['Monaco/Singapore: Large brake ducts, high thermal load', 'Monza/Baku: Tiny brake ducts, very few braking zones', 'Brake bias 57% front typical, moved forward = more rear stability', 'Carbon brakes only work above 400°C — warming up lap is critical'],
    dts: '"An F1 car brakes from 300km/h to standstill in under 4 seconds. The driver feels 5g deceleration." — F1 commentary'
  },
  {
    id: 'powerUnit', category: 'power', icon: '⚡',
    title: 'Hybrid Power Unit',
    tagline: '1000+ horsepower from 1.6 litres — the most advanced hybrid ever built',
    stripeColor: '#ffd700',
    bars: [{ label: 'ICE Power', value: 80, color: '#ff8c00' }, { label: 'ERS Power', value: 70, color: '#ffd700' }, { label: 'Efficiency', value: 90, color: '#00d66b' }],
    teams: [{ name: 'Mercedes', color: '#27F4D2', text: '#000' }, { name: 'Honda', color: '#3671C6', text: '#fff' }, { name: 'Ferrari', color: '#E8002D', text: '#fff' }],
    setupPanel: 'engine',
    howItWorks: ['1.6L V6 turbocharged ICE produces ~700+ horsepower', 'MGU-K: harvests braking energy, deploys up to 160kW on straights', 'MGU-H: recovers exhaust heat, spools turbocharger instantly', 'Energy Store: 4MJ battery, deployed over ~33 seconds per lap', 'Higher engine modes: more power but more fuel and heat stress'],
    teamPhilosophy: ['Mercedes 2014-20: Dominant due to best thermal efficiency in history', 'Honda/Red Bull 2021-24: Rapid catch-up, performance leader by 2023', 'Ferrari: Strong peak power, historically reliability concerns', 'Engine mode strategy: conserve in race, unleash in key moments'],
    dts: '"The F1 hybrid PU is 50% thermally efficient. A road car manages 25%. It is the most efficient combustion engine ever made." — Mercedes AMG HPP'
  },
  {
    id: 'drs', category: 'aero', icon: '🚀',
    title: 'DRS System',
    tagline: 'Opens the rear wing to gain 10-15km/h — the overtaking enabler since 2011',
    stripeColor: '#00d66b',
    bars: [{ label: 'Speed Gain', value: 80, color: '#00d66b' }, { label: 'Drag Reduction', value: 70, color: '#0090ff' }, { label: 'Overtake %', value: 85, color: '#ffd700' }],
    teams: [{ name: 'All Teams', color: '#7a7a90', text: '#fff' }],
    setupPanel: 'aero',
    howItWorks: ['Activates when gap to car ahead is ≤1 second in detection zone', 'Opens rear wing upper flap ~50mm, reducing drag by ~5%', 'Adds approximately 10-15km/h on typical DRS straights', 'Driver activates with steering wheel button after detection point', 'Cannot be used in wet conditions or the first 2 laps of a race'],
    teamPhilosophy: ['DRS gap (flap opening size) is set before each race weekend', 'More DRS gap = more straight-line speed, less overall downforce', 'Tracks with multiple DRS zones (Baku, Monza) reward low-drag setups', 'Teams tune rear wing stall for maximum DRS effect'],
    dts: '"DRS was introduced in 2011 to improve overtaking. It changed F1 strategy forever and made Baku the most chaotic race on the calendar." — F1 commentator'
  },
  {
    id: 'tyres', category: 'strategy', icon: '🏎️',
    title: 'Tyre Compounds',
    tagline: 'Five compounds, different grip-life tradeoffs — the chess pieces of F1 strategy',
    stripeColor: '#ffd700',
    bars: [{ label: 'Soft Grip', value: 95, color: '#ff2828' }, { label: 'Hard Life', value: 90, color: '#d0d0d0' }, { label: 'Med Balance', value: 80, color: '#ffd700' }],
    teams: [{ name: 'Pirelli', color: '#ffd700', text: '#111' }],
    setupPanel: 'tyres',
    howItWorks: ['C1 (hardest): slowest warming, longest life, lowest peak grip', 'C5 (softest): fastest warming, shortest life, highest peak grip', 'Tyre cliff: sudden grip loss when thermal degradation exceeds recovery', 'Graining: surface rubber tears before heat builds — wrong temp window', 'Ideal window: front 90-100°C, rear 95-110°C'],
    teamPhilosophy: ['Tyre deg determines race strategy — high deg = more stops needed', 'Monaco: softs can last an entire race (no high-speed stress)', 'Bahrain: massive deg from slow corners and abrasive surface', 'Anti-roll bar stiffness directly affects tyre wear rate'],
    dts: '"The tyre is the single biggest variable in F1. Fastest car in the world means nothing without understanding your deg." — Race strategist'
  },
  {
    id: 'pitStop', category: 'strategy', icon: '⏱️',
    title: 'Pit Stops & Undercut',
    tagline: 'Under 2 seconds, 20 crew members — where races are won and lost',
    stripeColor: '#0090ff',
    bars: [{ label: 'Speed', value: 95, color: '#0090ff' }, { label: 'Precision', value: 98, color: '#00d66b' }, { label: 'Strategy', value: 90, color: '#ffd700' }],
    teams: [{ name: 'Red Bull', color: '#3671C6', text: '#fff' }, { name: 'McLaren', color: '#FF8000', text: '#000' }],
    setupPanel: 'tyres',
    howItWorks: ['Average pit stop: 2.4s stationary, ~22-25s total time loss on track', 'Undercut: pit before rival to gain position via clean air + fresh tyres', 'Overcut: extend stint on worn tyres when rival pits first', 'Safety Car: near-zero pit time loss — massive strategic opportunity', 'Use the Strategy Simulator tab to model all pit scenarios'],
    teamPhilosophy: ['Red Bull record: 1.82 seconds — fastest pit stop in F1 history', '2-stop vs 1-stop: 2-stop faster but needs track position gaps', 'Strategy changes instantly — SC, puncture, rival move all force decisions', 'Tyre compound rule: must use at least 2 different compounds in dry race'],
    dts: '"The fastest pit stop in history was 1.82 seconds by Red Bull. In that time, your heart beats twice. All four tyres changed." — F1 statistics'
  },
  {
    id: 'flowVis', category: 'aero', icon: '🌊',
    title: 'Flow Visualisation',
    tagline: 'Fluorescent paint reveals invisible airflow — the aerodynamicist\'s paintbrush',
    stripeColor: '#a855f7',
    bars: [{ label: 'CFD Validation', value: 95, color: '#a855f7' }, { label: 'Wind Tunnel', value: 85, color: '#0090ff' }, { label: 'Track Data', value: 90, color: '#00d66b' }],
    teams: [{ name: 'All Teams', color: '#7a7a90', text: '#fff' }],
    setupPanel: 'aero',
    howItWorks: ['Neon paint applied to car surfaces before on-track running', 'Moving air drags paint, leaving trails that reveal exact flow direction', 'Separation bubbles appear as static paint with no clear direction', 'Teams photograph the car after each run to validate CFD simulations', 'Attachment lines, vortex cores, and wake patterns all become visible'],
    teamPhilosophy: ['Used at every team during testing and development races', 'Most valuable on floor, front wing, sidepods, and diffuser', 'Adrian Newey used flow-vis to validate designs his mind already knew', 'Modern CFD is 95% accurate — flow-vis catches the remaining 5%'],
    dts: '"Adrian Newey didn\'t need flow-vis to know where the air was going. He could see it. The rest of us needed the paint to catch up." — F1 engineer'
  }
];

let _academyActiveId = null;

function initAcademyView() {
  renderAcademyGrid('all');
}

function renderAcademyGrid(filter) {
  const grid = document.getElementById('academyGrid');
  if (!grid) return;
  const concepts = filter === 'all'
    ? ACADEMY_CONCEPTS
    : ACADEMY_CONCEPTS.filter(c => c.category === filter);
  grid.innerHTML = concepts.map(c => renderAcCard(c)).join('');
}

function renderAcCard(c) {
  const teamPills = c.teams.map(t =>
    `<span class="ac-team-pill" style="background:${t.color}22;color:${t.color};border:1px solid ${t.color}44">${t.name}</span>`
  ).join('');
  const bars = c.bars.map(b =>
    `<div class="ac-bar-row"><span class="ac-bar-lbl">${b.label}</span><div class="ac-bar-track"><div class="ac-bar-fill" style="width:${b.value}%;background:${b.color}"></div></div></div>`
  ).join('');
  return `
    <div class="ac-card${_academyActiveId === c.id ? ' ac-active' : ''}" onclick="showAcDetail('${c.id}')">
      <div class="ac-card-stripe" style="background:${c.stripeColor}"></div>
      <div class="ac-card-body">
        <div class="ac-card-header">
          <div class="ac-card-icon">${c.icon}</div>
          <div class="ac-card-meta">
            <div class="ac-card-category">${c.category.toUpperCase()}</div>
            <div class="ac-card-title">${c.title}</div>
          </div>
        </div>
        <div class="ac-card-tagline">${c.tagline}</div>
        <div class="ac-bars">${bars}</div>
        <div class="ac-teams">${teamPills}</div>
        <button class="ac-try-btn" onclick="event.stopPropagation();tryInSetup('${c.setupPanel}')">🎛️ Try in Setup →</button>
      </div>
    </div>`;
}

function showAcDetail(id) {
  _academyActiveId = _academyActiveId === id ? null : id;
  const c = ACADEMY_CONCEPTS.find(x => x.id === id);
  const panel = document.getElementById('academyDetail');
  if (!panel) return;
  if (!c || !_academyActiveId) {
    panel.style.display = 'none';
    renderAcademyGrid(document.querySelector('.af-btn.active')?.dataset.filter || 'all');
    return;
  }
  panel.style.display = 'block';
  const howPoints = c.howItWorks.map(p => `<li>${p}</li>`).join('');
  const teamPoints = c.teamPhilosophy.map(p => `<li>${p}</li>`).join('');
  panel.innerHTML = `
    <div class="adp-header">
      <div class="adp-title">${c.icon} ${c.title}</div>
      <button class="adp-close" onclick="showAcDetail('${id}')">✕ Close</button>
    </div>
    <div class="adp-body">
      <div>
        <div class="adp-section-title">How It Works</div>
        <ul class="adp-points">${howPoints}</ul>
      </div>
      <div>
        <div class="adp-section-title">Team Philosophies</div>
        <ul class="adp-points">${teamPoints}</ul>
      </div>
      <div class="adp-dts">
        <div class="adp-dts-lbl">📻 Engineer's Insight</div>
        <div class="adp-dts-text">${c.dts}</div>
      </div>
    </div>`;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  renderAcademyGrid(document.querySelector('.af-btn.active')?.dataset.filter || 'all');
}

function filterAcademy(filter, btn) {
  document.querySelectorAll('.af-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  _academyActiveId = null;
  const detail = document.getElementById('academyDetail');
  if (detail) detail.style.display = 'none';
  renderAcademyGrid(filter);
}

function tryInSetup(panelName) {
  document.querySelector('[data-view="setup"]').click();
  setTimeout(() => {
    const tab = document.querySelector('.tab[data-tab="' + panelName + '"]');
    if (tab) tab.click();
  }, 100);
}

function updateSessionBanner() {
  const driver = getSelectedDriver();
  const el = document.getElementById('sessionBanner');
  if (!el || !driver) return;
  const compound = setup.compound || 'C3';
  const compoundColors = { C1:'#ccc', C2:'#ccc', C3:'#ccc', C4:'#ffe066', C5:'#e8182a', Inter:'#22bb55' };
  el.innerHTML = `
    <div class="sb-driver" style="border-left: 4px solid ${driver.color}">
      <span class="sb-num" style="background:${driver.color};color:${driver.accent}">${driver.num}</span>
      <span class="sb-name">${driver.name}</span>
      <span class="sb-team">${driver.team}</span>
    </div>
    <div class="sb-sep">→</div>
    <div class="sb-car">
      <span class="sb-wing">FW ${setup.frontWingAngle || 7}° | RW ${setup.rearWingAngle || 8}°</span>
      <span class="sb-compound" style="background:${compoundColors[compound]};color:${compound==='C5'?'#fff':'#111'}">${compound}</span>
      <span class="sb-engine">Engine M${setup.engineMode || '3'}</span>
    </div>
    <div class="sb-sep">→</div>
    <div class="sb-actions">
      <button class="sb-btn sb-sim" onclick="document.querySelector('[data-view=\\'lapsim\\']').click()">🏁 Simulate</button>
      <button class="sb-btn sb-drive" onclick="document.querySelector('[data-view=\\'drivermode\\']').click()">🎮 Drive</button>
    </div>
  `;
}
let stintLapChart = null;
let stintGripChart = null;

function initLapSimView() {
  renderDriverGrid();
  updateSimLapInfo();
  if (!stintLapChart) initStintCharts();
}

function renderDriverGrid() {
  const el = document.getElementById('driverGrid');
  if (!el) return;
  el.innerHTML = DRIVER_GRID.map((d, i) => `
    <div class="driver-card-mini ${i === selectedDriverIdx ? 'selected' : ''}" onclick="selectDriver(${i})">
      <div class="dcm-num" style="background:${d.color};color:${d.accent}">${d.num}</div>
      <div class="dcm-info">
        <div class="dcm-name">${d.name}</div>
        <div class="dcm-team">${d.team}</div>
      </div>
      ${i === selectedDriverIdx ? '<span class="dcm-check">✓</span>' : ''}
    </div>`).join('');
}

function selectDriver(idx) {
  selectedDriverIdx = idx;
  renderDriverGrid();
  broadcastStateChange();
}

function updateSimLapInfo() {
  const trackKey = document.getElementById('trackSelect').value;
  const tc = TRACK_CHARS[trackKey];
  if (!tc) return;
  const trackName = TRACK_DATA[trackKey]?.name || trackKey;
  document.getElementById('simTrackName').textContent = trackName;
  document.getElementById('simPole').textContent = fmtLap(tc.pole);
  document.getElementById('simLapRec').textContent = `${fmtLap(tc.lapRec.t)} — ${tc.lapRec.d} (${tc.lapRec.y})`;
}

// Animated sector-by-sector qualifying lap reveal
function startLapSimulation() {
  const btn = document.getElementById('btnSimulateLap');
  btn.disabled = true;
  document.getElementById('simBtnText').textContent = '⏱ FLYING LAP IN PROGRESS...';

  const trackKey = document.getElementById('trackSelect').value;
  const tc = TRACK_CHARS[trackKey];
  // Qualifying lap: low fuel (28kg) + fresh tyres (1.0 grip) — matches computeGridResult conditions
  const fuel = 28;
  const compound = document.getElementById('stintCompound')?.value || setup.compound;
  const grip = 1.0; // fresh rubber, qualifying conditions

  // Reset sector boxes
  ['s1','s2','s3'].forEach(s => {
    const box = document.getElementById('sbox-' + s);
    box.className = 'sector-box';
    document.getElementById('stime-' + s).textContent = '--:--.---';
    document.getElementById('sdelta-' + s).textContent = '';
  });
  document.getElementById('lapTimeBig').textContent = '--:---.---';
  document.getElementById('lapTimeBig').className = 'lap-time-big';
  document.getElementById('lapClock').textContent = 'P --';
  document.getElementById('lapDeltaPole').textContent = 'vs POLE';
  document.getElementById('lapDeltaPole').className = 'lap-delta-vs-pole';

  // Countdown then reveal sectors
  const driver = DRIVER_GRID[selectedDriverIdx];
  let countdown = 3;
  document.getElementById('simBtnText').textContent = `🔴 OUT LAP — ${driver.short} ON A FLYER`;

  const [s1t, s2t, s3t] = computeSectorTimes(setup, trackKey, fuel, grip);
  const lapTime = s1t + s2t + s3t;
  const s1Base = tc.pole * tc.s1;
  const s2Base = tc.pole * tc.s2;
  const s3Base = tc.pole * tc.s3;

  // Animate: S1 after 1.2s, S2 after 2.4s, S3 after 3.6s, final after 4.2s
  setTimeout(() => revealSector(0, s1t, s1Base, false), 1200);
  setTimeout(() => revealSector(1, s2t, s2Base, false), 2500);
  setTimeout(() => revealSector(2, s3t, s3Base, false), 3900);
  setTimeout(() => revealFinalLap(lapTime, trackKey, driver), 4800);
}

function revealSector(idx, time, baseTime, isFirst) {
  const key = ['s1','s2','s3'][idx];
  const box = document.getElementById('sbox-' + key);
  const delta = time - baseTime;
  let colour;
  if (delta < -0.05) colour = 'purple';
  else if (delta < 0.1) colour = 'green';
  else if (delta < 0.4) colour = 'yellow';
  else colour = 'red';

  box.className = 'sector-box ' + colour;
  document.getElementById('stime-' + key).textContent = fmtLap(time).replace('0:', '').replace('1:', '1m ');
  document.getElementById('sdelta-' + key).textContent = (delta >= 0 ? '+' : '') + delta.toFixed(3) + 's vs ideal';

  // Audio feedback
  if (typeof playPurpleBeep === 'function' && colour === 'purple') playPurpleBeep();
  else if (typeof playSectorBeep === 'function') playSectorBeep();
}

function revealFinalLap(lapTime, trackKey, driver) {
  const tc = TRACK_CHARS[trackKey];
  const delta = lapTime - tc.pole;
  let colour = delta < 0 ? 'purple' : delta < 0.3 ? 'green' : delta < 1.0 ? 'yellow' : '';

  document.getElementById('lapTimeBig').textContent = fmtLap(lapTime);
  document.getElementById('lapTimeBig').className = 'lap-time-big ' + colour;

  const deltaEl = document.getElementById('lapDeltaPole');
  deltaEl.textContent = fmtDelta(delta) + ' vs POLE';
  deltaEl.className = 'lap-delta-vs-pole ' + (delta < 0 ? 'faster' : 'slower');

  // Grid result
  const { results, pos } = computeGridResult(setup, trackKey);
  document.getElementById('lapClock').textContent = `P ${pos}`;

  renderTimingTower(results, driver);

  // Radio messages — pass position and gap-to-neighbours for context
  const stintData = projectStint(setup, trackKey, setup.compound, setup.fuelLoad, 5);
  const gapAhead  = pos > 1 ? results[pos-2].time - results[pos-1].time : null;
  const gapBehind = pos < results.length ? results[pos].time - results[pos-1].time : null;
  const msgs = generateRadioMessages(setup, trackKey, lapTime, stintData, pos, gapAhead, gapBehind);
  renderRadioMessages(msgs, driver);

  // Re-enable button
  const btn = document.getElementById('btnSimulateLap');
  btn.disabled = false;
  document.getElementById('simBtnText').textContent = '▶ SIMULATE AGAIN';

  // Auto-run stint
  runStintSim();
}

function renderTimingTower(results, driver) {
  const el = document.getElementById('timingTower');
  const poleTime = results[0].time;
  el.innerHTML = results.map((r, i) => {
    const pos = i + 1;
    const isYou = r.short === 'YOU';
    const delta = pos === 1 ? '' : fmtDelta(r.time - poleTime);
    const posClass = pos === 1 ? 'p1' : pos === 2 ? 'p2' : pos === 3 ? 'p3' : '';
    const numStyle = isYou
      ? 'background:#ffd700;color:#000'
      : `background:${r.color};color:${r.accent}`;
    return `
    <div class="tower-row ${isYou ? 'you' : ''}">
      <span class="tower-pos ${posClass}">${pos}</span>
      <span class="tower-num" style="${numStyle}">${isYou ? '🏁' : r.num}</span>
      <span class="tower-name">${isYou ? `<strong>${driver.name} (You)</strong>` : r.name}</span>
      <span class="tower-team">${r.team}</span>
      <span class="tower-time">${fmtLap(r.time)}</span>
      <span class="tower-delta ${isYou ? '' : 'pos'}">${pos === 1 ? 'POLE 💜' : delta}</span>
    </div>`;
  }).join('');
}

// Phase labels shown in the radio panel
const RADIO_PHASE_LABELS = {
  start:    'LAP START',
  sector:   'SECTOR 1',
  battle:   'POSITIONS',
  strategy: 'STRATEGY',
  summary:  'LAP TIME',
};

function renderRadioMessages(msgs, driver) {
  const el = document.getElementById('radioMessages');
  const live = document.getElementById('radioLive');
  live.textContent = '● LIVE';
  el.innerHTML = '';   // clear old messages

  msgs.forEach((m, i) => {
    const delay = m.delay ?? i * 4000;
    // Append message to panel at the right moment
    setTimeout(() => {
      const label = RADIO_PHASE_LABELS[m.phase] || 'RADIO';
      const div = document.createElement('div');
      div.className = 'radio-msg live';
      div.innerHTML = `<span class="radio-role">${label} · ENG→${driver.short}</span> ${m.text}`;
      el.appendChild(div);
      // Scroll to latest
      el.scrollTop = el.scrollHeight;
      // Speak
      if (typeof speakRadio === 'function') speakRadio(m.text, 'engineer');
    }, delay);
  });

  // Turn off LIVE indicator after last message + 3s
  const lastDelay = Math.max(...msgs.map(m => m.delay ?? 0));
  setTimeout(() => { live.textContent = ''; }, lastDelay + 3000);
}

// ── Stint charts ──────────────────────────────────────────────────────────────
function initStintCharts() {
  const gridColor = 'rgba(58,58,72,0.6)';
  const tickColor = '#7a7a90';

  stintLapChart = new Chart(document.getElementById('stintLapChart'), {
    type: 'line',
    data: { labels: [], datasets: [{
      label: 'Lap Time', data: [],
      borderColor: '#e10600', borderWidth: 2.5,
      pointRadius: 2, backgroundColor: 'rgba(225,6,0,0.06)',
      fill: true, tension: 0.3,
    },{
      label: 'Pit window', data: [],
      borderColor: '#00d66b', borderWidth: 0,
      backgroundColor: 'rgba(0,214,107,0.08)',
      fill: true, pointRadius: 0,
    }]},
    options: {
      responsive: true, maintainAspectRatio: true, animation: { duration:300 },
      plugins: { legend: { labels: { color: tickColor, font: { size:10 }, boxWidth:12 } } },
      scales: {
        x: { grid:{color:gridColor}, ticks:{color:tickColor,font:{size:10}}, title:{display:true,text:'Lap',color:tickColor,font:{size:10}} },
        y: { grid:{color:gridColor}, ticks:{color:tickColor,font:{size:10}},
             title:{display:true,text:'Lap Time (s)',color:tickColor,font:{size:10}} },
      },
    },
  });

  stintGripChart = new Chart(document.getElementById('stintGripChart'), {
    type: 'line',
    data: { labels: [], datasets: [
      { label:'Tyre Grip %', data:[], borderColor:'#ff8c00', borderWidth:2, pointRadius:0, yAxisID:'y', tension:0.3 },
      { label:'Fuel (kg)',   data:[], borderColor:'#0090ff', borderWidth:2, pointRadius:0, yAxisID:'y1', tension:0.3 },
    ]},
    options: {
      responsive: true, maintainAspectRatio: true, animation:{duration:300},
      plugins:{ legend:{ labels:{color:tickColor,font:{size:10},boxWidth:12} } },
      scales: {
        x:  { grid:{color:gridColor}, ticks:{color:tickColor,font:{size:10}} },
        y:  { grid:{color:gridColor}, ticks:{color:tickColor,font:{size:10}}, min:50, max:105, title:{display:true,text:'Grip %',color:tickColor,font:{size:10}} },
        y1: { position:'right', grid:{display:false}, ticks:{color:tickColor,font:{size:10}}, title:{display:true,text:'Fuel kg',color:tickColor,font:{size:10}} },
      },
    },
  });
}

function runStintSim() {
  const trackKey  = document.getElementById('trackSelect').value;
  const compound  = document.getElementById('stintCompound')?.value || 'C4';
  const lapCount  = parseInt(document.getElementById('stintLaps')?.value || 30);
  const startFuel = parseFloat(document.getElementById('stintFuel')?.value || 70);

  if (!stintLapChart) initStintCharts();

  const data = projectStint(setup, trackKey, compound, startFuel, lapCount);
  const labels = data.map(d => d.lap);
  const times  = data.map(d => parseFloat(d.lapTime.toFixed(3)));
  const grips  = data.map(d => parseFloat((d.grip * 100).toFixed(1)));
  const fuels  = data.map(d => parseFloat(d.fuel.toFixed(1)));

  // Pit window = last 4 laps before cliff or max grip drop > 5%
  const cliffLap = data.findIndex(d => d.isCliff);
  const pitStart = cliffLap > 3 ? cliffLap - 2 : lapCount - 4;
  const pitData  = data.map((d, i) => (i >= pitStart && i <= pitStart + 3) ? d.lapTime : null);

  stintLapChart.data.labels = labels;
  stintLapChart.data.datasets[0].data = times;
  stintLapChart.data.datasets[1].data = pitData;
  stintLapChart.update();

  stintGripChart.data.labels = labels;
  stintGripChart.data.datasets[0].data = grips;
  stintGripChart.data.datasets[1].data = fuels;
  stintGripChart.update();

  // Pit window info
  const pwEl = document.getElementById('pitWindowInfo');
  const pitLap = pitStart + 1;
  const bestLap = data.reduce((b, d) => d.lapTime < b.lapTime ? d : b, data[0]);
  pwEl.className = 'pit-window-info show';
  pwEl.innerHTML = `
    🟢 <strong>Optimal pit window: Lap ${pitLap}–${pitLap + 3}</strong> &nbsp;|&nbsp;
    ⚡ Fastest lap in stint: <strong>${fmtLap(bestLap.lapTime)}</strong> (Lap ${bestLap.lap}) &nbsp;|&nbsp;
    📉 Tyre life: <strong>${TYRE_MODEL[compound]?.maxLife || '?'} laps max</strong> on ${compound} &nbsp;|&nbsp;
    💜 ${cliffLap > 0 ? `Cliff expected at lap <strong>${cliffLap + 1}</strong>` : 'No cliff in this stint'}
  `;
}
