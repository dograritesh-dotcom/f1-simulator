'use strict';

// ── 2024 F1 Driver Grid (race pace offsets from P1 race pace) ─────────────────
const DRIVER_GRID = [
  { name:'Max Verstappen',   short:'VER', team:'Red Bull Racing',  num:1,  color:'#3671C6', accent:'#fff', raceOffset:0.000 },
  { name:'Lando Norris',     short:'NOR', team:'McLaren',          num:4,  color:'#FF8000', accent:'#000', raceOffset:0.420 },
  { name:'Charles Leclerc',  short:'LEC', team:'Ferrari',          num:16, color:'#E8002D', accent:'#fff', raceOffset:0.680 },
  { name:'Carlos Sainz',     short:'SAI', team:'Ferrari',          num:55, color:'#E8002D', accent:'#fff', raceOffset:0.850 },
  { name:'Oscar Piastri',    short:'PIA', team:'McLaren',          num:81, color:'#FF8000', accent:'#000', raceOffset:0.940 },
  { name:'George Russell',   short:'RUS', team:'Mercedes',         num:63, color:'#27F4D2', accent:'#000', raceOffset:1.120 },
  { name:'Lewis Hamilton',   short:'HAM', team:'Mercedes',         num:44, color:'#27F4D2', accent:'#000', raceOffset:1.280 },
  { name:'Fernando Alonso',  short:'ALO', team:'Aston Martin',     num:14, color:'#358C75', accent:'#fff', raceOffset:1.650 },
  { name:'Yuki Tsunoda',     short:'TSU', team:'RB',               num:22, color:'#6692FF', accent:'#fff', raceOffset:2.100 },
  { name:'Nico Hülkenberg',  short:'HUL', team:'Haas',             num:27, color:'#B6BABD', accent:'#000', raceOffset:2.380 },
  { name:'Lance Stroll',     short:'STR', team:'Aston Martin',     num:18, color:'#358C75', accent:'#fff', raceOffset:2.620 },
  { name:'Pierre Gasly',     short:'GAS', team:'Alpine',           num:10, color:'#FF87BC', accent:'#000', raceOffset:2.850 },
  { name:'Kevin Magnussen',  short:'MAG', team:'Haas',             num:20, color:'#B6BABD', accent:'#000', raceOffset:3.080 },
  { name:'Esteban Ocon',     short:'OCO', team:'Alpine',           num:31, color:'#FF87BC', accent:'#000', raceOffset:3.240 },
  { name:'Alexander Albon',  short:'ALB', team:'Williams',         num:23, color:'#37BEDD', accent:'#000', raceOffset:3.550 },
  { name:'Valtteri Bottas',  short:'BOT', team:'Kick Sauber',      num:77, color:'#52E252', accent:'#000', raceOffset:3.920 },
  { name:'Zhou Guanyu',      short:'ZHO', team:'Kick Sauber',      num:24, color:'#52E252', accent:'#000', raceOffset:4.280 },
  { name:'Logan Sargeant',   short:'SAR', team:'Williams',         num:2,  color:'#37BEDD', accent:'#000', raceOffset:4.750 },
];

// ── Track physics characteristics ─────────────────────────────────────────────
// s1/s2/s3: fraction of pole lap time per sector
// s_sf: "straight fraction" per sector (0=all corners, 1=all straight)
// idealDf/idealDrag: optimal setup scores for this track (0-100)
// racePace: P1 race pace (slower than pole, realistic benchmark for a well-tuned car)
const TRACK_CHARS = {
  monza:       { s1:0.31, s2:0.36, s3:0.33, s1sf:0.78, s2sf:0.28, s3sf:0.62, idealDf:26, idealDrag:30, racePace:82.4,  pole:79.500, lapRec:{t:79.477, d:'Räikkönen',  y:2018} },
  monaco:      { s1:0.38, s2:0.30, s3:0.32, s1sf:0.10, s2sf:0.08, s3sf:0.12, idealDf:90, idealDrag:75, racePace:75.8,  pole:71.365, lapRec:{t:71.382, d:'Leclerc',    y:2024} },
  silverstone: { s1:0.33, s2:0.35, s3:0.32, s1sf:0.45, s2sf:0.40, s3sf:0.50, idealDf:58, idealDrag:50, racePace:91.2,  pole:88.461, lapRec:{t:87.097, d:'Hamilton',   y:2020} },
  spa:         { s1:0.30, s2:0.38, s3:0.32, s1sf:0.55, s2sf:0.35, s3sf:0.60, idealDf:50, idealDrag:45, racePace:107.8, pole:104.701,lapRec:{t:103.003,d:'Bottas',     y:2018} },
  suzuka:      { s1:0.34, s2:0.36, s3:0.30, s1sf:0.40, s2sf:0.30, s3sf:0.55, idealDf:62, idealDrag:52, racePace:94.8,  pole:91.567, lapRec:{t:90.983, d:'Hamilton',   y:2019} },
  singapore:   { s1:0.35, s2:0.33, s3:0.32, s1sf:0.08, s2sf:0.10, s3sf:0.10, idealDf:86, idealDrag:70, racePace:105.2, pole:101.905,lapRec:{t:99.411, d:'Sainz',      y:2023} },
  hungaroring: { s1:0.33, s2:0.35, s3:0.32, s1sf:0.12, s2sf:0.15, s3sf:0.18, idealDf:82, idealDrag:68, racePace:80.4,  pole:77.069, lapRec:{t:75.144, d:'Hamilton',   y:2020} },
  bahrain:     { s1:0.32, s2:0.36, s3:0.32, s1sf:0.42, s2sf:0.38, s3sf:0.45, idealDf:60, idealDrag:52, racePace:94.6,  pole:91.779, lapRec:{t:90.558, d:'De la Rosa', y:2005} },
};

// ── Tyre compound models ──────────────────────────────────────────────────────
const TYRE_MODEL = {
  C1:   { maxLife:42, cliffLap:38, peakLap:4, warmLaps:3, gripPeak:0.996, degradeRate:0.0015 },
  C2:   { maxLife:36, cliffLap:32, peakLap:4, warmLaps:3, gripPeak:0.998, degradeRate:0.0020 },
  C3:   { maxLife:29, cliffLap:25, peakLap:3, warmLaps:2, gripPeak:1.000, degradeRate:0.0026 },
  C4:   { maxLife:23, cliffLap:19, peakLap:3, warmLaps:2, gripPeak:1.004, degradeRate:0.0034 },
  C5:   { maxLife:16, cliffLap:13, peakLap:2, warmLaps:1, gripPeak:1.010, degradeRate:0.0052 },
  Inter:{ maxLife:30, cliffLap:26, peakLap:3, warmLaps:2, gripPeak:1.000, degradeRate:0.0024 },
};

// ── Setup value clamper (prevents NaN from out-of-range AI chat values) ───────
function clampSetup(s) {
  return {
    ...s,
    frontWingAngle: Math.max(1, Math.min(15, s.frontWingAngle || 7)),
    rearWingAngle:  Math.max(1, Math.min(15, s.rearWingAngle  || 8)),
    beamWing:       Math.max(1, Math.min(10, s.beamWing       || 5)),
    divePlane:      Math.max(0, Math.min(8,  s.divePlane      || 3)),
    diffuserAngle:  Math.max(10, Math.min(30, s.diffuserAngle || 18)),
    floorRake:      Math.max(-5, Math.min(20, s.floorRake     || 8)),
    frontRideHeight: Math.max(20, Math.min(80, s.frontRideHeight || 35)),
    rearRideHeight:  Math.max(50, Math.min(150, s.rearRideHeight || 90)),
    frontSpring:    Math.max(50, Math.min(400, s.frontSpring   || 180)),
    rearSpring:     Math.max(50, Math.min(400, s.rearSpring    || 220)),
    frontARB:       Math.max(1, Math.min(11, s.frontARB       || 5)),
    rearARB:        Math.max(1, Math.min(11, s.rearARB        || 6)),
    brakeBias:      Math.max(45, Math.min(70, s.brakeBias     || 57)),
    fuelLoad:       Math.max(1, Math.min(110, s.fuelLoad      || 70)),
    engineMode:     ['0','1','2','3','4','5'].includes(String(s.engineMode)) ? String(s.engineMode) : '3',
    mgukDeploy:     Math.max(0, Math.min(100, s.mgukDeploy    || 75)),
    compound:       s.compound || 'C3',
    frontCamber:    Math.max(-40, Math.min(-5, s.frontCamber  || -25)),
    rearCamber:     Math.max(-40, Math.min(-5, s.rearCamber   || -15)),
    diffOnThrottle: Math.max(50, Math.min(100, s.diffOnThrottle || 80)),
    diffOffThrottle:Math.max(50, Math.min(100, s.diffOffThrottle || 60)),
    drsEnabled:     s.drsEnabled !== false,
  };
}

// ── Setup score computation ───────────────────────────────────────────────────
function computeSetupScores(setup) {
  setup = clampSetup(setup);
  const dfScore = Math.min(100, Math.max(0,
    setup.frontWingAngle*4 + setup.rearWingAngle*4 +
    setup.diffuserAngle*1.5 + setup.beamWing*2 - setup.floorRake*0.5 + setup.frontFlap*0.15));
  const dragScore = Math.min(100, Math.max(0,
    setup.frontWingAngle*3.5 + setup.rearWingAngle*4.5 + setup.divePlane*1.5 + setup.beamWing*1.8));
  // Balance = front-vs-rear wing ratio only (diffuser creates symmetric ground effect, not counted)
  const frontDf = setup.frontWingAngle * 4 + (setup.frontFlap || 50) * 0.2;
  const rearDf  = setup.rearWingAngle  * 5 + setup.beamWing * 2.5;
  const balance = Math.min(100, Math.max(0, (frontDf / Math.max(1, frontDf + rearDf)) * 100));
  const mechGrip = Math.min(100, Math.max(0,
    100 - Math.abs(setup.frontSpring - 180)*0.05
        - Math.abs(setup.rearSpring  - 220)*0.04
        - Math.abs(setup.frontARB - 5)*1.5
        - Math.abs(setup.rearARB  - 6)*1.2));
  const brakeScore = Math.min(100, Math.max(0,
    100 - Math.abs(setup.brakeBias - 57)*1.8 - setup.absLevel*0.5));
  const enginePower = Math.min(100, Math.max(0,
    50 + parseInt(setup.engineMode)*8 + setup.mgukDeploy*0.3));
  return { dfScore, dragScore, balance, mechGrip, brakeScore, enginePower };
}

// ── CORE PHYSICS ENGINE ───────────────────────────────────────────────────────
// Returns [s1, s2, s3] in seconds.
// Perfect setup = racePace. Bad setup can add 3-6s.
function computeSectorTimes(setup, trackKey, fuelKg, tyreGrip) {
  setup = clampSetup(setup);
  const tc = TRACK_CHARS[trackKey];
  if (!tc) return [30, 30, 30];
  const sc = computeSetupScores(setup);

  // Normalised deviation: +1 = 50 pts above ideal, -1 = 50 pts below
  const dfDev   = (sc.dfScore   - tc.idealDf)   / 50;
  const dragDev = (sc.dragScore - tc.idealDrag)  / 50;

  // Fuel penalty: 0.035s / kg above minimum (30kg)
  const fuelPenalty = Math.max(0, (fuelKg - 30)) * 0.035;

  // Tyre penalty: grip drop curves exponentially near cliff
  const gripPenalty = Math.pow(Math.max(0, 1 - tyreGrip), 1.8) * 10;

  // Engine/ERS bonus (positive = time saved)
  const engineBonus = (parseInt(setup.engineMode) - 2) * 0.20 + (setup.mgukDeploy - 75) * 0.005;

  // Balance penalty: any deviation from 50 hurts
  const balancePenalty = Math.pow(Math.abs(sc.balance - 50) / 50, 1.4) * 2.2;

  // Mechanical grip penalty
  const mechPenalty = Math.max(0, (70 - sc.mechGrip) / 100) * 1.2;

  // Brake score penalty
  const brakePenalty = Math.max(0, (70 - sc.brakeScore) / 100) * 0.8;

  // Per-sector time calculator
  // sf = straight fraction, cf = corner fraction
  function calcSector(baseSecs, sf) {
    const cf = 1 - sf;
    let dt = 0;

    // Excess drag hurts on straights (more drag = slower top speed)
    dt += Math.max(0,  dragDev) * sf * 1.8;
    // Too little drag on a corner-heavy track hurts slightly in corners
    dt += Math.max(0, -dragDev) * cf * 0.2;

    // Too little downforce hurts corners
    dt += Math.max(0, -dfDev) * cf * 1.8;
    // Too much downforce hurts straights
    dt += Math.max(0,  dfDev) * sf * 0.5;

    // Engine/ERS benefits mostly straights but helps everywhere
    dt -= engineBonus * (sf * 0.65 + cf * 0.35);

    // Fuel weight hurts everywhere
    dt += fuelPenalty;

    // Tyre grip loss hurts everywhere (more in corners)
    dt += gripPenalty * (sf * 0.25 + cf * 0.75) / 3;

    // Balance, mechanical grip, brakes — corner-dominant (reduced multiplier)
    dt += (balancePenalty * 0.6 + mechPenalty + brakePenalty) * (cf * 0.7 + sf * 0.3) / 3;

    return Math.max(baseSecs * 0.97, baseSecs + dt);
  }

  // Base sectors on pole lap time — a well-optimised setup can reach near-pole pace
  const raceBase = tc.pole;
  const s1 = calcSector(raceBase * tc.s1, tc.s1sf);
  const s2 = calcSector(raceBase * tc.s2, tc.s2sf);
  const s3 = calcSector(raceBase * tc.s3, tc.s3sf);
  return [s1, s2, s3];
}

// ── Tyre grip curve ───────────────────────────────────────────────────────────
function tyreGripAtLap(lap, compound, setup) {
  const tm = TYRE_MODEL[compound] || TYRE_MODEL.C3;
  const arbStress = 1 + (setup.frontARB + setup.rearARB - 11) * 0.007;
  if (lap <= tm.warmLaps)  return 0.93 + (lap / tm.warmLaps) * (tm.gripPeak - 0.93);
  if (lap <= tm.peakLap)   return tm.gripPeak;
  if (lap < tm.cliffLap)   return Math.max(0.78, tm.gripPeak - (lap - tm.peakLap) * tm.degradeRate * arbStress * 100);
  return Math.max(0.55, 0.78 - (lap - tm.cliffLap) * 0.032);
}

// ── Stint projection ──────────────────────────────────────────────────────────
function projectStint(setup, trackKey, compound, startFuel, lapCount) {
  const laps = [];
  const fuelPerLap = 1.8;
  for (let lap = 1; lap <= lapCount; lap++) {
    const fuel  = Math.max(2, startFuel - (lap - 1) * fuelPerLap);
    const grip  = tyreGripAtLap(lap, compound, setup);
    const [s1, s2, s3] = computeSectorTimes(setup, trackKey, fuel, grip);
    const lapTime = s1 + s2 + s3;
    const isCliff = lap >= (TYRE_MODEL[compound]?.cliffLap || 99);
    laps.push({ lap, lapTime, s1, s2, s3, fuel, grip: Math.round(grip * 100), isCliff });
  }
  return laps;
}

// ── Grid result ───────────────────────────────────────────────────────────────
// Uses qualifying simulation (light fuel 28kg, fresh tyres) vs pole-relative grid
function computeGridResult(setup, trackKey) {
  setup = clampSetup(setup);
  const tc = TRACK_CHARS[trackKey];
  // Qualifying lap: light fuel, fresh tyres, best conditions
  const [s1, s2, s3] = computeSectorTimes(setup, trackKey, 28, 1.0);
  const myQualTime = s1 + s2 + s3;

  // Grid times: pole + scaled qualifying gaps (qual gaps ≈ 55% of race gaps)
  const results = DRIVER_GRID.map(d => ({
    ...d, time: tc.pole + d.raceOffset * 0.55
  }));
  results.push({ name:'YOU', short:'YOU', team:'My Team', num:'🏁', color:'#ffd700', accent:'#000', time: myQualTime });
  results.sort((a, b) => a.time - b.time);
  const pos = results.findIndex(r => r.short === 'YOU') + 1;
  return { results, pos };
}

// ── Team radio messages — position-aware, lap-phase timed ────────────────────
// Each bank is keyed by message phase. pick() returns a random entry, never
// repeating the same string twice in a row (tracked via _lastRadio).
const _lastRadio = {};
function pick(bank) {
  const arr = bank;
  if (!arr || !arr.length) return '';
  if (arr.length === 1) return arr[0];
  let idx;
  do { idx = Math.floor(Math.random() * arr.length); }
  while (_lastRadio[arr.join('|')] === idx && arr.length > 1);
  _lastRadio[arr.join('|')] = idx;
  return arr[idx];
}

// ── Phase 1: LAP START — position-specific opener ──────────────────────────
const RADIO_START = {
  p1: [
    'You are P1 and leading the race. Hold that gap — every tenth counts.',
    'We are out front. Manage the tyres, control the pace. This is yours to lose.',
    'Leading the race. Gap behind is growing. Smooth and consistent — let\'s build this.',
    'You are in the lead. Focus on clean exits and don\'t give them a tow.',
  ],
  podium: [
    'You are fighting for the podium. Close the gap — the leader is within reach.',
    'P{pos} at the moment. Podium is on. Push when you have clean air.',
    'We are right in the podium fight. Keep it clean and wait for your moment.',
    'P{pos} — this is a podium position. Don\'t give it away. Smooth laps.',
  ],
  points: [
    'P{pos} — you\'re inside the points. Push hard, the car ahead is catchable.',
    'You are P{pos}. DRS range is your friend here. Hunt the car in front.',
    'Points position. Stay focused. The midfield is tight — every lap matters.',
    'P{pos} — solid points-scoring position. Keep the rhythm, manage the tyres.',
  ],
  outside: [
    'P{pos} right now. It\'s a tough race but there\'s a long way to go.',
    'P{pos} — we need to find some time. Push everything within the limits.',
    'Outside the points at P{pos}. Safety car could mix things up. Stay alert.',
    'P{pos}. Clean laps, no mistakes, and we\'ll see what the race gives us.',
  ],
};

// ── Phase 2: SECTOR PERFORMANCE — mid-lap feedback ─────────────────────────
const RADIO_SECTOR = {
  purple: [
    'SECTOR ONE PURPLE! That\'s an absolute flyer — keep it going!',
    'Purple in sector one! The whole garage is watching. Push, push, push!',
    'That\'s the fastest through sector one today. Beautiful! Keep it up.',
    'PURPLE! You are on a lap right now. Don\'t back out — commit to every corner.',
  ],
  green: [
    'Sector one green — good stuff. Keep that rhythm through the technical section.',
    'Green sector. The car is working. You\'re in a good window — stay smooth.',
    'Solid sector. You\'re quick through the chicane. Carry that momentum.',
    'Green. We\'re in the fight. Stay committed on entry to the next sector.',
  ],
  yellow: [
    'Slight time loss in sector one. Find more through the braking zones.',
    'We\'re a little down in sector one. Tidy up the last corner and push.',
    'Yellow sector. Check the brake bias and push harder into the fast stuff.',
    'We\'re losing a bit through the high-speed section. More commitment needed.',
  ],
};

// ── Phase 3: BATTLE / GAP REPORT — the racing moment ─────────────────────
const RADIO_BATTLE = {
  drs_attack: [
    'DRS in range! You\'re within a second of P{ahead}. Attack on the main straight!',
    'Gap is {gap} — DRS window! Go for it into the braking zone.',
    'You\'ve got DRS. Slipstream, late brake, and take the position.',
    'Under a second to the car in front! DRS enabled — this is your chance!',
  ],
  closing: [
    'You\'re closing — gap to P{ahead} is {gap}. Keep the pressure on.',
    'Gap coming down nicely: {gap} to the car ahead. Two more laps and you\'ll be on them.',
    'We\'re chasing P{ahead}. Delta improving every lap. Stay clean.',
    'Hunting P{ahead} — gap is {gap}. They\'re struggling with tyres.',
  ],
  pulling_away: [
    'Gap behind is growing — P{behind} is {gap_behind} back. You\'re clear.',
    'Good work — you\'ve broken the DRS train. P{behind} is {gap_behind} behind now.',
    'We\'re pulling away. P{behind} can\'t match your pace. Manage the tyres.',
    'Clean air now. {gap_behind} gap to P{behind}. Settle into your rhythm.',
  ],
  under_pressure: [
    'Car behind is {gap_behind} and closing. Watch your mirrors through the chicane.',
    'P{behind} is on your tail — {gap_behind} gap. Defend the inside on the braking zones.',
    'They\'re in DRS range behind. Protect your line into turn one.',
    'Pressure from behind — {gap_behind} gap. Don\'t make a mistake under braking.',
  ],
  free_air: [
    'You\'re in free air now. Focus on your own lap and build the gap.',
    'No traffic around you. This is your chance — push for maximum lap time.',
    'Clean running. Let\'s see what this setup can really do.',
    'Gap ahead and behind are comfortable. Push hard and find the limit.',
  ],
};

// ── Phase 4: STRATEGY & SETUP — technical feedback ─────────────────────────
const RADIO_STRATEGY = {
  box_now: [
    'Box this lap. Tyres are gone — undercut window is open right now.',
    'Box box box. Come in. We have fresh rubber waiting for you.',
    'Pitting this lap. The compound is finished. We need new tyres now.',
    'Your pace is dropping — time to pit. Box box box. Come in.',
  ],
  extend: [
    'We can go longer. Tyres still have life. Stay out and bank the laps.',
    'Extend the stint — competitor behind has just pitted. Gap is building.',
    'Tyre deg is lower than expected. Let\'s push one more lap and reassess.',
    'We\'re going long. Rival has pitted — now you\'re leading on track.',
  ],
  tyre_cliff: [
    'WARNING — tyre cliff! Grip has dropped significantly. Box this lap!',
    'Cliff! The compound is finished. Box box box — we need to come in NOW.',
    'Critical tyre deg. Lap times are falling. We have to pit immediately.',
    'The tyres have gone off a cliff. Come in, come in, come in — box!',
  ],
  good_tyres: [
    'Tyres are in good shape. No need to rush — we control our own destiny.',
    'Tyre wear nominal. Manage the fronts through the high-speed section and we\'re fine.',
    'Compound looks healthy. Build your pace and don\'t stress the rubber.',
    'Graining has cleared. The tyres are coming in nicely now — push!',
  ],
  understeer: [
    'The front is pushing wide on entry. Add one click of front wing at the stop.',
    'Understeer is costing us on the slow corners. Balance is too rearward.',
    'Front end is lazy in the medium-speed stuff. Try more front wing angle.',
    'We\'re losing to understeer through the chicane. Setup adjustment needed.',
  ],
  oversteer: [
    'Rear is loose under power. We need more rear stability — adjust the diff.',
    'The rear stepped out on exit. Increase rear wing or stiffen the rear ARB.',
    'Oversteer is costing us time. One click of rear wing at the stop will fix it.',
    'Car is oversteering on corner exit. Adjust the on-throttle differential.',
  ],
  too_draggy: [
    'Too much wing for this circuit — we\'re losing time on every straight.',
    'Drag penalty is significant. Trim that rear wing and find straightline speed.',
    'This is a power circuit — low drag is king here. We need to trim the setup.',
    'The car is a bus on the straights. Wing is way too high for this track.',
  ],
  low_df: [
    'The car needs more downforce through the high-speed corners. Add wing.',
    'We\'re losing in the fast stuff — not enough aero load. Increase wing angle.',
    'Tyre temps are dropping in the corners. We need more downforce to load the tyres.',
    'Running too low-wing for this track. We\'ll lose more in the corners than we save.',
  ],
};

// ── Phase 5: LAP SUMMARY — final reaction to the lap time ─────────────────
const RADIO_SUMMARY = {
  purple: [
    'PURPLE LAP! {time} — that is the fastest lap this race! Absolutely stunning!',
    'That is a {time} — PURPLE! The whole garage is on their feet! What a lap!',
    'P1 on the timing board! {time}. Nobody is touching that. Keep it going!',
    'PURPLE LAP TIME! {time}. You just set the benchmark for this circuit today!',
  ],
  green: [
    'Green lap — {time}. Good stuff. That\'s a solid banker. Keep that rhythm.',
    '{time} — we\'re in the green. Setup is working. One more like that and we\'re golden.',
    'Lap time {time}. Green and consistent. You\'re right in the fight.',
    'That\'s {time} — green sector! We\'re on it. Stay focused next lap.',
  ],
  yellow: [
    '{time} — a touch down on pace. Let\'s look at the setup and find some time.',
    'Lap time is {time}. Yellow. The car isn\'t in the window yet — we need changes.',
    '{time} — we\'re losing too much in sector two. Engineers are already on it.',
    'That\'s {time}. Yellow lap — not the pace we need. Setup changes at the stop.',
  ],
  bad: [
    '{time}. That\'s too slow for where we need to be. Major setup changes required.',
    'Lap time {time} — the setup is not working for this circuit. We need a rethink.',
    '{time}. The car is fighting you. Big changes in the garage after this run.',
    'That lap time isn\'t good enough — {time}. We need to completely reset the setup.',
  ],
};

function _fmt(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

function generateRadioMessages(setup, trackKey, lapTime, stintData, pos, gapAhead, gapBehind) {
  const tc  = TRACK_CHARS[trackKey];
  const sc  = computeSetupScores(setup);
  const msgs = [];

  // ── Determine position category ──────────────────────────────────────────
  const p = pos || 10;
  const cat = p === 1 ? 'p1' : p <= 3 ? 'podium' : p <= 10 ? 'points' : 'outside';

  // ── Phase 1 (0 s): Lap start — position context ───────────────────────────
  const startText = pick(RADIO_START[cat]).replace('{pos}', p);
  msgs.push({ phase: 'start', delay: 0, text: startText });

  // ── Phase 2 (4 s): Sector feedback — based on delta ───────────────────────
  const delta = lapTime - tc.racePace;
  const sectorBank = delta < -0.5 ? RADIO_SECTOR.purple
                   : delta < 1.5  ? RADIO_SECTOR.green
                   :                RADIO_SECTOR.yellow;
  msgs.push({ phase: 'sector', delay: 4000, text: pick(sectorBank) });

  // ── Phase 3 (9 s): Battle / gap report ────────────────────────────────────
  const gap    = gapAhead  !== undefined ? Math.abs(gapAhead).toFixed(3)  : null;
  const gapBeh = gapBehind !== undefined ? Math.abs(gapBehind).toFixed(3) : null;
  const aheadPos  = p - 1;
  const behindPos = p + 1;

  let battleText;
  if (p === 1 && gapBeh !== null && parseFloat(gapBeh) < 2.0) {
    battleText = _fmt(pick(RADIO_BATTLE.under_pressure), { behind: behindPos, gap_behind: gapBeh + 's' });
  } else if (gap !== null && parseFloat(gap) < 1.0 && p > 1) {
    battleText = _fmt(pick(RADIO_BATTLE.drs_attack), { ahead: aheadPos, gap: gap + 's' });
  } else if (gap !== null && parseFloat(gap) < 3.0 && p > 1) {
    battleText = _fmt(pick(RADIO_BATTLE.closing), { ahead: aheadPos, gap: gap + 's' });
  } else if (gapBeh !== null && parseFloat(gapBeh) < 1.5) {
    battleText = _fmt(pick(RADIO_BATTLE.under_pressure), { behind: behindPos, gap_behind: gapBeh + 's' });
  } else if (gapBeh !== null && parseFloat(gapBeh) > 4.0) {
    battleText = _fmt(pick(RADIO_BATTLE.pulling_away), { behind: behindPos, gap_behind: gapBeh + 's' });
  } else {
    battleText = pick(RADIO_BATTLE.free_air);
  }
  msgs.push({ phase: 'battle', delay: 9000, text: battleText });

  // ── Phase 4 (14 s): Strategy & setup feedback ────────────────────────────
  const dfDev   = sc.dfScore   - tc.idealDf;
  const dragDev = sc.dragScore - tc.idealDrag;
  const lastLap = stintData?.[stintData.length - 1];

  let stratText;
  if (lastLap?.isCliff) {
    stratText = pick(RADIO_STRATEGY.tyre_cliff);
  } else if (lastLap && lastLap.grip < 78) {
    stratText = pick(RADIO_STRATEGY.box_now);
  } else if (lastLap && lastLap.grip > 90 && stintData.length > 3) {
    stratText = pick(RADIO_STRATEGY.extend);
  } else if (sc.balance > 63) {
    stratText = pick(RADIO_STRATEGY.understeer);
  } else if (sc.balance < 37) {
    stratText = pick(RADIO_STRATEGY.oversteer);
  } else if (dragDev > 22) {
    stratText = pick(RADIO_STRATEGY.too_draggy);
  } else if (dfDev < -22) {
    stratText = pick(RADIO_STRATEGY.low_df);
  } else {
    stratText = pick(lastLap && lastLap.grip >= 85 ? RADIO_STRATEGY.good_tyres : RADIO_STRATEGY.good_tyres);
  }
  msgs.push({ phase: 'strategy', delay: 14000, text: stratText });

  // ── Phase 5 (20 s): Lap time reaction ────────────────────────────────────
  const lapFmt   = fmtLap(lapTime);
  const summaryBank = delta < -0.5 ? RADIO_SUMMARY.purple
                    : delta < 1.5  ? RADIO_SUMMARY.green
                    : delta < 3.0  ? RADIO_SUMMARY.yellow
                    :                RADIO_SUMMARY.bad;
  msgs.push({ phase: 'summary', delay: 20000, text: _fmt(pick(summaryBank), { time: lapFmt }) });

  return msgs;
}

// ── Formatters ────────────────────────────────────────────────────────────────
function fmtLap(s) {
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(3).padStart(6, '0');
  return `${m}:${rem}`;
}
function fmtDelta(d) {
  return (d >= 0 ? '+' : '') + d.toFixed(3) + 's';
}
