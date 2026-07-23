'use strict';

console.log('%c🏎️ driver-mode.js v128 — 2-PLAYER ONLINE: opponent ghost car (cyan, nameplate) + synced start + live gap banner; console look retained', 'color:#fff;font-weight:800;font-size:14px;background:#cc0000;padding:3px 8px;border-radius:4px');

/* ── Driver Mode 3D — Chase Camera (third-person) ────────────────────────────
   Three.js renders a cinematic behind-car view with a visible F1 car model.
   Physics engine is identical to original 2D implementation.                  */

const WORLD_W = 1800, WORLD_H = 1100;
const TRACK_HALF_W = 26;
const VIEW_W = 960, VIEW_H = 540;   // 16:9 cinematic widescreen (was 640×440)

// ── Three.js state ────────────────────────────────────────────────────────────
let _renderer = null, _scene = null, _camera = null;
let _carGroup = null, _trackGroup = null;
let _mmCanvas = null, _mmCtx = null;
let _dmCarModel = null;          // cached RB19 GLB scene
let _dmCarLoading = false;        // load-in-flight guard

// ── T2.1: Per-track visual themes ──────────────────────────────────────
// Colour-graded like a modern console racer: olive grass, hazy skies —
// no neon cartoon values (GT7 rule: real grass is olive, not lime).
const TRACK_THEMES = {
  monza: {
    sky:['#4a7fc0','#7aa6d2','#b5d2e6','#dcebf4'],
    clouds:{count:30,opacity:0.65},
    grass:0x5d8a42, mtn:0x55684a, name:'MONZA',
    kerbA:0x009246, kerbB:0xffffff, kerbC:0xce2b37,  // Italian tricolor
    italianBanners:true,
  },
  silverstone: {
    sky:['#5a6e82','#7a90a8','#b0c0cc','#ccd4dc'],
    clouds:{count:55,opacity:0.9,grey:true},
    grass:0x679156, mtn:0x5a7050, name:'SILVERSTONE',
    extraStands:true, ukTheme:true,
  },
  monaco: {
    sky:['#3f7fc4','#6aa4d8','#9cc8e4','#c4dff0'],
    clouds:{count:8,opacity:0.30},
    grass:0x787c80, mtn:0x8c7a6c, name:'MONACO',
    street:true, harbor:true, noTrees:true, closeCityBuildings:true,
  },
  spa: {
    sky:['#4a6a88','#6a8aac','#a8c0d0','#c4d4de'],
    clouds:{count:50,opacity:0.85,grey:true},
    grass:0x3d5c2e, mtn:0x33502a, name:'SPA',
    denseTrees:true, forestGreen:true,
  },
  bahrain: {
    sky:['#b08a52','#cca878','#e2d0a8','#f0e6cc'],
    clouds:{count:4,opacity:0.15},
    grass:0x9a8458, mtn:0xa8906a, name:'BAHRAIN',
    desert:true, noTrees:true,
  },
  suzuka: {
    sky:['#6a9cc4','#8ebcd8','#c0dcea','#d8eaf2'],
    clouds:{count:22,opacity:0.55},
    grass:0x5f9a50, mtn:0x4d7a40, name:'SUZUKA',
    cherryBlossoms:true,
  },
  singapore: {
    sky:['#080820','#18164c','#241e50','#1c1840'],
    clouds:{count:0},
    grass:0x1a2820, mtn:0x222633, name:'SINGAPORE',
    night:true, neons:true,
  },
  hungaroring: {
    sky:['#7090b0','#90aac4','#c0ceda','#d4dde6'],
    clouds:{count:18,opacity:0.45,warm:true},
    grass:0x7a9c52, mtn:0x6f7f4e, name:'HUNGARORING',
    sunflowers:true,
  },
};
function _themeFor(key) { return TRACK_THEMES[key] || TRACK_THEMES.monza; }

let _aiCars = [];                 // AI opponents
let _dmRaceState = "idle";        // 'idle' | 'countdown' | 'racing'
let _dmCountdownEndMs = 0;
let _dmLastPosition = 10;         // previous race position — to detect overtakes
let _dmRaceMode  = 'sprint';       // 'sprint' (with AI) | 'timetrial' (solo)
let _dmSpeedMode = 'race';         // 'practice' (very slow) | 'race' (normal kid-friendly)
let _dmOvertakeHideMs = 0;
// ── AI OPPONENT CARS — Real Racing 3-style pack racing ─────────────────────
const AI_TEAMS = [
  { color: 0xff0000, name: 'FER' },  // Ferrari red
  { color: 0x00d2be, name: 'MER' },  // Mercedes teal
  { color: 0xff8700, name: 'MCL' },  // McLaren orange
  { color: 0x006f62, name: 'APN' },  // Aston Martin green
  { color: 0x0090ff, name: 'WIL' },  // Williams blue
  { color: 0xb6babd, name: 'HAS' },  // Haas grey
  { color: 0x6692ff, name: 'ALP' },  // Alpine blue
  { color: 0x900000, name: 'STA' },  // Stake red
  { color: 0x2b4562, name: 'VIS' },  // Visa
];
const AI_BASE_SPEED = 0.0007;        // progress-per-ms — tuned to feel like real racing

// Spawn AI cars by cloning the loaded RB19 and tinting each one a team colour.
function _spawnAICars() {
  // Clear any existing AI cars
  for (const ai of _aiCars) {
    if (ai.group && _scene) _scene.remove(ai.group);
  }
  _aiCars = [];

  if (!_dmCarModel || !_scene || !dmCurve.length) return;

  for (let i = 0; i < AI_TEAMS.length; i++) {
    const team = AI_TEAMS[i];
    const carInstance = _dmCarModel.clone(true);

    // Tint by replacing each material's colour (textures stay; colour multiplies in)
    carInstance.traverse(obj => {
      if (obj.isMesh && obj.material) {
        const newMat = obj.material.clone();
        if (newMat.color) newMat.color = new THREE.Color(team.color);
        obj.material = newMat;
      }
    });

    const group = new THREE.Group();
    group.add(carInstance);
    // AI groups sit at world y=0 (model carries its own height offset),
    // so raise the shadow to just above the track surface (y≈0.56)
    const aiShadow = _makeBlobShadow(18, 9, 0.5);
    aiShadow.position.y = 0.60;
    group.add(aiShadow);
    _scene.add(group);

    // F1-style starting grid: 9 AI cars staggered BEHIND the player, 2-wide.
    // Player is at the "pole position" (progress 0). Grid rows 1..5 behind.
    // Row 0 = player. Row 1+ = AI in pairs (left/right of centre).
    const gridRow  = Math.floor(i / 2) + 1;            // 1, 1, 2, 2, 3, 3, 4, 4, 5
    const gridSide = (i % 2 === 0) ? -1 : +1;          // alternate L/R
    const initialProgress = -gridRow * 0.006;          // ~6 m gap per row
    const gridLateral     = gridSide * 3.5;            // 3.5 m off-centre
    const speedVar        = 0.95 + Math.random() * 0.10;

    _aiCars.push({
      group,
      progress: initialProgress,
      initialProgress,
      lateral: gridLateral,
      lateralTarget: 0,        // settles toward 0 once race starts (merge to racing line)
      baseSpeed: AI_BASE_SPEED * speedVar,
      teamColor: team.color,
      teamName: team.name,
      lap: 0,
    });
  }
  console.log(`[ai] spawned ${_aiCars.length} opponent cars`);
}

// Drive AI cars along the track curve each frame.
function _updateAICars(dt) {
  if (!_aiCars.length || !dmCurve.length) return;
  const stepMs = dt * 16.67;
  const racing = (_dmRaceState === 'racing');
  const N = dmCurve.length;
  for (const ai of _aiCars) {
    // SAFETY: normalise progress to [0, 1) — handles negative grid-start values
    while (ai.progress < 0)  ai.progress += 1;
    while (ai.progress >= 1) ai.progress -= 1;

    // T3.1 hook: corner-aware speed (slow down on tight curves)
    let curveSlow = 1.0;
    const iNow = ((Math.floor(ai.progress * (N - 1)) % N) + N) % N;
    const iAhead = (iNow + 6) % N;
    const iBack  = (iNow - 6 + N) % N;
    const v1x = dmCurve[iNow].x - dmCurve[iBack].x;
    const v1z = dmCurve[iNow].z - dmCurve[iBack].z;
    const v2x = dmCurve[iAhead].x - dmCurve[iNow].x;
    const v2z = dmCurve[iAhead].z - dmCurve[iNow].z;
    const dot = (v1x*v2x + v1z*v2z) /
                ((Math.hypot(v1x,v1z)||1) * (Math.hypot(v2x,v2z)||1));
    if (dot < 0.95) curveSlow = 0.55 + dot * 0.45;   // 55%-100% based on sharpness

    // Move only when racing
    if (racing) {
      ai.progress += ai.baseSpeed * stepMs * curveSlow;
      if (ai.progress >= 1) { ai.progress -= 1; ai.lap += 1; }
      // Settle lateral toward 0 (merge to racing line) over ~2 seconds
      ai.lateral += (ai.lateralTarget - ai.lateral) * Math.min(1, stepMs * 0.0008);
    }

    // Position on the curve + perpendicular offset for grid lateral
    const fIdx = ai.progress * (N - 1);
    const i0 = (((Math.floor(fIdx) % N) + N) % N);
    const i1 = (i0 + 1) % N;
    const t  = fIdx - Math.floor(fIdx);
    const p  = dmCurve[i0];
    const pn = dmCurve[i1];
    if (!p || !pn) continue;   // belt-and-braces — never crash the game loop
    const x = p.x + (pn.x - p.x) * t;
    const z = p.z + (pn.z - p.z) * t;
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    const perX = -dz/l, perZ = dx/l;
    const angle = Math.atan2(dz, dx);
    ai.group.position.set(x + perX * ai.lateral, 0, z + perZ * ai.lateral);
    ai.group.rotation.y = -angle - Math.PI / 2;
  }
}

// Calculate the player's race position (1-based, considering wrap-around)
function _calcPlayerPosition() {
  if (!_aiCars.length || !dmCurve.length) return 1;
  const playerProg = trackProgress(dmCar.x, dmCar.y);
  const playerTotal = (dmCar.lapCount || 0) + playerProg;
  let countAhead = 0;
  for (const ai of _aiCars) {
    const aiTotal = ai.lap + ai.progress;
    if (aiTotal > playerTotal) countAhead++;
  }
  return countAhead + 1;
}

// Convert position number to display format ("1st", "2nd", "9th")
function _formatPosition(n) {
  if (n >= 11 && n <= 13) return n + 'th';
  const last = n % 10;
  return n + (last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th');
}


// ── Camera mode state (cycle: chase → tcam → helmet) ────────────────────────
let _cockpitMode = false;            // legacy alias: true iff NOT chase
// (removed) camera-mode cycling


let _cockpitGroup = null;
let _steeringWheel = null;
let _hudOverlay = null, _hudCtx2D = null;

// ── Realism FX state ─────────────────────────────────────────────────────────
let _carBody = null;              // inner group: car model only (roll/pitch animates this)
let _dmSun = null;                // directional sunlight
let _smokePool = [];              // reusable smoke/dust sprites
let _smokeIdx = 0;
let _exhaustFlame = null;         // additive flame sprite at the rear
let _fxCanvas = null, _fxCtx = null;   // 2D overlay: speed lines + vignette
let _speedStreaks = [];           // persistent streak particles for speed lines
let _dmLastGear = 1;              // detect gear changes for camera jolt
let _dmShakeImpulse = 0;          // decaying camera-shake impulse
let _dmTowerNextMs = 0;           // throttle timing-tower DOM rebuilds

// ── Multiplayer opponent (2-player online) ───────────────────────────────────
let _mpCarGroup = null;           // opponent's tinted car mesh group
let _mpLerp = null;               // smoothed opponent render state {x,y,a}
let _mpStartAllowed = false;      // gate: only start countdown on synced signal
let _cockpitLight = null;

let _dmCamPos = null, _dmCamLook = null;   // smoothed chase-cam targets

// ── Game state ────────────────────────────────────────────────────────────────
let dmRunning = false, dmFrame = null, dmKeys = {};
let dmTrackKey = 'monza';
let dmCurve    = [];          // [{x, z}]  world coords
let dmSectorT  = [0, 0];
let _dmLastTime = null, dmLapData = null, _dmLastDt = 1;

// ── Car state ─────────────────────────────────────────────────────────────────
const dmCar = {
  x:0, y:0, angle:0, speed:0, steer:0, throttle:0, brake:0,
  drs:false, lapCount:0, sector:0, lapTime:0, sectorStart:0, s1t:0, s2t:0,
  bestLap:Infinity, lastProgress:0, onTrack:true, spinTime:0,
  grip:1.0, fuel:70, tyre:1.0, lapFuelStart:70, rpmDisplay:0, gear:1,
};

// 🎮 Kid-friendly defaults — slower, more forgiving (calibrateFromSetup overwrites these)
let C = { maxSpeed:4.8, accel:0.13, brakeForce:0.28, drag:0.026, cornerGrip:0.60, steerRate:0.009, drsBoost:0.06 };

// ── Ribbon geometry ───────────────────────────────────────────────────────────
function makeRibbon(pts, halfW, yOff = 0) {
  const verts = [], idx = [], uvs = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const c  = pts[i];
    const nx = pts[(i + 1) % n];
    let tx = nx.x - c.x, tz = nx.z - c.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const px = -tz, pz = tx;
    verts.push(
      c.x - px * halfW, yOff, c.z - pz * halfW,
      c.x + px * halfW, yOff, c.z + pz * halfW,
    );
    uvs.push(0, i / n,  1, i / n);
    if (i < n - 1) {
      const b = i * 2;
      idx.push(b, b+2, b+1,  b+1, b+2, b+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv',       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ── Build track ───────────────────────────────────────────────────────────────
function buildDMTrack(trackKey) {
  dmTrackKey = trackKey;
  const raw = TRACK_DATA[trackKey];
  if (!raw) return;

  if (_trackGroup && _scene) { _scene.remove(_trackGroup); }
  _trackGroup = new THREE.Group();
  if (_scene) _scene.add(_trackGroup);

  const worldPts = raw.pts.map(p => ({
    x: 40 + p[0] * (WORLD_W - 80),
    z: 40 + p[1] * (WORLD_H - 80),
  }));

  // Smooth Catmull-Rom centreline
  dmCurve = [];
  const n = worldPts.length, steps = 20;
  for (let i = 0; i < n - 1; i++) {
    const p0 = worldPts[(i - 1 + n) % n], p1 = worldPts[i];
    const p2 = worldPts[(i + 1) % n],     p3 = worldPts[(i + 2) % n];
    for (let t = 0; t < steps; t++) {
      const s = t/steps, s2 = s*s, s3 = s2*s;
      dmCurve.push({
        x: 0.5*((2*p1.x)+(-p0.x+p2.x)*s+(2*p0.x-5*p1.x+4*p2.x-p3.x)*s2+(-p0.x+3*p1.x-3*p2.x+p3.x)*s3),
        z: 0.5*((2*p1.z)+(-p0.z+p2.z)*s+(2*p0.z-5*p1.z+4*p2.z-p3.z)*s2+(-p0.z+3*p1.z-3*p2.z+p3.z)*s3),
      });
    }
  }
  dmCurve.push(dmCurve[0]);

  const tc = TRACK_CHARS[trackKey];
  dmSectorT = tc ? [tc.s1, tc.s1 + tc.s2] : [0.33, 0.66];

  if (!_scene) return;

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  TRACK SURFACE — all MeshBasicMaterial (unlit, always visible)    ║
  // ╚════════════════════════════════════════════════════════════════════╝

  // Dark asphalt
  _trackGroup.add(new THREE.Mesh(
    makeRibbon(dmCurve, TRACK_HALF_W, 0.50),
    new THREE.MeshBasicMaterial({ color: 0x53565e, side: THREE.DoubleSide })
  ));

  // White edge lines (left + right, achieved with two ribbons)
  _trackGroup.add(new THREE.Mesh(
    makeRibbon(dmCurve, TRACK_HALF_W, 0.52),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  ));
  _trackGroup.add(new THREE.Mesh(
    makeRibbon(dmCurve, TRACK_HALF_W - 0.6, 0.53),
    new THREE.MeshBasicMaterial({ color: 0x53565e, side: THREE.DoubleSide })
  ));

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  HUGE RED/WHITE KERBS — F1 sausage style                          ║
  // ╚════════════════════════════════════════════════════════════════════╝
  // Kerb-inner-mask doubles as the VISIBLE road surface — now textured:
  // asphalt grain + rubbered racing line + white edge lines, tiled along
  // the lap so detail rushes past at speed (the #1 motion cue).
  {
    let trackLen = 0;
    for (let i = 1; i < dmCurve.length; i++) {
      trackLen += Math.hypot(dmCurve[i].x - dmCurve[i-1].x, dmCurve[i].z - dmCurve[i-1].z);
    }
    const asphaltTex = _dmMakeAsphaltTex();
    asphaltTex.wrapS = THREE.ClampToEdgeWrapping;          // U = track width, once
    asphaltTex.wrapT = THREE.RepeatWrapping;               // V = tiles along the lap
    asphaltTex.repeat.set(1, Math.max(8, Math.round(trackLen / 46)));
    asphaltTex.anisotropy = _renderer ? _renderer.capabilities.getMaxAnisotropy() : 4;
    _trackGroup.add(new THREE.Mesh(
      makeRibbon(dmCurve, TRACK_HALF_W, 0.56),
      new THREE.MeshBasicMaterial({ map: asphaltTex, side: THREE.DoubleSide })
    ));
  }
  const kerbStripeCount = 50;
  const stripeLen = Math.floor(dmCurve.length / kerbStripeCount);
  for (let si = 0; si < kerbStripeCount; si++) {
    const seg = [];
    for (let q = 0; q <= stripeLen; q++) {
      const idx = (si * stripeLen + q) % dmCurve.length;
      seg.push(dmCurve[idx]);
    }
    if (seg.length < 2) continue;
    _trackGroup.add(new THREE.Mesh(
      makeRibbon(seg, TRACK_HALF_W + 4, 0.55),  // raised — sits proud above asphalt
      new THREE.MeshBasicMaterial({
        color: si % 2 === 0 ? 0xff0000 : 0xffffff, side: THREE.DoubleSide
      })
    ));
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  GREEN DIRECTION ARROWS on the asphalt                            ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo( 4.0,  0   );
  arrowShape.lineTo( 0.5,  2.5 );
  arrowShape.lineTo( 0.5,  1.0 );
  arrowShape.lineTo(-4.0,  1.0 );
  arrowShape.lineTo(-4.0, -1.0 );
  arrowShape.lineTo( 0.5, -1.0 );
  arrowShape.lineTo( 0.5, -2.5 );
  arrowShape.lineTo( 4.0,  0   );
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x00ff44, transparent: true, opacity: 0.9 });
  for (let ai = 0; ai < dmCurve.length; ai += 12) {
    const p  = dmCurve[ai];
    const pn = dmCurve[(ai + 1) % dmCurve.length];
    const angle = Math.atan2(pn.z - p.z, pn.x - p.x);
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.position.set(p.x, 0.56, p.z);
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = -angle;
    _trackGroup.add(arrow);
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  GRANDSTANDS with CROWDS (12 around the track)                    ║
  // ╚════════════════════════════════════════════════════════════════════╝
  // Crowd texture — coloured dots = spectators
  const crowdCv = document.createElement('canvas');
  crowdCv.width = 256; crowdCv.height = 96;
  const cc = crowdCv.getContext('2d');
  cc.fillStyle = '#1a1a22'; cc.fillRect(0, 0, 256, 96);
  const dotCols = ['#e10600','#ffd700','#0090ff','#00cc55','#ff7700','#aa44dd','#ffffff','#33aaee','#ff5588'];
  for (let i = 0; i < 1100; i++) {
    cc.fillStyle = dotCols[(Math.random() * dotCols.length) | 0];
    cc.fillRect((Math.random()*256)|0, (Math.random()*96)|0, 2, 2);
  }
  const crowdTex = new THREE.CanvasTexture(crowdCv);

  const standRoofColors = [0xe10600, 0x0046ad, 0x00aaa0, 0xff8700, 0x7733cc, 0xffd700, 0xe10600, 0x222244];
  const standStep = Math.floor(dmCurve.length / 12);
  for (let gi = 0; gi < 12; gi++) {
    const gp = dmCurve[gi * standStep];
    const gn = dmCurve[(gi * standStep + 1) % dmCurve.length];
    const gdx = gn.x - gp.x, gdz = gn.z - gp.z;
    const gl = Math.hypot(gdx, gdz) || 1;
    const offset = TRACK_HALF_W + 80;
    const gpx = -gdz/gl * offset, gpz = gdx/gl * offset;

    // Base concrete structure
    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(120, 28, 25),
      new THREE.MeshBasicMaterial({ color: 0xc0c4cc })
    );
    stand.position.set(gp.x + gpx, 14, gp.z + gpz);
    stand.lookAt(gp.x, 14, gp.z);
    _trackGroup.add(stand);

    // Crowd plane on the inward face
    const crowd = new THREE.Mesh(
      new THREE.PlaneGeometry(118, 16),
      new THREE.MeshBasicMaterial({ map: crowdTex.clone() })
    );
    const inwardX = (gp.x - (gp.x + gpx));
    const inwardZ = (gp.z - (gp.z + gpz));
    const id = Math.hypot(inwardX, inwardZ) || 1;
    crowd.position.set(
      gp.x + gpx + (inwardX/id) * 13,
      18,
      gp.z + gpz + (inwardZ/id) * 13
    );
    crowd.lookAt(gp.x, 18, gp.z);
    _trackGroup.add(crowd);

    // Coloured roof
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(130, 3, 32),
      new THREE.MeshBasicMaterial({ color: standRoofColors[gi % standRoofColors.length] })
    );
    roof.position.set(gp.x + gpx, 30, gp.z + gpz);
    roof.lookAt(gp.x, 30, gp.z);
    _trackGroup.add(roof);
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  SPONSOR BILLBOARDS (taller, more colourful)                      ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const sponsorList = [
    { txt:'ROLEX',     bg:'#0a5e36', fg:'#ffd700' },
    { txt:'PIRELLI',   bg:'#ffd400', fg:'#000000' },
    { txt:'HEINEKEN',  bg:'#0e8a3a', fg:'#ffffff' },
    { txt:'ARAMCO',    bg:'#0046ad', fg:'#ffffff' },
    { txt:'DHL',       bg:'#ffcc00', fg:'#d40511' },
    { txt:'MSC',       bg:'#003366', fg:'#ffffff' },
    { txt:'ORACLE',    bg:'#c74634', fg:'#ffffff' },
    { txt:'AWS',       bg:'#232f3e', fg:'#ff9900' },
    { txt:'PETRONAS',  bg:'#00aaa0', fg:'#ffffff' },
    { txt:'SHELL',     bg:'#fbce07', fg:'#dd1d21' },
    { txt:'MOBIL 1',   bg:'#0d3c8a', fg:'#ed1c24' },
    { txt:'TAG HEUER', bg:'#000000', fg:'#ffffff' },
  ];
  const sponsorTex = sponsorList.map(s => {
    const cv2 = document.createElement('canvas');
    cv2.width = 256; cv2.height = 64;
    const c2 = cv2.getContext('2d');
    c2.fillStyle = s.bg; c2.fillRect(0,0,256,64);
    c2.fillStyle = s.fg;
    c2.font = '800 38px Arial';
    c2.textAlign='center'; c2.textBaseline='middle';
    c2.fillText(s.txt, 128, 34);
    return new THREE.CanvasTexture(cv2);
  });
  const adSpacing = 30;
  const startBlackoutZone = 25;  // skip billboards in this range around start line
  for (let ai = 0; ai < dmCurve.length; ai += adSpacing) {
    if (ai < startBlackoutZone || ai > dmCurve.length - startBlackoutZone) continue;
    const p  = dmCurve[ai];
    const pn = dmCurve[(ai + 1) % dmCurve.length];
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    for (const side of [+1, -1]) {
      const perX = (-dz/l) * side, perZ = (dx/l) * side;
      const off = TRACK_HALF_W + 22;   // further back from the track edge
      const cx2 = p.x + perX * off;
      const cz2 = p.z + perZ * off;
      const ad = new THREE.Mesh(
        new THREE.PlaneGeometry(7 + Math.random() * 5, 2 + Math.random() * 0.6),  // varied sizes
        new THREE.MeshBasicMaterial({
          map: sponsorTex[((ai/adSpacing|0) + (side>0?0:3)) % sponsorTex.length],
          side: THREE.DoubleSide
        })
      );
      ad.position.set(cx2, 4.0, cz2);
      ad.lookAt(p.x, 4.0, p.z);
      _trackGroup.add(ad);
    }
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  TREES — theme-aware sprites (skipped for Monaco/Bahrain)         ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const _ttheme = _themeFor(dmTrackKey);
  if (!_ttheme.noTrees) {
    const treeCv = document.createElement('canvas');
    treeCv.width = 96; treeCv.height = 160;
    const tcCtx = treeCv.getContext('2d');
    tcCtx.fillStyle = '#3e2a14';
    tcCtx.fillRect(42, 110, 12, 50);
    // Leaf colours — Suzuka = cherry blossom pink, Spa = deep forest, else normal
    const isSpa    = _ttheme.forestGreen;
    const isSuzuka = _ttheme.cherryBlossoms;
    const leafColors = isSuzuka
      ? ['#f48fb1','#f06292','#e91e8c','#fce4ec','#f8bbd0','#ec407a','#ff80ab']
      : isSpa
        ? ['#1b4d10','#266015','#1e5c12','#2d7020','#133a09','#3a8c2a','#1f5511']
        : ['#2d6e1a','#3a8c2a','#266817','#4a9c3a','#5cb84d','#1f5511','#3a7d2a'];
    for (let i = 0; i < 14; i++) {
      const px = 16 + Math.random() * 64;
      const py = 14 + Math.random() * 90;
      const pr = 18 + Math.random() * 18;
      const g = tcCtx.createRadialGradient(px, py, 0, px, py, pr);
      const col = leafColors[(Math.random() * leafColors.length) | 0];
      g.addColorStop(0, col);
      g.addColorStop(0.55, col);
      g.addColorStop(1, 'rgba(20,40,10,0)');
      tcCtx.fillStyle = g;
      tcCtx.beginPath(); tcCtx.arc(px, py, pr, 0, Math.PI*2); tcCtx.fill();
    }
    // Highlight
    for (let i = 0; i < 4; i++) {
      const px = 50 + Math.random() * 30;
      const py = 18 + Math.random() * 50;
      const pr = 8 + Math.random() * 10;
      const g = tcCtx.createRadialGradient(px, py, 0, px, py, pr);
      const hlColor = isSuzuka ? 'rgba(255,200,220,0.5)' : 'rgba(180,230,140,0.45)';
      g.addColorStop(0, hlColor);
      g.addColorStop(1, 'rgba(180,230,140,0)');
      tcCtx.fillStyle = g;
      tcCtx.beginPath(); tcCtx.arc(px, py, pr, 0, Math.PI*2); tcCtx.fill();
    }
    const treeTex = new THREE.CanvasTexture(treeCv);
    const treeMat = new THREE.SpriteMaterial({ map: treeTex, transparent: true });
    // Spa = dense (every 2 steps, both sides), others = every 4 with some skip
    const treeStep  = isSpa ? 2 : 4;
    const skipChance = isSpa ? 0.05 : 0.25;
    for (let ti = 0; ti < dmCurve.length; ti += treeStep) {
      if (Math.random() < skipChance) continue;
      const p  = dmCurve[ti];
      const pn = dmCurve[(ti + 1) % dmCurve.length];
      const dx = pn.x - p.x, dz = pn.z - p.z;
      const l  = Math.hypot(dx, dz) || 1;
      const perX = -dz/l, perZ = dx/l;
      const side = Math.random() < 0.5 ? 1 : -1;
      // Spa trees are closer and denser; Suzuka spread out a bit
      const minOff = isSpa ? 20 : 30;
      const ranOff = isSpa ? 80 : 150;
      const off  = TRACK_HALF_W + minOff + Math.random() * ranOff;
      const h = 12 + Math.random() * (isSpa ? 28 : 18);
      const sp = new THREE.Sprite(treeMat);
      sp.scale.set(h * 0.6, h, 1);
      sp.position.set(p.x + perX * off * side, h/2, p.z + perZ * off * side);
      _trackGroup.add(sp);
    }
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  TYRE-WALL STACKS at every other corner                           ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const tyreStep = Math.floor(dmCurve.length / 10);
  for (let ti = 0; ti < 10; ti++) {
    const p  = dmCurve[ti * tyreStep];
    const pn = dmCurve[(ti * tyreStep + 1) % dmCurve.length];
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    const perX = -dz/l, perZ = dx/l;
    const off = TRACK_HALF_W + 22;
    for (let s = 0; s < 5; s++) {
      const tyre = new THREE.Mesh(
        new THREE.CylinderGeometry(2, 2, 2.5, 12),
        new THREE.MeshBasicMaterial({ color: 0x141414 })
      );
      tyre.position.set(p.x + perX * off + s * 4, 1.7, p.z + perZ * off);
      _trackGroup.add(tyre);
    }
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  DISTANT BUILDINGS (pit garages, towers) — 16 around the world   ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const buildingColors = [0xd0d0d8, 0xc0c8d0, 0xb0b8c0, 0xe0e0e8, 0xa8b0b8, 0xc8c0a8];
  for (let bi = 0; bi < 8; bi++) {
    const step = Math.floor(dmCurve.length / 8);
    const p  = dmCurve[bi * step];
    const pn = dmCurve[(bi * step + 1) % dmCurve.length];
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    const perX = -dz/l, perZ = dx/l;
    const side = (bi % 2 === 0) ? 1 : -1;
    const off  = TRACK_HALF_W + 500 + Math.random() * 300;  // FAR away — 526-826m
    const w = 18 + Math.random() * 22;                       // 18-40m wide
    const h = 30 + Math.random() * 35;                       // 30-65m tall
    const d = 18 + Math.random() * 22;
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color: buildingColors[bi % buildingColors.length] })
    );
    b.position.set(p.x + perX * off * side, h/2, p.z + perZ * off * side);
    _trackGroup.add(b);
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  Start/finish CHECKERED LINE                                      ║
  // ╚════════════════════════════════════════════════════════════════════╝
  (() => {
    const cc2 = document.createElement('canvas');
    cc2.width = 64; cc2.height = 64;
    const ctxx = cc2.getContext('2d');
    for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
      ctxx.fillStyle = (r + col) % 2 === 0 ? '#fff' : '#111';
      ctxx.fillRect(col * 8, r * 8, 8, 8);
    }
    const tex = new THREE.CanvasTexture(cc2);
    const p   = dmCurve[0], pn = dmCurve[5];
    const tw  = pn.x - p.x, tz2 = pn.z - p.z;
    const ln  = Math.hypot(tw, tz2) || 1;
    const fwd = { x: tw/ln, z: tz2/ln };
    const per = { x: -tz2/ln, z: tw/ln };
    const hw  = TRACK_HALF_W, d = 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      p.x - per.x*hw, 0.56, p.z - per.z*hw,
      p.x + per.x*hw, 0.56, p.z + per.z*hw,
      p.x + per.x*hw + fwd.x*d, 0.56, p.z + per.z*hw + fwd.z*d,
      p.x - per.x*hw + fwd.x*d, 0.56, p.z - per.z*hw + fwd.z*d,
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1], 2));
    geo.setIndex([0,1,2, 0,2,3]);
    _trackGroup.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })));
  })();

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  LAMPPOSTS — tall poles with yellow lights every ~50m              ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const lampStep = Math.floor(dmCurve.length / 30);
  const lampPole = new THREE.MeshBasicMaterial({ color: 0x222226 });
  const lampLight = new THREE.MeshBasicMaterial({ color: 0xfff4a0 });
  for (let li = 0; li < 30; li++) {
    const p  = dmCurve[li * lampStep];
    const pn = dmCurve[(li * lampStep + 1) % dmCurve.length];
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    const perX = -dz/l, perZ = dx/l;
    for (const side of [+1, -1]) {
      const off = TRACK_HALF_W + 11;
      const px  = p.x + perX * off * side;
      const pz  = p.z + perZ * off * side;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 8, 6), lampPole);
      pole.position.set(px, 4, pz);
      _trackGroup.add(pole);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), lampLight);
      bulb.position.set(px, 8.4, pz);
      _trackGroup.add(bulb);
    }
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  PIT LANE GARAGES — row of colourful team garages near start/fin   ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const teamColors = [
    0xe10600, 0x3671c6, 0xff8000, 0x27f4d2, 0x358c75,
    0x6692ff, 0xb6babd, 0x52e252, 0xff5555, 0x37bedd
  ];
  // Position: alongside the first ~10 curve points (start straight)
  for (let gi = 0; gi < 10; gi++) {
    const p  = dmCurve[gi * 3];
    const pn = dmCurve[(gi * 3 + 1) % dmCurve.length];
    const dx = pn.x - p.x, dz = pn.z - p.z;
    const l  = Math.hypot(dx, dz) || 1;
    const perX = -dz/l, perZ = dx/l;
    const off = TRACK_HALF_W + 26;
    const px  = p.x + perX * off;
    const pz  = p.z + perZ * off;
    const garage = new THREE.Mesh(
      new THREE.BoxGeometry(14, 8, 10),
      new THREE.MeshBasicMaterial({ color: teamColors[gi % teamColors.length] })
    );
    garage.position.set(px, 4, pz);
    garage.lookAt(p.x, 4, p.z);
    _trackGroup.add(garage);
  }

  // ╔════════════════════════════════════════════════════════════════════╗
  // ║  YELLOW APEX CONES at sharper corners                             ║
  // ╚════════════════════════════════════════════════════════════════════╝
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
  for (let ci = 0; ci < dmCurve.length; ci += 5) {
    const prev = dmCurve[(ci - 5 + dmCurve.length) % dmCurve.length];
    const curr = dmCurve[ci];
    const next = dmCurve[(ci + 5) % dmCurve.length];
    const v1x = curr.x - prev.x, v1z = curr.z - prev.z;
    const v2x = next.x - curr.x, v2z = next.z - curr.z;
    const dot = (v1x*v2x + v1z*v2z) / ((Math.hypot(v1x,v1z) || 1) * (Math.hypot(v2x,v2z) || 1));
    if (dot < 0.92) {              // tight-ish corner — place a cone
      const dx = next.x - prev.x, dz = next.z - prev.z;
      const l  = Math.hypot(dx, dz) || 1;
      const perX = -dz/l, perZ = dx/l;
      // Detect inside-of-curve direction by cross product sign
      const cross = v1x*v2z - v1z*v2x;
      const side = cross > 0 ? +1 : -1;
      const off  = TRACK_HALF_W + 1.5;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 8), coneMat);
      cone.position.set(curr.x + perX * off * side, 0.8, curr.z + perZ * off * side);
      _trackGroup.add(cone);
    }
  }

  try { _buildTrackEnvironment(trackKey); } catch(e) { console.error('[buildDMTrack] environment error for', trackKey, e); }
  console.log(`[buildDMTrack] v120 built ${_trackGroup.children.length} objects for "${trackKey}"`);
}




// ── Per-track special environment elements ────────────────────────────────────
function _buildTrackEnvironment(trackKey) {
  const theme = _themeFor(trackKey);

  // ── Helper: sprite from canvas ──────────────────────────────────────────
  function makeSprite(drawFn, w, h) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    drawFn(cv.getContext('2d'), w, h);
    return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true });
  }

  // ── Helper: place objects evenly around the track curve ─────────────────
  function eachCurvePoint(step, skipChance, fn) {
    for (let i = 0; i < dmCurve.length; i += step) {
      if (Math.random() < skipChance) continue;
      const p  = dmCurve[i];
      const pn = dmCurve[(i + 1) % dmCurve.length];
      const dx = pn.x - p.x, dz = pn.z - p.z;
      const l  = Math.hypot(dx, dz) || 1;
      fn(p, { x:-dz/l, z:dx/l }, i);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🇮🇹  MONZA — Italian tricolor kerbs + Italian flag banners
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'monza') {
    // Replace every 3rd kerb stripe with Italian tricolor
    const triColors = [0x009246, 0xffffff, 0xce2b37];
    const stripeLen = Math.floor(dmCurve.length / 50);
    for (let si = 0; si < 50; si++) {
      if (si % 3 !== 0) continue;                         // only every 3rd stripe
      const seg = [];
      for (let q = 0; q <= stripeLen; q++)
        seg.push(dmCurve[(si * stripeLen + q) % dmCurve.length]);
      if (seg.length < 2) continue;
      _trackGroup.add(new THREE.Mesh(
        makeRibbon(seg, TRACK_HALF_W + 4, 0.56),
        new THREE.MeshBasicMaterial({ color: triColors[(si/3) % 3], side: THREE.DoubleSide })
      ));
    }
    // Italian flag banners on 4 grandstand roofs
    const flagMat = makeSprite((c, w, h) => {
      c.fillStyle = '#009246'; c.fillRect(0,0,w/3,h);
      c.fillStyle = '#ffffff'; c.fillRect(w/3,0,w/3,h);
      c.fillStyle = '#ce2b37'; c.fillRect(2*w/3,0,w/3,h);
    }, 192, 64);
    [0, 3, 6, 9].forEach(gi => {
      const step = Math.floor(dmCurve.length / 12);
      const p = dmCurve[gi * step];
      const pn = dmCurve[(gi * step + 1) % dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const off = TRACK_HALF_W + 80;
      const sp = new THREE.Sprite(flagMat);
      sp.scale.set(30, 12, 1);
      sp.position.set(p.x + (-dz/l)*off, 38, p.z + (dx/l)*off);
      _trackGroup.add(sp);
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🇬🇧  SILVERSTONE — overcast, Union Jack banners, extra stands
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'silverstone') {
    // Union Jack flag sprites on alternate grandstand roofs
    const ukMat = makeSprite((c, w, h) => {
      c.fillStyle = '#012169'; c.fillRect(0,0,w,h);
      // White diagonals
      c.strokeStyle='#fff'; c.lineWidth=h*0.22;
      c.beginPath(); c.moveTo(0,0); c.lineTo(w,h); c.stroke();
      c.beginPath(); c.moveTo(w,0); c.lineTo(0,h); c.stroke();
      // Red diagonals
      c.strokeStyle='#C8102E'; c.lineWidth=h*0.12;
      c.beginPath(); c.moveTo(0,0); c.lineTo(w,h); c.stroke();
      c.beginPath(); c.moveTo(w,0); c.lineTo(0,h); c.stroke();
      // White cross
      c.fillStyle='#fff'; c.fillRect(0,h*0.38,w,h*0.24);
      c.fillRect(w*0.38,0,w*0.24,h);
      // Red cross
      c.fillStyle='#C8102E'; c.fillRect(0,h*0.42,w,h*0.16);
      c.fillRect(w*0.42,0,w*0.16,h);
    }, 192, 128);
    [0,2,4,6,8,10].forEach(gi => {
      const step = Math.floor(dmCurve.length / 12);
      const p = dmCurve[gi * step];
      const pn = dmCurve[(gi * step + 1) % dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const off = TRACK_HALF_W + 82;
      const sp = new THREE.Sprite(ukMat);
      sp.scale.set(28, 18, 1);
      sp.position.set(p.x + (-dz/l)*off, 38, p.z + (dx/l)*off);
      _trackGroup.add(sp);
    });
    // Extra stands on opposite side (6 more)
    const greyRoofMat = new THREE.MeshBasicMaterial({ color: 0x888ea0 });
    for (let gi = 0; gi < 6; gi++) {
      const step = Math.floor(dmCurve.length / 6);
      const p  = dmCurve[gi * step + Math.floor(step/2)];
      const pn = dmCurve[(gi * step + Math.floor(step/2) + 1) % dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const off = TRACK_HALF_W + 85;
      const side = -1;   // opposite side
      const perX = (-dz/l)*side, perZ = (dx/l)*side;
      const stand = new THREE.Mesh(new THREE.BoxGeometry(110,22,20),
        new THREE.MeshBasicMaterial({ color: 0xb0b4bc }));
      stand.position.set(p.x+perX*off, 11, p.z+perZ*off);
      stand.lookAt(p.x, 11, p.z);
      _trackGroup.add(stand);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(120,3,26), greyRoofMat);
      roof.position.set(p.x+perX*off, 24, p.z+perZ*off);
      roof.lookAt(p.x, 24, p.z);
      _trackGroup.add(roof);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🏙️  MONACO — city buildings tight to the track, harbor panels, no grass
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'monaco') {
    // Dense apartment blocks RIGHT next to the track (offset 30-80)
    const monacoColors = [0xdce0e8, 0xcfd4dc, 0xe4e0d4, 0xd4d0c8, 0xc8ccd8, 0xe0dcd0, 0xf0ece4];
    eachCurvePoint(6, 0.15, (p, per) => {
      const side = Math.random() < 0.5 ? 1 : -1;
      const off = TRACK_HALF_W + 28 + Math.random() * 50;
      const w = 16 + Math.random() * 18;
      const h = 20 + Math.random() * 50;
      const d = 14 + Math.random() * 12;
      const col = monacoColors[(Math.random()*monacoColors.length)|0];
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ color: col }));
      b.position.set(p.x + per.x*off*side, h/2, p.z + per.z*off*side);
      _trackGroup.add(b);
      // Windows texture overlay
      const winMat = makeSprite((c2, w2, h2) => {
        c2.fillStyle='rgba(0,0,0,0)'; c2.fillRect(0,0,w2,h2);
        c2.fillStyle='rgba(255,240,150,0.85)';
        const cols=3+((w*0.5)|0), rows=4+((h*0.2)|0);
        for(let r=0;r<rows;r++) for(let cc2=0;cc2<cols;cc2++) {
          if(Math.random()<0.35) continue;
          c2.fillRect(6+cc2*(w2/cols), 6+r*(h2/rows), w2/cols-4, h2/rows-4);
        }
      }, 64, 128);
      const win = new THREE.Sprite(winMat);
      win.scale.set(w, h, 1);
      win.position.set(p.x + per.x*off*side, h/2, p.z + per.z*off*side);
      _trackGroup.add(win);
    });
    // Harbor blue ad panels (CASINO, GRAND HOTEL, etc.)
    const monacoAds = [
      { txt:'CASINO', bg:'#c8a020', fg:'#1a1208' },
      { txt:'GRAND\nHOTEL', bg:'#1a3060', fg:'#ffffff' },
      { txt:'FAIRMONT', bg:'#c8a020', fg:'#1a1208' },
      { txt:'PORT DE\nMONACO', bg:'#0050a0', fg:'#ffffff' },
      { txt:'SOCIÉTÉ\nDES BAINS', bg:'#2a5030', fg:'#ffffff' },
    ];
    eachCurvePoint(20, 0.3, (p, per, i) => {
      const ad = monacoAds[(i/20|0) % monacoAds.length];
      const mat = makeSprite((c2, w2, h2) => {
        c2.fillStyle = ad.bg; c2.fillRect(0,0,w2,h2);
        c2.fillStyle = ad.fg;
        c2.font = '700 20px Arial'; c2.textAlign='center'; c2.textBaseline='middle';
        c2.fillText(ad.txt.replace('\n',' '), w2/2, h2/2);
      }, 192, 64);
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 18;
      const sp = new THREE.Sprite(mat);
      sp.scale.set(12, 5, 1);
      sp.position.set(p.x+per.x*off*side, 5, p.z+per.z*off*side);
      _trackGroup.add(sp);
    });
    // Harbor water strip on one side (flat teal plane)
    eachCurvePoint(12, 0.6, (p, per) => {
      const off = TRACK_HALF_W + 140;
      const water = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 50),
        new THREE.MeshBasicMaterial({ color: 0x0070c0 })
      );
      water.rotation.x = -Math.PI/2;
      water.position.set(p.x + per.x*off, 0.1, p.z + per.z*off);
      _trackGroup.add(water);
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🏜️  BAHRAIN — sand dunes, desert buildings, palm tree silhouettes
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'bahrain') {
    // Sand dune mounds (flattened spheres)
    for (let di = 0; di < dmCurve.length; di += 8) {
      if (Math.random() < 0.4) continue;
      const p  = dmCurve[di];
      const pn = dmCurve[(di+1)%dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 50 + Math.random() * 200;
      const w = 40 + Math.random()*60, h = 6 + Math.random()*10;
      const dune = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xc8a855 + ((Math.random()*0x101010)|0) })
      );
      dune.scale.set(w, h, w*0.6);
      dune.position.set(p.x + (-dz/l)*off*side, 0, p.z + (dx/l)*off*side);
      _trackGroup.add(dune);
    }
    // Desert-coloured buildings (low, sandstone)
    for (let bi = 0; bi < 10; bi++) {
      const step = Math.floor(dmCurve.length / 10);
      const p  = dmCurve[bi * step];
      const pn = dmCurve[(bi*step+1)%dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const side = (bi%2===0)?1:-1;
      const off = TRACK_HALF_W + 300 + Math.random()*200;
      const w = 25+Math.random()*20, h = 12+Math.random()*18, d = 20+Math.random()*15;
      const sandCol = [0xd4b880,0xc8a868,0xe0c890,0xb89858][(bi%4)];
      const b = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
        new THREE.MeshBasicMaterial({ color: sandCol }));
      b.position.set(p.x+(-dz/l)*off*side, h/2, p.z+(dx/l)*off*side);
      _trackGroup.add(b);
    }
    // Palm tree sprites
    const palmMat = makeSprite((c2, w2, h2) => {
      // Trunk
      c2.fillStyle = '#6b4423';
      c2.fillRect(w2/2-4, h2*0.4, 8, h2*0.6);
      // Fronds
      const frondCols = ['#3a8c1a','#4a9c2a','#2e7010'];
      for (let f = 0; f < 7; f++) {
        const angle = (f/7)*Math.PI*2;
        c2.strokeStyle = frondCols[f%3]; c2.lineWidth = 5;
        c2.beginPath();
        c2.moveTo(w2/2, h2*0.38);
        c2.quadraticCurveTo(
          w2/2 + Math.cos(angle)*50, h2*0.38 + Math.sin(angle)*22,
          w2/2 + Math.cos(angle)*80, h2*0.38 + Math.sin(angle)*36
        );
        c2.stroke();
      }
    }, 160, 200);
    eachCurvePoint(10, 0.5, (p, per) => {
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 60 + Math.random()*120;
      const h = 18 + Math.random()*10;
      const sp = new THREE.Sprite(palmMat);
      sp.scale.set(h*0.8, h, 1);
      sp.position.set(p.x+per.x*off*side, h/2, p.z+per.z*off*side);
      _trackGroup.add(sp);
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🌸  SUZUKA — cherry blossom petal ground scatter + torii-style arch
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'suzuka') {
    // Fallen petal patches on the grass
    const petalMat = makeSprite((c2, w2, h2) => {
      const pinks = ['rgba(248,180,200,0.7)','rgba(240,150,175,0.6)','rgba(255,200,215,0.7)'];
      for (let i = 0; i < 60; i++) {
        const px = Math.random()*w2, py = Math.random()*h2;
        const pr = 2 + Math.random()*5;
        c2.fillStyle = pinks[(Math.random()*3)|0];
        c2.beginPath(); c2.ellipse(px,py,pr,pr*0.6,Math.random()*Math.PI,0,Math.PI*2); c2.fill();
      }
    }, 128, 128);
    eachCurvePoint(8, 0.5, (p, per) => {
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 20 + Math.random()*60;
      const sp = new THREE.Sprite(petalMat);
      sp.scale.set(30, 30, 1);
      sp.position.set(p.x+per.x*off*side, 0.3, p.z+per.z*off*side);
      sp.rotation.z = Math.random()*Math.PI*2;
      _trackGroup.add(sp);
    });
    // Red torii-style gate at start/finish
    const toriiRed = new THREE.MeshBasicMaterial({ color: 0xcc2200 });
    const p0 = dmCurve[0];
    const torii = new THREE.Group();
    // Two pillars
    [-18, 18].forEach(xo => {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 28, 8), toriiRed);
      pillar.position.set(xo, 14, 0);
      torii.add(pillar);
    });
    // Top beam
    const top = new THREE.Mesh(new THREE.BoxGeometry(44, 3.5, 3), toriiRed);
    top.position.set(0, 27, 0);
    torii.add(top);
    // Crossbar
    const cross = new THREE.Mesh(new THREE.BoxGeometry(40, 2.5, 2.5), toriiRed);
    cross.position.set(0, 20, 0);
    torii.add(cross);
    torii.position.set(p0.x, 0, p0.z);
    _trackGroup.add(torii);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ─────────────────────────────────────────────────────────────────────────
  // Helper: '#rrggbb' → 'rgba(r,g,b,a)'
  function hexToRgba(hex, a) {
    const r = parseInt(hex.slice(1,3),16);
    const g = parseInt(hex.slice(3,5),16);
    const b = parseInt(hex.slice(5,7),16);
    return `rgba(${r},${g},${b},${a})`;
  }

  // 🌃  SINGAPORE — neon signs, city silhouette buildings with lit windows
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'singapore') {
    const neonAds = [
      { txt:'MARINA\nBAY', bg:'#0a0a20', fg:'#00ffff', glow:'#00ffff' },
      { txt:'SINGAPORE', bg:'#100510', fg:'#ff00aa', glow:'#ff00aa' },
      { txt:'F1 NIGHT\nRACE', bg:'#080020', fg:'#ffd700', glow:'#ffd700' },
      { txt:'GARDENS\nBAY', bg:'#001008', fg:'#00ff88', glow:'#00ff88' },
      { txt:'SG50', bg:'#200010', fg:'#ff4488', glow:'#ff4488' },
    ];
    eachCurvePoint(15, 0.2, (p, per, i) => {
      const ad = neonAds[(i/15|0) % neonAds.length];
      const mat = makeSprite((c2, w2, h2) => {
        c2.fillStyle = ad.bg; c2.fillRect(0,0,w2,h2);
        // Glow halo
        const grd = c2.createRadialGradient(w2/2, h2/2, 0, w2/2, h2/2, w2/2);
        grd.addColorStop(0, hexToRgba(ad.glow, 0.40));
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        c2.fillStyle = grd;
        c2.fillRect(0,0,w2,h2);
        c2.fillStyle = ad.fg;
        c2.font = '700 22px Arial'; c2.textAlign='center'; c2.textBaseline='middle';
        c2.shadowBlur = 12; c2.shadowColor = ad.glow;
        c2.fillText(ad.txt.replace('\n',' '), w2/2, h2/2);
      }, 192, 80);
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 22;
      const sp = new THREE.Sprite(mat);
      sp.scale.set(16, 7, 1);
      sp.position.set(p.x+per.x*off*side, 6, p.z+per.z*off*side);
      _trackGroup.add(sp);
    });
    // Tall city buildings with lit-window texture
    const cityBldgColors = [0x1a1a2e, 0x16213e, 0x0f3460, 0x1a1a28, 0x222244];
    for (let bi = 0; bi < 12; bi++) {
      const step = Math.floor(dmCurve.length / 12);
      const p  = dmCurve[bi * step];
      const pn = dmCurve[(bi*step+1)%dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const side = (bi%2===0)?1:-1;
      const off = TRACK_HALF_W + 200 + Math.random()*400;
      const w = 20+Math.random()*30, h = 60+Math.random()*120, d = 20+Math.random()*25;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
        new THREE.MeshBasicMaterial({ color: cityBldgColors[bi%5] }));
      b.position.set(p.x+(-dz/l)*off*side, h/2, p.z+(dx/l)*off*side);
      _trackGroup.add(b);
      // Window lights overlay
      const winMat = makeSprite((c2, w2, h2) => {
        c2.fillStyle='rgba(0,0,0,0)'; c2.fillRect(0,0,w2,h2);
        const cols = 3+((w*0.3)|0), rows = 6+((h*0.05)|0);
        for(let r=0;r<rows;r++) for(let cc=0;cc<cols;cc++) {
          if(Math.random()<0.30) continue;
          const bright = Math.random();
          if(bright < 0.6) c2.fillStyle = 'rgba(255,240,150,0.9)';
          else if(bright<0.8) c2.fillStyle = 'rgba(150,200,255,0.85)';
          else c2.fillStyle = 'rgba(255,120,40,0.8)';
          c2.fillRect(4+cc*(w2/cols), 4+r*(h2/rows), w2/cols-3, h2/rows-3);
        }
      }, 64, 128);
      const win = new THREE.Sprite(winMat);
      win.scale.set(w, h, 1);
      win.position.set(p.x+(-dz/l)*off*side, h/2, p.z+(dx/l)*off*side);
      _trackGroup.add(win);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🌻  HUNGARORING — sunflower field sprites in the mid-distance
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'hungaroring') {
    const sunflowerMat = makeSprite((c2, w2, h2) => {
      // Stem
      c2.strokeStyle='#4a7a1a'; c2.lineWidth=5;
      c2.beginPath(); c2.moveTo(w2/2, h2); c2.lineTo(w2/2, h2*0.38); c2.stroke();
      // Petals
      c2.fillStyle = '#ffd700';
      for (let p = 0; p < 12; p++) {
        const a = (p/12)*Math.PI*2;
        c2.beginPath();
        c2.ellipse(w2/2 + Math.cos(a)*18, h2*0.35 + Math.sin(a)*18, 9, 5, a, 0, Math.PI*2);
        c2.fill();
      }
      // Centre seed disc
      c2.fillStyle = '#3a1a00';
      c2.beginPath(); c2.arc(w2/2, h2*0.35, 13, 0, Math.PI*2); c2.fill();
      c2.fillStyle = '#5c3010';
      c2.beginPath(); c2.arc(w2/2, h2*0.35, 9, 0, Math.PI*2); c2.fill();
    }, 96, 160);
    // Large field patches
    eachCurvePoint(5, 0.55, (p, per) => {
      const side = Math.random()<0.5?1:-1;
      const off = TRACK_HALF_W + 80 + Math.random()*180;
      const h2 = 8 + Math.random()*7;
      const sp = new THREE.Sprite(sunflowerMat);
      sp.scale.set(h2*0.6, h2, 1);
      sp.position.set(p.x+per.x*off*side, h2/2, p.z+per.z*off*side);
      _trackGroup.add(sp);
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 🌲  SPA — rolling hills suggestion (raised terrain mounds behind treeline)
  // ─────────────────────────────────────────────────────────────────────────
  if (trackKey === 'spa') {
    for (let hi = 0; hi < 16; hi++) {
      const step = Math.floor(dmCurve.length / 16);
      const p  = dmCurve[hi * step];
      const pn = dmCurve[(hi*step+1)%dmCurve.length];
      const dx = pn.x-p.x, dz = pn.z-p.z, l = Math.hypot(dx,dz)||1;
      const side = (hi%2===0)?1:-1;
      const off = TRACK_HALF_W + 200 + Math.random()*150;
      const w = 120+Math.random()*100, h = 30+Math.random()*40;
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 5),
        new THREE.MeshBasicMaterial({ color: 0x2a5a1c + ((hi%4)*0x040804) })
      );
      hill.scale.set(w, h, w*0.7);
      hill.position.set(p.x+(-dz/l)*off*side, 0, p.z+(dx/l)*off*side);
      _trackGroup.add(hill);
    }
  }

  // ── BRAKE MARKER BOARDS — 150 / 100 / 50 signs before every braking zone ──
  // Uses the real per-track braking-zone data (TRACK_DATA[track].braking).
  const braking = (TRACK_DATA[trackKey] && TRACK_DATA[trackKey].braking) || [];
  const Ncurve = dmCurve.length;
  for (const bz of braking) {
    [['150', 0.024], ['100', 0.016], ['50', 0.008]].forEach(([label, back]) => {
      let tPos = bz.s - back;
      if (tPos < 0) tPos += 1;
      const bi = Math.floor(tPos * (Ncurve - 1));
      const p  = dmCurve[bi];
      const pn = dmCurve[(bi + 1) % Ncurve];
      const dx = pn.x - p.x, dz = pn.z - p.z, l = Math.hypot(dx, dz) || 1;
      // Board texture: red panel with big white number
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 96;
      const c = cv.getContext('2d');
      c.fillStyle = '#cc0400'; c.fillRect(0, 0, 128, 96);
      c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.strokeRect(3, 3, 122, 90);
      c.fillStyle = '#ffffff'; c.font = '900 52px Arial';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, 64, 50);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(7, 5),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 4, 6),
        new THREE.MeshBasicMaterial({ color: 0x888890 })
      );
      const bx = p.x + (-dz/l) * (TRACK_HALF_W + 9);
      const bzz = p.z + ( dx/l) * (TRACK_HALF_W + 9);
      post.position.set(bx, 2, bzz);
      board.position.set(bx, 6.2, bzz);
      board.lookAt(p.x, 6.2, p.z);
      _trackGroup.add(post);
      _trackGroup.add(board);
    });
  }
}

// ── 3D Car Model ──────────────────────────────────────────────────────────────
// Soft elliptical contact shadow — sells "the car is ON the road" better than
// shadow maps ever could here (the track is unlit MeshBasicMaterial, which
// cannot receive real shadows).
function _makeBlobShadow(len, wid, opacity) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0,   'rgba(0,0,0,0.85)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
  g.addColorStop(1,   'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.beginPath(); c.ellipse(64, 64, 62, 62, 0, 0, Math.PI*2); c.fill();
  const tex = new THREE.CanvasTexture(cv);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(wid, len),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: opacity,
                                  depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;              // just above the track surface, below the car
  m.renderOrder = 2;
  return m;
}

function buildCarMesh() {
  if (_carGroup) { _scene.remove(_carGroup); }
  _carGroup = new THREE.Group();
  _carBody  = new THREE.Group();    // roll/pitch animates this inner group only
  _carGroup.add(_carBody);
  _carGroup.add(_makeBlobShadow(18, 9, 0.55));
  _scene.add(_carGroup);

  // If cached → clone and use immediately
  if (_dmCarModel) {
    const inst = _dmCarModel.clone(true);
    _carBody.add(inst);
    _spawnAICars();
    _dmStartCountdown();
    return;
  }

  // Place a small low-poly placeholder while the GLB loads
  const tmpMat = new THREE.MeshLambertMaterial({ color: 0x222230 });
  const tmpCar = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 10), tmpMat);
  tmpCar.position.y = 0.8;
  tmpCar.name = '__dmCarTmp';
  _carBody.add(tmpCar);

  if (_dmCarLoading) return;
  if (typeof THREE.GLTFLoader === 'undefined') {
    console.warn('[driver-mode] GLTFLoader missing — using placeholder car.');
    return;
  }
  _dmCarLoading = true;
  const loader = new THREE.GLTFLoader();
  loader.load(
    'assets/rb19.glb',
    (gltf) => {
      const car = gltf.scene;
      // Scale model so the car is ~16 world-units long
      const bbox = new THREE.Box3().setFromObject(car);
      const sz   = new THREE.Vector3(); bbox.getSize(sz);
      const targetLen = 16.0;
      const longestDim = Math.max(sz.x, sz.z);
      const scale = targetLen / longestDim;
      car.scale.setScalar(scale);
      // Re-bbox after scaling, position so bottom sits on y=0 and centred X/Z
      const bb2 = new THREE.Box3().setFromObject(car);
      const sz2 = new THREE.Vector3(); bb2.getSize(sz2);
      const ct2 = new THREE.Vector3(); bb2.getCenter(ct2);
      car.position.x = -ct2.x;
      car.position.y = -bb2.min.y + 0.55;   // sit ON the raised track surface (y=0.50)
      car.position.z = -ct2.z;
      // Align GLB so its nose points at LOCAL -Z (the carGroup transform
      // rotates local -Z to world +X — the direction the car moves at angle=0).
      // The Sketchfab RB19 GLB faces +X by default → rotate +90° around Y.
      if (sz.x > sz.z) {
        car.rotation.y = Math.PI / 2;
      } else {
        // GLB already long-along-Z; flip 180° so its nose lands on -Z.
        car.rotation.y = Math.PI;
      }

      // Enable shadows on all meshes
      car.traverse(obj => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material && obj.material.isMeshStandardMaterial) {
            obj.material.envMapIntensity = 0.85;
          }
        }
      });
      _dmCarModel = car;

      // Swap into all live car groups (just this one for now)
      if (_carBody) {
        const tmp = _carBody.getObjectByName('__dmCarTmp');
        if (tmp) _carBody.remove(tmp);
        _carBody.add(_dmCarModel.clone(true));
      }
      _dmCarLoading = false;
      console.log('[driver-mode] RB19 model loaded.');
      _spawnAICars();
      _dmStartCountdown();
    },
    undefined,
    (err) => {
      console.error('[driver-mode] RB19 load failed:', err);
      _dmCarLoading = false;
    }
  );
  // _steeringWheel disabled for GLB (no easy mesh ID); cockpit HUD still works.
  _steeringWheel = null;
}

// ── Cockpit interior (steering wheel + dash + halo + tub walls) ───────────────
// NOTE: car local +Z = world -forward. Cockpit camera at local z≈-2, looks toward
// local -Z (world +forward = direction of motion). All interior elements go at
// local NEGATIVE Z so they appear ahead of the camera.
function buildCockpitInterior() {
  const driver = (typeof DRIVER_GRID !== 'undefined' && typeof selectedDriverIdx !== 'undefined')
    ? DRIVER_GRID[selectedDriverIdx] : null;
  const teamHex   = driver?.color  || '#e8002d';
  const accentHex = driver?.accent || '#ffffff';

  const carbonMat = new THREE.MeshPhongMaterial({ color: 0x111111, shininess: 80 });
  const goldMat   = new THREE.MeshPhongMaterial({ color: 0xffd700, shininess: 200 });
  const teamMat2  = new THREE.MeshPhongMaterial({ color: new THREE.Color(teamHex), shininess: 60 });

  // ── STEERING WHEEL ─────────────────────────────────────────────────────────
  // Camera is at local z≈-2, wheel at z=-9 = 7 units ahead.
  // rotation.x = -0.4: top of wheel tilts toward +Z (toward camera/driver). ✓
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 5.2, -9);
  wheelGroup.rotation.x = -0.4;

  // Rim — medium grey with emissive so it's always visible in dark cockpit
  wheelGroup.add(new THREE.Mesh(
    new THREE.TorusGeometry(3.0, 0.22, 12, 48),
    new THREE.MeshPhongMaterial({ color: 0x666666, emissive: 0x222222, emissiveIntensity: 0.5, shininess: 120, specular: 0xaaaaaa })
  ));

  // Three spokes — slightly emissive
  const spokeMat = new THREE.MeshPhongMaterial({ color: 0x555555, emissive: 0x1a1a1a, emissiveIntensity: 0.4, shininess: 80 });
  const sp1 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.0, 0.18), spokeMat);
  sp1.position.set(0, 1.5, 0); wheelGroup.add(sp1);
  const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.8, 0.18), spokeMat);
  sp2.position.set(-1.4, -1.0, 0); sp2.rotation.z = 0.52; wheelGroup.add(sp2);
  const sp3 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.8, 0.18), spokeMat);
  sp3.position.set(1.4, -1.0, 0); sp3.rotation.z = -0.52; wheelGroup.add(sp3);

  // Hub
  wheelGroup.add(new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.4, 0.3),
    new THREE.MeshPhongMaterial({ color: 0x1a1a1a, shininess: 30 })
  ));

  // Hub display (team colour) — glows brightly like an F1 wheel display
  const disp = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.9, 0.05),
    new THREE.MeshPhongMaterial({ color: new THREE.Color(teamHex), emissive: new THREE.Color(teamHex), emissiveIntensity: 0.7 })
  );
  disp.position.set(0, 0, 0.18);
  wheelGroup.add(disp);

  // Paddle shifters (behind rim)
  const padMat = new THREE.MeshPhongMaterial({ color: 0x333333, shininess: 60 });
  const rPad = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.25), padMat);
  rPad.position.set(2.5, -0.35, -0.3); wheelGroup.add(rPad);
  const lPad = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.25), padMat);
  lPad.position.set(-2.5, -0.35, -0.3); wheelGroup.add(lPad);

  // Steering column (points toward camera = local +Z from wheel)
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 3.5, 8), carbonMat);
  col.position.set(0, -1.9, 0.5); col.rotation.x = Math.PI / 2;
  wheelGroup.add(col);

  _carGroup.add(wheelGroup);
  _steeringWheel = wheelGroup;

  // ── DASHBOARD / TUB RIM ────────────────────────────────────────────────────
  // Panel below steering wheel, angled toward driver
  const dashPanel = new THREE.Mesh(
    new THREE.BoxGeometry(10, 1.6, 4),
    carbonMat
  );
  dashPanel.position.set(0, 3.0, -7);
  dashPanel.rotation.x = 0.25; // angle front edge down
  _carGroup.add(dashPanel);

  // Dash top lip
  const dashLip = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 0.4), carbonMat);
  dashLip.position.set(0, 4.0, -5);
  _carGroup.add(dashLip);

  // Team colour accent strip on dash
  const dashAccent = new THREE.Mesh(new THREE.BoxGeometry(8, 0.3, 3.8), teamMat2);
  dashAccent.position.set(0, 3.8, -7);
  dashAccent.rotation.x = 0.25;
  _carGroup.add(dashAccent);

  // ── TUB SIDE WALLS ─────────────────────────────────────────────────────────
  // Visible at the periphery on left and right
  const wallGeo = new THREE.BoxGeometry(0.7, 5, 10);
  const lWall = new THREE.Mesh(wallGeo, carbonMat);
  lWall.position.set(-5.5, 6, -7);
  _carGroup.add(lWall);
  const rWall = new THREE.Mesh(wallGeo, carbonMat);
  rWall.position.set(5.5, 6, -7);
  _carGroup.add(rWall);

  // Team accent stripes on walls
  const lStripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 5, 10), teamMat2);
  lStripe.position.set(-5.2, 6, -7);
  _carGroup.add(lStripe);
  const rStripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 5, 10), teamMat2);
  rStripe.position.set(5.2, 6, -7);
  _carGroup.add(rStripe);

  // ── COCKPIT HALO (for cockpit view) ───────────────────────────────────────
  // Camera at local z=-2, looking toward z=-infinity. Halo at z=-11 (9 units ahead).
  // Arch: left base (-4.5, 8, -8), peak (0, 13, -12), right base (4.5, 8, -8)
  const haloCockpit = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-4.5, 8,  -8),
    new THREE.Vector3(0,    13, -12),
    new THREE.Vector3(4.5,  8,  -8)
  );
  const haloCockpitGeo = new THREE.TubeGeometry(haloCockpit, 20, 0.42, 8, false);
  _carGroup.add(new THREE.Mesh(haloCockpitGeo, goldMat));

  // Halo pillars (base attachment points)
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.42, 2.5, 8);
  const lPillar = new THREE.Mesh(pillarGeo, goldMat);
  lPillar.position.set(-4.5, 6.8, -8); _carGroup.add(lPillar);
  const rPillar = new THREE.Mesh(pillarGeo, goldMat);
  rPillar.position.set(4.5, 6.8, -8); _carGroup.add(rPillar);
}

// ── Scene init ────────────────────────────────────────────────────────────────
function initScene(canvasEl) {
  // ── Renderer ─────────────────────────────────────────────────────────
  _renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true });
  _renderer.setSize(VIEW_W, VIEW_H);
  _renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Filmic tone mapping — richer colours, soft highlight rolloff like real game engines
  _renderer.toneMapping = THREE.ACESFilmicToneMapping;
  _renderer.toneMappingExposure = 1.25;
  try { _renderer.outputColorSpace = THREE.SRGBColorSpace; } catch(e){}

  _scene = new THREE.Scene();

  // ── PER-TRACK SKY DOME (gradient + clouds from theme) ────────────────
  const _theme = _themeFor(dmTrackKey || 'monza');
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024; skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  {
    const sc = _theme.sky;
    const g = skyCtx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0,    sc[0]);
    g.addColorStop(0.35, sc[1]);
    g.addColorStop(0.75, sc[2]);
    g.addColorStop(1,    sc[3]);
    skyCtx.fillStyle = g;
    skyCtx.fillRect(0, 0, 1024, 512);
  }
  if (_theme.night) {
    // Stars for Singapore
    for (let i = 0; i < 350; i++) {
      const alpha = (0.3 + Math.random() * 0.7).toFixed(2);
      const size  = Math.random() < 0.08 ? 2 : 1;
      skyCtx.fillStyle = `rgba(255,255,255,${alpha})`;
      skyCtx.fillRect((Math.random()*1024)|0, (Math.random()*512)|0, size, size);
    }
    // Faint city glow on horizon
    const glow = skyCtx.createLinearGradient(0, 380, 0, 512);
    glow.addColorStop(0, 'rgba(255,120,40,0)');
    glow.addColorStop(1, 'rgba(255,120,40,0.25)');
    skyCtx.fillStyle = glow; skyCtx.fillRect(0, 380, 1024, 132);
  } else {
    // Clouds — style varies by track
    const cc = _theme.clouds || {};
    const cnt  = cc.count  ?? 35;
    const op   = cc.opacity ?? 0.70;
    const grey = cc.grey;
    const warm = cc.warm;
    for (let i = 0; i < cnt; i++) {
      const cx = Math.random() * 1024;
      const cy = 40 + Math.random() * 240;
      const cr = 28 + Math.random() * 72;
      const cg = skyCtx.createRadialGradient(cx, cy, 0, cx, cy, cr);
      let base;
      if (grey)      base = `rgba(190,195,205,`;
      else if (warm) base = `rgba(255,248,220,`;
      else           base = `rgba(255,255,255,`;
      cg.addColorStop(0,   base + op + ')');
      cg.addColorStop(0.6, base + (op*0.38).toFixed(2) + ')');
      cg.addColorStop(1,   base + '0)');
      skyCtx.fillStyle = cg;
      skyCtx.beginPath(); skyCtx.arc(cx, cy, cr, 0, Math.PI*2); skyCtx.fill();
    }
  }
  if (!_theme.night) {
    // Sun + glare bloom — gives the sky a light SOURCE instead of flat gradient
    const sunX = 700, sunY = 95;
    const halo = skyCtx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 190);
    halo.addColorStop(0,    'rgba(255,250,230,0.95)');
    halo.addColorStop(0.12, 'rgba(255,244,200,0.55)');
    halo.addColorStop(0.45, 'rgba(255,240,190,0.16)');
    halo.addColorStop(1,    'rgba(255,238,180,0)');
    skyCtx.fillStyle = halo;
    skyCtx.beginPath(); skyCtx.arc(sunX, sunY, 190, 0, Math.PI*2); skyCtx.fill();
    const core = skyCtx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 26);
    core.addColorStop(0,   'rgba(255,255,250,1)');
    core.addColorStop(0.7, 'rgba(255,252,235,0.9)');
    core.addColorStop(1,   'rgba(255,250,220,0)');
    skyCtx.fillStyle = core;
    skyCtx.beginPath(); skyCtx.arc(sunX, sunY, 26, 0, Math.PI*2); skyCtx.fill();
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  _scene.background = skyTex;

  _camera = new THREE.PerspectiveCamera(60, VIEW_W / VIEW_H, 0.5, 8000);

  // Lighting rig — environment stays MeshBasicMaterial (unlit, always visible),
  // but the GLB car uses MeshStandardMaterial and now gets REAL shading:
  // hemisphere sky bounce + a directional sun with specular highlights.
  const night = !!_theme.night;
  _scene.add(new THREE.AmbientLight(night ? 0x8090b8 : 0xffffff, night ? 0.45 : 0.65));
  const hemi = new THREE.HemisphereLight(
    night ? 0x223060 : 0xbfd8ff,             // sky colour
    night ? 0x0a0a14 : 0x6a5a3a,             // ground bounce
    night ? 0.5 : 0.7
  );
  _scene.add(hemi);
  _dmSun = new THREE.DirectionalLight(
    night ? 0xaabbee : 0xfff2d8,             // warm sun / cool floodlights
    night ? 1.2 : 1.7
  );
  _dmSun.position.set(WORLD_W/2 + 600, 900, WORLD_H/2 - 400);
  _dmSun.target.position.set(WORLD_W/2, 0, WORLD_H/2);
  _scene.add(_dmSun);
  _scene.add(_dmSun.target);
  _cockpitLight = new THREE.PointLight(0xfff0e0, 0, 30);
  _scene.add(_cockpitLight);

  // ── Bright cartoon grass everywhere ─────────────────────────────────
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_W * 6, WORLD_H * 6),
    new THREE.MeshBasicMaterial({ color: _theme.grass })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(WORLD_W / 2, 0, WORLD_H / 2);
  _scene.add(grass);

  // ── DISTANT MOUNTAIN RING — gives depth ──────────────────────────────
  // A ring of tall coloured triangles around the world horizon
  const mtnGroup = new THREE.Group();
  const cx = WORLD_W/2, cz = WORLD_H/2, mtnR = 2400;
  for (let mi = 0; mi < 24; mi++) {
    const a  = (mi / 24) * Math.PI * 2;
    const a2 = ((mi + 1) / 24) * Math.PI * 2;
    const shade = _theme.mtn + ((mi % 3) * 0x080808);
    const triShape = new THREE.Shape();
    triShape.moveTo(-180, 0);
    triShape.lineTo(   0, 200 + (mi % 4) * 60);
    triShape.lineTo( 180, 0);
    triShape.lineTo(-180, 0);
    const tri = new THREE.Mesh(
      new THREE.ShapeGeometry(triShape),
      new THREE.MeshBasicMaterial({ color: shade, side: THREE.DoubleSide })
    );
    tri.position.set(cx + Math.cos(a) * mtnR, 0, cz + Math.sin(a) * mtnR);
    tri.lookAt(cx, 100, cz);
    mtnGroup.add(tri);
  }
  _scene.add(mtnGroup);
}



// ── Asphalt texture — GT7-style road: dark tarmac, rubbered racing line,
//    baked white edge lines. U spans the track width, V tiles along it. ──────
function _dmMakeAsphaltTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const c = cv.getContext('2d');
  // Base — dark warm grey (real tarmac, not cartoon grey)
  c.fillStyle = '#3d3f45';
  c.fillRect(0, 0, 256, 256);
  // Heavy noise grain — reads as texture rushing past at speed
  for (let i = 0; i < 7000; i++) {
    const x = (Math.random() * 256) | 0;
    const y = (Math.random() * 256) | 0;
    const shade = 44 + (Math.random() * 38 | 0);
    c.fillStyle = `rgb(${shade},${shade},${shade+3})`;
    c.fillRect(x, y, 1, 1);
  }
  // Dark "rubbered-in" racing line down the centre (where tyres lay rubber)
  const rg = c.createLinearGradient(88, 0, 168, 0);
  rg.addColorStop(0,   'rgba(16,16,20,0)');
  rg.addColorStop(0.5, 'rgba(16,16,20,0.55)');
  rg.addColorStop(1,   'rgba(16,16,20,0)');
  c.fillStyle = rg;
  c.fillRect(0, 0, 256, 256);
  // Skid marks — random dark streaks near the racing line
  for (let i = 0; i < 12; i++) {
    const x = 96 + Math.random() * 60;
    const y = Math.random() * 256;
    const w = 4 + Math.random() * 9;
    const h = 30 + Math.random() * 80;
    c.fillStyle = `rgba(8,8,12,${0.16 + Math.random() * 0.2})`;
    c.fillRect(x, y, w, h);
  }
  // Faint asphalt slab joints
  for (let y = 0; y < 256; y += 33) {
    c.fillStyle = 'rgba(0,0,0,0.15)';
    c.fillRect(0, y, 256, 1);
  }
  // WHITE EDGE LINES baked into the outermost texels (track boundary lines)
  c.fillStyle = 'rgba(240,240,245,0.95)';
  c.fillRect(0, 0, 5, 256);
  c.fillRect(251, 0, 5, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── Texture helpers for trackside ────────────────────────────────────────────
function _dmMakeAdTex(text, bgColor, textColor) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 96;
  const c = cv.getContext('2d');
  c.fillStyle = bgColor; c.fillRect(0, 0, 512, 96);
  c.fillStyle = textColor;
  c.font = '900 60px Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, 256, 52);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function _dmMakeTreeTex() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 200;
  const c = cv.getContext('2d');
  // Trunk
  c.fillStyle = '#4a3018'; c.fillRect(58, 130, 14, 70);
  // Foliage — irregular leafy blob
  for (let i = 0; i < 6; i++) {
    const px = 32 + Math.random() * 64;
    const py = 30 + Math.random() * 90;
    const pr = 26 + Math.random() * 22;
    const g = c.createRadialGradient(px, py, 0, px, py, pr);
    const greenShade = ['#3e8c2a', '#357526', '#4ea033', '#2a6020'][i % 4];
    g.addColorStop(0, greenShade);
    g.addColorStop(0.7, greenShade);
    g.addColorStop(1, 'rgba(20,40,10,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(px, py, pr, 0, Math.PI * 2); c.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function _dmMakeCrowdTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = '#2a2a30'; c.fillRect(0, 0, 256, 64);
  // Coloured dots = spectators
  const dotColors = ['#e10600','#ffd700','#0090ff','#00cc55','#ff7700','#aa44dd','#ffffff','#33aaee'];
  for (let i = 0; i < 380; i++) {
    c.fillStyle = dotColors[(Math.random() * dotColors.length) | 0];
    c.fillRect((Math.random() * 256) | 0, (Math.random() * 64) | 0, 2, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── Camera update (chase cam or cockpit) ─────────────────────────────────────
function updateCamera() {
  const cos = Math.cos(dmCar.angle), sin = Math.sin(dmCar.angle);

  if (_cockpitMode) {
    // ── COCKPIT CAM — sits inside the car, looks down the track ──────────
    _camera.fov = 90;
    _camera.updateProjectionMatrix();

    // Eye position: slightly ahead of car centre, at driver head height
    const eyeX = dmCar.x + cos * 1.5;
    const eyeY = 3.8;                    // driver eye height above ground
    const eyeZ = dmCar.y + sin * 1.5;

    // Snap to position immediately (no lag — cockpit should feel locked to car)
    _camera.position.set(eyeX, eyeY, eyeZ);

    // Look at a point 30 units ahead of the car, slightly low (looking into corner)
    const lx = dmCar.x + cos * 30;
    const ly = 2.5;
    const lz = dmCar.y + sin * 30;
    if (!_dmCamLook) _dmCamLook = new THREE.Vector3(lx, ly, lz);
    _dmCamLook.x += (lx - _dmCamLook.x) * 0.15;
    _dmCamLook.y += (ly - _dmCamLook.y) * 0.15;
    _dmCamLook.z += (lz - _dmCamLook.z) * 0.15;
    _camera.lookAt(_dmCamLook);

    if (_cockpitLight) _cockpitLight.intensity = 0.6;

  } else {
    // ── CHASE CAM — F1-game style: FOV widens with speed, shakes at pace ──
    const sp = Math.min(1, Math.abs(dmCar.speed) / (C.maxSpeed || 1));

    // Speed rush: 58° crawling → 74° flat-out (classic racing-game trick)
    _camera.fov = 58 + sp * 16;
    _camera.updateProjectionMatrix();

    // F1 24-style LOW chase cam: just above the rear wing, tight to the car.
    // Car is ~16 units long (tail at 8 behind centre) — cam sits ~4.5 behind it.
    const camDist = 12.5 + sp * 2.5;
    const sideOff = -0.06;
    const fc = Math.cos(dmCar.angle + sideOff);
    const fs = Math.sin(dmCar.angle + sideOff);
    const tx = dmCar.x - fc * camDist;
    const ty = 3.6 + sp * 0.7;
    const tz = dmCar.y - fs * camDist;
    if (!_dmCamPos) _dmCamPos = new THREE.Vector3(tx, ty, tz);
    _dmCamPos.x += (tx - _dmCamPos.x) * 0.20;
    _dmCamPos.y += (ty - _dmCamPos.y) * 0.20;
    _dmCamPos.z += (tz - _dmCamPos.z) * 0.20;
    _camera.position.copy(_dmCamPos);

    // High-speed vibration + off-track rumble + gear-shift jolt
    const { dist: trackDist } = closestOnCurve(dmCar.x, dmCar.y);
    const rumble = (trackDist > TRACK_HALF_W + 18) ? 0.35 : 0;
    if (dmCar.gear !== _dmLastGear) { _dmShakeImpulse = 0.30; _dmLastGear = dmCar.gear; }
    _dmShakeImpulse *= 0.85;
    const shake = sp * sp * 0.14 + rumble * sp + _dmShakeImpulse;
    if (shake > 0.01) {
      _camera.position.x += (Math.random() - 0.5) * shake;
      _camera.position.y += (Math.random() - 0.5) * shake * 0.7;
      _camera.position.z += (Math.random() - 0.5) * shake;
    }

    // Look ahead INTO the corner while steering (right = (-sin, cos) here)
    // Look point slightly above ground far up the road → horizon sits mid-frame,
    // road fills the lower half, car rides big at the bottom — console framing.
    const cornerLook = dmCar.steer * 9 * sp;
    const lx = dmCar.x + cos * 30 - sin * cornerLook;
    const ly = 3.0;
    const lz = dmCar.y + sin * 30 + cos * cornerLook;
    if (!_dmCamLook) _dmCamLook = new THREE.Vector3(lx, ly, lz);
    _dmCamLook.x += (lx - _dmCamLook.x) * 0.24;
    _dmCamLook.y += (ly - _dmCamLook.y) * 0.24;
    _dmCamLook.z += (lz - _dmCamLook.z) * 0.24;
    _camera.lookAt(_dmCamLook);

    // Subtle camera roll with steering — banks the horizon like a TV chase cam
    _camera.rotateZ(dmCar.steer * 0.05 * sp);

    if (_cockpitLight) _cockpitLight.intensity = 0;
  }

  if (_carGroup) {
    _carGroup.position.set(dmCar.x, 0.55, dmCar.y);
    _carGroup.rotation.y = -dmCar.angle - Math.PI / 2;
    _carGroup.visible = !_cockpitMode;   // hide car body in cockpit view
  }

  // ── Car body dynamics: roll in corners, pitch under braking/acceleration ──
  if (_carBody) {
    const sp = Math.min(1, Math.abs(dmCar.speed) / (C.maxSpeed || 1));
    const targetRoll  = -dmCar.steer * 0.09 * (0.4 + sp * 0.6);            // lean into corner
    const targetPitch = dmCar.throttle * 0.020 - dmCar.brake * 0.035;      // nose up / dive
    _carBody.rotation.z += (targetRoll  - _carBody.rotation.z) * 0.18;
    _carBody.rotation.x += (targetPitch - _carBody.rotation.x) * 0.18;
  }
}



// ── Physics (identical to original 2D) ───────────────────────────────────────
function calibrateFromSetup(setup) {
  const sc = computeSetupScores(setup);
  const tc = TRACK_CHARS[dmTrackKey] || {};
  // 🎮 Kid-friendly physics — halved speed ceiling, softer brakes, more drag
  const dragPenalty = Math.max(0, sc.dragScore - (tc.idealDrag || 50)) * 0.004;
  C.maxSpeed   = 4.2 + parseInt(setup.engineMode) * 0.14 + setup.mgukDeploy * 0.003 - dragPenalty;
  C.accel      = 0.11 + parseInt(setup.engineMode) * 0.013 + setup.mgukDeploy * 0.0015;
  C.brakeForce = 0.24 + (setup.brakeBias - 50) * 0.0015 - setup.absLevel * 0.005;
  C.drag       = 0.022 + sc.dragScore * 0.0001;
  const compGrip = { C1:0.88, C2:0.90, C3:0.93, C4:0.96, C5:1.00, Inter:0.91 }[setup.compound] || 0.93;
  C.cornerGrip = (0.46 + sc.dfScore * 0.002 + sc.mechGrip * 0.0015) * compGrip;
  C.steerRate  = 0.007 + sc.dfScore * 0.00008 + sc.mechGrip * 0.00006;
  C.drsBoost   = setup.drsEnabled ? 0.06 + parseInt(setup.engineMode) * 0.004 : 0;
  dmCar.fuel   = setup.fuelLoad;
  dmCar.tyre   = 1.0;
  _applySpeedMode();               // overlay practice / race scaling on top
}

// ── Speed mode: halve everything for Practice, full values for Race ───────────
function _applySpeedMode() {
  if (_dmSpeedMode === 'practice') {
    C.maxSpeed   *= 0.45;   // ~45% of race speed — very relaxed
    C.accel      *= 0.50;   // builds up slowly
    C.brakeForce *= 0.55;   // soft brakes
    C.drag       *= 1.60;   // strong natural slow-down when off throttle
    C.cornerGrip *= 0.80;   // less snappy cornering
    C.drsBoost    = 0;      // no DRS boost in practice
  }
  // 'race' uses the values from calibrateFromSetup() as-is
}

// ── Public: toggle between Practice and Race speed ────────────────────────────
function dmToggleSpeedMode() {
  _dmSpeedMode = (_dmSpeedMode === 'race') ? 'practice' : 'race';
  if (typeof setup !== 'undefined') calibrateFromSetup(setup);  // re-calibrate with new mode
  const btn = document.getElementById('btnSpeedMode');
  if (_dmSpeedMode === 'practice') {
    if (btn) { btn.textContent = '🐢 PRACTICE'; btn.style.background = '#1a7a1a'; }
  } else {
    if (btn) { btn.textContent = '🏎️ RACE MODE'; btn.style.background = '#cc0000'; }
  }
}
window.dmToggleSpeedMode = dmToggleSpeedMode;

function closestOnCurve(x, y) {
  let best = 0, bestDist = Infinity;
  for (let i = 0; i < dmCurve.length; i++) {
    const dx = x - dmCurve[i].x, dz = y - dmCurve[i].z;
    const d = dx*dx + dz*dz;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bestDist), t: best / dmCurve.length };
}

function trackProgress(x, y) { return closestOnCurve(x, y).t; }

function resetCar() {
  if (dmCurve.length < 2) return;
  // Reset AI cars to their starting positions
  for (const ai of _aiCars) { ai.progress = ai.initialProgress; ai.lap = 0; }
  const sp = dmCurve[0], sp2 = dmCurve[Math.min(5, dmCurve.length - 1)];
  dmCar.x = sp.x; dmCar.y = sp.z;
  dmCar.angle = Math.atan2(sp2.z - sp.z, sp2.x - sp.x);
  dmCar.speed = 0; dmCar.steer = 0; dmCar.throttle = 0; dmCar.brake = 0;
  dmCar.lapCount = 0; dmCar.sector = 0; dmCar.lapTime = 0;
  dmCar.s1t = 0; dmCar.s2t = 0; dmCar.lastProgress = 0;
  dmCar.onTrack = true; dmCar.spinTime = 0;
  dmCar.tyre = 1.0; dmCar.grip = 1.0;
  dmCar.fuel = (typeof setup !== 'undefined') ? setup.fuelLoad : 70;
  dmCar.lapFuelStart = dmCar.fuel;
  dmCar.bestLap = Infinity;
  dmLapData = null;

  // Clear HUD
  const lc = document.getElementById('dmLapCounter');
  if (lc) lc.textContent = 'OUT LAP';
  ['dmS1','dmS2','dmS3'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = '--.---'; el.style.color = ''; }
  });
  const lt = document.getElementById('dmLapTime');
  if (lt) lt.textContent = '0:00.000';
  const bl = document.getElementById('dmBestLap');
  if (bl) bl.textContent = '--:--.---';
  const res = document.getElementById('dmSimResult');
  if (res) res.innerHTML = '';
}

function dmPhysicsUpdate(dt) {
  if (dmCar.spinTime > 0) {
    dmCar.spinTime -= dt; dmCar.speed *= 0.85; dmCar.angle += 0.12;
    updateHUD(); return;
  }
  const thr  = dmKeys['ArrowUp']    || dmKeys['KeyW'] ? 1 : 0;
  const brk  = dmKeys['ArrowDown']  || dmKeys['KeyS'] ? 1 : 0;
  const left = dmKeys['ArrowLeft']  || dmKeys['KeyA'] ? 1 : 0;
  const rght = dmKeys['ArrowRight'] || dmKeys['KeyD'] ? 1 : 0;
  const drsK = dmKeys['Space']                        ? 1 : 0;

  // 🎮 Gentler throttle/brake response — easier to modulate
  dmCar.throttle = thr ? Math.min(1, dmCar.throttle + 0.08) : Math.max(0, dmCar.throttle - 0.16);
  dmCar.brake    = brk ? Math.min(1, dmCar.brake    + 0.12) : Math.max(0, dmCar.brake    - 0.18);
  // ── More responsive steering ──
  dmCar.steer   += (rght - left) * C.steerRate;         // direct, no arcade boost
  dmCar.steer   *= (left || rght) ? 0.75 : 0.60;       // fast snap-back when key released
  dmCar.steer    = Math.max(-1, Math.min(1, dmCar.steer));

  const { dist } = closestOnCurve(dmCar.x, dmCar.y);
  // 🎮 Generous grace zone — going slightly wide just slows you, never spins you
  const offTrack  = dist > TRACK_HALF_W + 18;       // big kerb grace for beginners
  const veryWide  = dist > TRACK_HALF_W + 50;       // really far off — gentle brake
  const gripMul   = offTrack ? 0.72 : dmCar.tyre;

  if (veryWide) {
    dmCar.speed *= 0.94;                             // slow down but keep control
    if (typeof playBeep === 'function' && Math.random() < 0.05) playBeep(220, 0.2, 0.3);
  } else if (offTrack) {
    dmCar.speed *= 0.982;                            // very light gravel penalty
  }

  const tc   = TRACK_CHARS[dmTrackKey];
  const prog = trackProgress(dmCar.x, dmCar.y);
  const inDRS = drsK && tc?.drs?.some(z => prog >= z.s && prog <= z.e) && dmCar.speed > C.maxSpeed * 0.7;
  if (inDRS !== dmCar.drs) { dmCar.drs = inDRS; if (inDRS && typeof playDRSBeep === 'function') playDRSBeep(); }

  // ── Reverse driving: brake at near-stop pushes car backwards ──
  const effMax  = (C.maxSpeed + (inDRS ? C.drsBoost : 0)) * gripMul;
  const target  = dmCar.speed + dmCar.throttle * C.accel * gripMul
                              - dmCar.brake    * C.brakeForce
                              - dmCar.speed    * C.drag;
  // Allow gentle reversing
  const minSpd  = (dmCar.speed > 0.3) ? 0 : -0.8;   // 🎮 soft reverse cap
  dmCar.speed   = Math.max(minSpd, Math.min(effMax, target));

  const spd = dmCar.speed / C.maxSpeed;
  const turnRate = dmCar.steer * Math.min(1, spd * 2) * C.cornerGrip * gripMul;
  dmCar.angle += turnRate;
  dmCar.x += Math.cos(dmCar.angle) * dmCar.speed;
  dmCar.y += Math.sin(dmCar.angle) * dmCar.speed;

  dmCar.fuel  = Math.max(0, dmCar.fuel  - 0.00003 * dmCar.throttle);
  dmCar.tyre  = Math.max(0.55, dmCar.tyre - Math.abs(turnRate) * dmCar.speed * 0.00008 - dmCar.throttle * 0.000015);
  dmCar.gear  = (dmCar.speed < -0.05) ? 'R'
                                       : Math.min(8, Math.max(1, Math.ceil(Math.abs(spd) * 8)));
  dmCar.rpmDisplay = Math.round(6000 + Math.abs(spd) * 9000);

  updateLapSectorTiming(prog);
  if (typeof updateEngineSound === 'function') updateEngineSound(dmCar.throttle, dmCar.speed, C.maxSpeed);
  updateHUD();
}

function updateLapSectorTiming(prog) {
  const prev = dmCar.lastProgress;
  const [s1End, s2End] = dmSectorT;

  if (dmCar.sector === 0 && prog > s1End && prev < s1End) {
    dmCar.s1t = dmCar.lapTime; dmCar.sector = 1;
    if (typeof playSectorBeep === 'function') playSectorBeep();
    updateSectorDisplay(0, dmCar.s1t);
  }
  if (dmCar.sector === 1 && prog > s2End && prev < s2End) {
    dmCar.s2t = dmCar.lapTime - dmCar.s1t; dmCar.sector = 2;
    if (typeof playSectorBeep === 'function') playSectorBeep();
    updateSectorDisplay(1, dmCar.s2t);
  }
  if (prev > 0.88 && prog < 0.12) {
    const s3t = dmCar.lapTime - dmCar.s1t - dmCar.s2t;
    updateSectorDisplay(2, s3t);
    if (dmCar.lapCount > 0) completeLap(dmCar.lapTime);
    dmCar.lapCount++;
    dmCar.sector = 0; dmCar.s1t = 0; dmCar.s2t = 0;
    const lc = document.getElementById('dmLapCounter');
    if (lc) lc.textContent = `LAP ${dmCar.lapCount}`;
  }
  dmCar.lastProgress = prog;
  dmCar.lapTime += 1 / 60;
}

function completeLap(lapTime) {
  _dmDriftLeaderboard();
  const isNewBest = lapTime < dmCar.bestLap;
  if (isNewBest) {
    dmCar.bestLap = lapTime;
    const el = document.getElementById('dmBestLap');
    if (el) el.textContent = fmtLap(lapTime);
    if (typeof playPurpleBeep === 'function') playPurpleBeep();
    if (typeof speakRadio === 'function') speakRadio('New fastest lap! Incredible driving!', 'engineer');
  } else {
    const gap = lapTime - dmCar.bestLap;
    if (typeof speakRadio === 'function')
      speakRadio(`Lap complete. ${fmtLap(lapTime)}. Gap to best: plus ${gap.toFixed(3)} seconds.`, 'engineer');
  }
  if (dmCar.tyre < 0.72 && typeof speakRadio === 'function')
    speakRadio('Tyres getting critical. Watch for oversteer.', 'engineer');

  const [s1, s2, s3] = computeSectorTimes(
    typeof setup !== 'undefined' ? setup : {}, dmTrackKey, dmCar.fuel, dmCar.tyre
  );
  dmLapData = { lapTime, simTime: s1+s2+s3, bestLap: dmCar.bestLap, tyre: Math.round(dmCar.tyre * 100) };
  updateSimResult();
}

// ── Minimap ───────────────────────────────────────────────────────────────────
function drawMiniMap() {
  if (!_mmCtx || !dmCurve.length) return;
  const mw = 130, mh = 85, pad = 8;
  const xs = dmCurve.map(p => p.x), zs = dmCurve.map(p => p.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const z0 = Math.min(...zs), z1 = Math.max(...zs);
  const toMM = p => [pad + (p.x-x0)/(x1-x0)*(mw-pad*2), pad + (p.z-z0)/(z1-z0)*(mh-pad*2)];

  _mmCtx.clearRect(0, 0, mw, mh);
  _mmCtx.fillStyle = 'rgba(10,10,15,0.86)';
  _mmCtx.fillRect(0, 0, mw, mh);

  _mmCtx.beginPath();
  dmCurve.forEach((p, i) => { const [mx,my] = toMM(p); i===0 ? _mmCtx.moveTo(mx,my) : _mmCtx.lineTo(mx,my); });
  _mmCtx.strokeStyle = '#555'; _mmCtx.lineWidth = 4; _mmCtx.stroke();

  const [cx, cy] = toMM({ x: dmCar.x, z: dmCar.y });
  _mmCtx.fillStyle = '#ffd700';
  _mmCtx.beginPath(); _mmCtx.arc(cx, cy, 3.5, 0, Math.PI*2); _mmCtx.fill();
}

// ── HUD ───────────────────────────────────────────────────────────────────────
function updateHUD() {
  const spd = Math.round((dmCar.speed / C.maxSpeed) * 340);
  const $  = id => document.getElementById(id);
  if ($('dmSpeed'))    $('dmSpeed').textContent    = spd + '';
  if ($('dmGear'))     $('dmGear').textContent     = dmCar.gear;
  if ($('dmRPM'))      $('dmRPM').textContent      = dmCar.rpmDisplay.toLocaleString() + ' RPM';
  if ($('dmThrottle')) $('dmThrottle').style.width = Math.round(dmCar.throttle * 100) + '%';
  if ($('dmBrake'))    $('dmBrake').style.width    = Math.round(dmCar.brake    * 100) + '%';
  if ($('dmTyre'))     $('dmTyre').textContent     = Math.round(dmCar.tyre * 100) + '%';
  if ($('dmFuel'))     $('dmFuel').textContent     = dmCar.fuel.toFixed(1) + ' kg';
  if ($('dmDRS'))      $('dmDRS').className        = 'dm-drs-badge' + (dmCar.drs ? ' active' : '');
  if ($('dmLapTime'))  $('dmLapTime').textContent  = fmtLap(dmCar.lapTime);
  // Real Racing 3-style position + speed HUD + overtake detection
  if ($('dmPosition')) {
    const pos = _calcPlayerPosition();
    const total = _aiCars.length + 1;
    $('dmPosition').innerHTML = `<b>${pos}</b><span>${_formatPosition(pos).slice(String(pos).length)} / ${total}</span>`;
    // T3.2: detect overtake (position dropped from a higher number = passed someone)
    if (pos < _dmLastPosition && _dmRaceState === 'racing') {
      _dmShowOvertake('OVERTAKE!');
    } else if (pos > _dmLastPosition && _dmRaceState === 'racing') {
      _dmShowOvertake('PASSED!', true);
    }
    _dmLastPosition = pos;
  }
  // Auto-hide overtake banner
  const otEl = $('dmOvertake');
  if (otEl && _dmOvertakeHideMs && performance.now() > _dmOvertakeHideMs) {
    otEl.style.display = 'none';
    _dmOvertakeHideMs = 0;
  }
  if ($('dmSpeedBig')) {
    const mph = Math.round(spd * 0.621371);
    $('dmSpeedBig').innerHTML = `<b>${mph}</b><span>MPH</span>`;
  }
  const tb = $('dmTyreBar');
  if (tb) {
    tb.style.width      = Math.round(dmCar.tyre * 100) + '%';
    tb.style.background = dmCar.tyre > 0.75 ? '#00d66b' : dmCar.tyre > 0.60 ? '#ffd700' : '#e10600';
  }

  // ── F1-broadcast rev cluster: LED strip + gear + speed + position ─────────
  const leds = $('dmLeds');
  if (leds) {
    if (!leds.childElementCount) {
      for (let i = 0; i < 14; i++) leds.appendChild(document.createElement('span'));
    }
    const f = Math.max(0, Math.min(1, (dmCar.rpmDisplay - 6000) / 9000));
    const lit = Math.round(f * 14);
    for (let i = 0; i < leds.children.length; i++) {
      leds.children[i].className =
        i < lit ? (i < 8 ? 'on-g' : i < 12 ? 'on-r' : 'on-b') : '';
    }
  }
  const mpOn = !!(window.MP && window.MP.connected);
  if ($('dmGearBig'))  $('dmGearBig').textContent = dmCar.gear;
  if ($('dmSpeedKmh')) $('dmSpeedKmh').innerHTML  = spd + '<small>KM/H</small>';
  if ($('dmPosBig')) {
    if (mpOn && window.MP.remote) {
      const mine  = (dmCar.lapCount || 0) + trackProgress(dmCar.x, dmCar.y);
      const their = (window.MP.remote.l || 0) + (window.MP.remote.p || 0);
      $('dmPosBig').textContent = 'P' + (mine >= their ? 1 : 2);
      $('dmPosBig').style.display = '';
    } else {
      $('dmPosBig').textContent = 'P' + _calcPlayerPosition();
      $('dmPosBig').style.display = (_dmRaceMode === 'sprint' && !mpOn) ? '' : 'none';
    }
  }

  // ── Broadcast timing tower (left edge, rebuilt every 400ms) ───────────────
  const tower = $('dmTower');
  if (tower) {
    const sprint = !mpOn && (_dmRaceMode === 'sprint') && _aiCars.length > 0;
    tower.style.display = sprint ? '' : 'none';
    if (sprint && performance.now() > _dmTowerNextMs) {
      _dmTowerNextMs = performance.now() + 400;
      const playerTotal = (dmCar.lapCount || 0) + trackProgress(dmCar.x, dmCar.y);
      const rows = [{ tag: 'YOU', total: playerTotal, me: true, col: '#1e5bc6' }];
      for (const ai of _aiCars) {
        rows.push({ tag: ai.teamName, total: ai.lap + ai.progress, me: false,
                    col: '#' + ai.teamColor.toString(16).padStart(6, '0') });
      }
      rows.sort((a, b) => b.total - a.total);
      tower.innerHTML = rows.map((r, i) =>
        `<div class="dm-tower-row${r.me ? ' me' : ''}"><b>${i + 1}</b>` +
        `<i style="background:${r.col}"></i><span>${r.tag}</span></div>`
      ).join('');
    }
  }

  // ── Track instruction panel (practice mode only) ──────────────────────────
  const instr = $('dmTrackInstruction');
  if (instr) {
    const info = _getTrackInstruction();
    if (info) {
      instr.style.display = 'flex';
      instr.querySelector('.dm-instr-icon').textContent  = info.icon;
      instr.querySelector('.dm-instr-text').textContent  = info.text;
      instr.querySelector('.dm-instr-icon').style.color  = info.color;
      instr.querySelector('.dm-instr-text').style.color  = info.color;
    } else {
      instr.style.display = 'none';
    }
  }
}

function updateSectorDisplay(i, time) {
  const el = document.getElementById(['dmS1','dmS2','dmS3'][i]);
  if (el) el.textContent = fmtLap(time).replace('0:', '');
}

function updateSimResult() {
  const el = document.getElementById('dmSimResult');
  if (!el || !dmLapData) return;
  el.innerHTML = `
    <span>🏁 Lap: <strong>${fmtLap(dmLapData.lapTime)}</strong></span>
    <span>💜 Best: <strong>${fmtLap(dmLapData.bestLap)}</strong></span>
    <span>🔬 Physics sim: <strong>${fmtLap(dmLapData.simTime)}</strong></span>
    <span>🏎️ Tyre: <strong>${dmLapData.tyre}%</strong></span>`;
}

// ── Cockpit toggle ────────────────────────────────────────────────────────────
function dmToggleCockpit() {
  _cockpitMode = !_cockpitMode;

  // Show/hide HUD overlay canvas
  if (_hudOverlay) _hudOverlay.style.display = _cockpitMode ? 'block' : 'none';

  // In cockpit mode the car mesh is invisible (we're inside it)
  if (_carGroup) _carGroup.visible = !_cockpitMode;

  // Reset smoothed camera vectors so there's no jump when switching
  _dmCamPos  = null;
  _dmCamLook = null;

  // Update button label
  const btn = document.getElementById('btnCockpit');
  if (btn) btn.textContent = _cockpitMode ? '🏁 CHASE CAM' : '🪟 COCKPIT';
}
window.dmToggleCockpit = dmToggleCockpit;

function dmCycleCamMode() { dmToggleCockpit(); }   // C-key alias

// ── F1 24-Style Cockpit HUD ───────────────────────────────────────────────────

// F1 2024 grid — player shown as "YOU" in slot 7
const DM_GRID = [
  { abbr:'VER', color:'#3671C6' }, { abbr:'NOR', color:'#FF8000' },
  { abbr:'LEC', color:'#E8002D' }, { abbr:'PIA', color:'#FF8000' },
  { abbr:'SAI', color:'#E8002D' }, { abbr:'RUS', color:'#27F4D2' },
  { abbr:'YOU', color:'#ffffff', isPlayer:true },
  { abbr:'HAM', color:'#27F4D2' }, { abbr:'ALO', color:'#358C75' },
  { abbr:'STR', color:'#358C75' }, { abbr:'PER', color:'#3671C6' },
  { abbr:'GAS', color:'#0093CC' }, { abbr:'OCO', color:'#0093CC' },
  { abbr:'HUL', color:'#B6BABD' }, { abbr:'MAG', color:'#B6BABD' },
  { abbr:'TSU', color:'#6692FF' }, { abbr:'LAW', color:'#6692FF' },
  { abbr:'ALB', color:'#64C4FF' }, { abbr:'COL', color:'#64C4FF' },
  { abbr:'BEA', color:'#52E252' },
];

let _dmLeaderboard = null;  // sorted race order

function _dmInitLeaderboard() {
  _dmLeaderboard = DM_GRID.map((d, i) => ({
    ...d,
    gap: d.isPlayer ? 0 : (i < 6 ? -(6 - i) * 1.3 - Math.random() * 0.6
                                  : (i - 6) * 0.9 + Math.random() * 0.7),
  }));
  _dmLeaderboard.sort((a, b) => a.gap - b.gap);
}

function _dmDriftLeaderboard() {
  if (!_dmLeaderboard) return;
  _dmLeaderboard.forEach(d => {
    if (!d.isPlayer) d.gap += (Math.random() - 0.49) * 0.12;
  });
  _dmLeaderboard.sort((a, b) => a.gap - b.gap);
}

function drawCockpitHUD() {
  if (!_cockpitMode || !_hudCtx2D) return;
  if (!_dmLeaderboard) _dmInitLeaderboard();

  const ctx = _hudCtx2D;
  const W = _hudOverlay.width, H = _hudOverlay.height;
  ctx.clearRect(0, 0, W, H);

  const spd  = Math.round((dmCar.speed / C.maxSpeed) * 340);
  const rpm  = dmCar.rpmDisplay || 6000;
  const gear = dmCar.gear || 1;
  const thr  = Math.round(dmCar.throttle * 100);
  const brk  = Math.round(dmCar.brake * 100);
  const tyre = Math.round(dmCar.tyre * 100);
  const fuel = parseFloat(dmCar.fuel).toFixed(1);
  const lapNum = dmCar.lapCount || 0;
  const lapT   = typeof fmtLap === 'function' ? fmtLap(dmCar.lapTime) : '0:00.000';
  const bestT  = dmCar.bestLap < Infinity && typeof fmtLap === 'function'
                   ? fmtLap(dmCar.bestLap) : '--:--.---';
  const delta  = dmCar.bestLap < Infinity ? dmCar.lapTime - dmCar.bestLap : null;

  const FONT = '"Inter","Segoe UI","Arial",sans-serif';

  // Helper: rounded rect fill
  function rrFill(x, y, w, h, r, color) {
    ctx.beginPath();
    ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y);
    ctx.arcTo(x+w,y,x+w,y+r,r); ctx.lineTo(x+w,y+h-r);
    ctx.arcTo(x+w,y+h,x+w-r,y+h,r); ctx.lineTo(x+r,y+h);
    ctx.arcTo(x,y+h,x,y+h-r,r); ctx.lineTo(x,y+r);
    ctx.arcTo(x,y,x+r,y,r); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }

  // ── 1. RPM SEGMENTS BAR (top full-width) ───────────────────────────────────
  const RPM_H = 10, SEG = 40, GAP = 3;
  const rpmPct = Math.min(1, Math.max(0, (rpm - 6000) / 9000));
  const totalSegs = Math.floor(W / (SEG + GAP));
  const litSegs   = Math.round(rpmPct * totalSegs);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, W, RPM_H + 2);
  for (let i = 0; i < totalSegs; i++) {
    const x = i * (SEG + GAP);
    const pct = i / totalSegs;
    let col = 'rgba(60,60,60,0.5)';
    if (i < litSegs) {
      if (pct < 0.55)      col = '#00cc55';
      else if (pct < 0.78) col = '#ffd700';
      else if (pct < 0.90) col = '#ff4400';
      else                 col = '#ff00cc';
    }
    // Flash last segment at redline
    if (i >= totalSegs - 3 && rpm > 14500) {
      col = `rgba(255,0,180,${0.5 + 0.5 * Math.sin(Date.now() / 55)})`;
    }
    rrFill(x, 0, SEG, RPM_H, 2, col);
  }

  // ── 2. LEADERBOARD (top-left) ──────────────────────────────────────────────
  const LB_X = 10, LB_Y = 18, LB_W = 210, LB_ROW = 26;
  const playerIdx = _dmLeaderboard.findIndex(d => d.isPlayer);
  // Show 5 drivers: player ± 2, clamped
  let start = Math.max(0, playerIdx - 2);
  let end   = Math.min(_dmLeaderboard.length, start + 5);
  start = Math.max(0, end - 5);
  const visible = _dmLeaderboard.slice(start, end);

  // Header
  rrFill(LB_X, LB_Y, LB_W, 22, 4, 'rgba(0,0,0,0.85)');
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('LAP', LB_X + 8, LB_Y + 11);
  ctx.fillStyle = '#e10600'; ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(` ${lapNum === 0 ? 'OUT' : lapNum}`, LB_X + 28, LB_Y + 11);

  visible.forEach((d, i) => {
    const ry = LB_Y + 22 + i * LB_ROW;
    const pos = _dmLeaderboard.indexOf(d) + 1;
    const isMe = d.isPlayer;
    const gapToPlayer = d.gap - (_dmLeaderboard[playerIdx]?.gap || 0);

    // Row bg
    rrFill(LB_X, ry, LB_W, LB_ROW - 2, 3, isMe ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.75)');

    // Position badge
    rrFill(LB_X + 2, ry + 2, 22, LB_ROW - 6, 3, d.color + 'cc');
    ctx.fillStyle = '#000'; ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(pos, LB_X + 13, ry + (LB_ROW - 2) / 2);

    // Driver name
    ctx.fillStyle = isMe ? '#ffffff' : '#dddddd';
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(d.abbr, LB_X + 30, ry + (LB_ROW - 2) / 2);

    // Gap
    ctx.textAlign = 'right';
    if (isMe) {
      ctx.fillStyle = '#ffffff'; ctx.font = `bold 11px ${FONT}`;
      ctx.fillText('YOU', LB_X + LB_W - 6, ry + (LB_ROW - 2) / 2);
    } else if (pos === 1) {
      ctx.fillStyle = '#ffd700'; ctx.font = `11px ${FONT}`;
      ctx.fillText('LEADER', LB_X + LB_W - 6, ry + (LB_ROW - 2) / 2);
    } else {
      const sign = gapToPlayer < 0 ? '+' : '-';
      ctx.fillStyle = gapToPlayer < 0 ? '#ff5555' : '#55ff99';
      ctx.font = `11px ${FONT}`;
      ctx.fillText(`${sign}${Math.abs(gapToPlayer).toFixed(3)}`, LB_X + LB_W - 6, ry + (LB_ROW - 2) / 2);
    }
  });

  // ── 3. TIMING PANEL (top-right) ───────────────────────────────────────────
  const TP_W = 190, TP_X = W - TP_W - 10, TP_Y = 18;
  rrFill(TP_X, TP_Y, TP_W, 110, 6, 'rgba(0,0,0,0.82)');

  // Lap counter row
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(TP_X, TP_Y, TP_W, 24);
  ctx.fillStyle = '#aaaaaa'; ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('LAP', TP_X + 10, TP_Y + 12);
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(lapNum === 0 ? 'OUT LAP' : `${lapNum} / —`, TP_X + TP_W - 10, TP_Y + 12);

  // Current lap time
  ctx.fillStyle = '#888888'; ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('CURRENT', TP_X + 10, TP_Y + 36);
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 22px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(lapT, TP_X + TP_W - 10, TP_Y + 54);

  // Best lap
  ctx.fillStyle = '#888888'; ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('BEST', TP_X + 10, TP_Y + 68);
  ctx.fillStyle = '#cc88ff'; ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(bestT, TP_X + TP_W - 10, TP_Y + 82);

  // Delta
  if (delta !== null) {
    const dSign  = delta < 0 ? '▲' : '▼';
    const dColor = delta < 0 ? '#00e676' : '#ff1744';
    const dTxt   = `${delta < 0 ? '-' : '+'}${Math.abs(delta).toFixed(3)} ${dSign}`;
    rrFill(TP_X + 6, TP_Y + 88, TP_W - 12, 18, 3, delta < 0 ? 'rgba(0,200,100,0.18)' : 'rgba(255,30,60,0.18)');
    ctx.fillStyle = dColor; ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(dTxt, TP_X + TP_W / 2, TP_Y + 97);
  }

  // ── 4. BOTTOM HUD BAR ─────────────────────────────────────────────────────
  const BAR_H = 80, BAR_Y = H - BAR_H;
  rrFill(0, BAR_Y, W, BAR_H, 0, 'rgba(0,0,0,0.0)'); // transparent base

  // Left zone: THR / BRK vertical bars
  const VB_H = 60, VB_Y = BAR_Y + 10, VB_W = 18;
  // THR track
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(16, VB_Y, VB_W, VB_H);
  ctx.fillStyle = thr > 0 ? `rgb(0,${150 + Math.round(thr)},60)` : '#222';
  ctx.fillRect(16, VB_Y + VB_H * (1 - thr / 100), VB_W, VB_H * thr / 100);
  ctx.fillStyle = '#666'; ctx.font = `bold 9px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText('TPS', 25, BAR_Y + 3);

  // BRK track
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(40, VB_Y, VB_W, VB_H);
  ctx.fillStyle = brk > 0 ? `rgb(${180 + Math.round(brk * 0.75)},30,30)` : '#222';
  ctx.fillRect(40, VB_Y + VB_H * (1 - brk / 100), VB_W, VB_H * brk / 100);
  ctx.fillStyle = '#666'; ctx.fillText('BRK', 49, BAR_Y + 3);

  // ERS horizontal bar (below THR/BRK label, above main row)
  const ersPct = typeof setup !== 'undefined' ? (setup.mgukDeploy || 50) / 100 : 0.72;
  const ERS_X = 70, ERS_W = 140, ERS_Y = BAR_Y + 14, ERS_H = 8;
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(ERS_X, ERS_Y, ERS_W, ERS_H);
  const eg = ctx.createLinearGradient(ERS_X, 0, ERS_X + ERS_W, 0);
  eg.addColorStop(0, '#0044ff'); eg.addColorStop(1, '#00ddff');
  ctx.fillStyle = eg; ctx.fillRect(ERS_X, ERS_Y, ERS_W * ersPct, ERS_H);
  ctx.fillStyle = '#336699'; ctx.font = `bold 9px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('ERS', ERS_X, BAR_Y + 5);

  // DRS pill (above speed)
  const DRS_X = ERS_X + ERS_W + 8;
  rrFill(DRS_X, BAR_Y + 8, 46, 18, 4, dmCar.drs ? '#00c853' : 'rgba(255,255,255,0.08)');
  ctx.fillStyle = dmCar.drs ? '#ffffff' : '#444444';
  ctx.font = `bold 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('DRS', DRS_X + 23, BAR_Y + 17);

  // ── GEAR (center, large) ────────────────────────────────────────────────────
  const gearCols = ['','#ffffff','#ffffff','#ffffff','#ddffdd','#ffd700','#ffaa00','#ff6600','#ff2200'];
  const gCol = gearCols[gear] || '#ffffff';
  rrFill(W/2 - 44, BAR_Y + 6, 88, 68, 8, 'rgba(0,0,0,0.75)');
  // Coloured top accent strip
  rrFill(W/2 - 44, BAR_Y + 6, 88, 6, 4, gCol + 'cc');
  ctx.fillStyle = gCol; ctx.font = `bold 58px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(gear, W/2, BAR_Y + 48);

  // ── SPEED (right of gear) ──────────────────────────────────────────────────
  rrFill(W/2 + 50, BAR_Y + 10, 100, 58, 6, 'rgba(0,0,0,0.75)');
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 36px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(spd, W/2 + 100, BAR_Y + 33);
  ctx.fillStyle = '#666666'; ctx.font = `bold 11px ${FONT}`;
  ctx.fillText('km/h', W/2 + 100, BAR_Y + 60);

  // ── TYRE + FUEL (far right) ────────────────────────────────────────────────
  const tyreColor = tyre > 75 ? '#00e676' : tyre > 50 ? '#ffd700' : '#e10600';
  const TC = TRACK_DATA[dmTrackKey]?.tyre || 'C3';
  const tcCol = TC==='C1'?'#ccc':TC==='C2'?'#ddd':TC==='C3'?'#ffd700':TC==='C4'?'#ff9500':'#ff2828';

  // Tyre panel
  rrFill(W - 145, BAR_Y + 8, 65, 30, 5, 'rgba(0,0,0,0.78)');
  rrFill(W - 143, BAR_Y + 10, 18, 18, 3, tcCol + '55');
  ctx.fillStyle = tcCol; ctx.font = `bold 10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(TC, W - 134, BAR_Y + 19);
  ctx.fillStyle = tyreColor; ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(tyre + '%', W - 84, BAR_Y + 23);

  // Fuel panel
  rrFill(W - 145, BAR_Y + 44, 65, 26, 5, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = '#666'; ctx.font = `9px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('FUEL', W - 143, BAR_Y + 50);
  ctx.fillStyle = '#ffffff'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'right';
  ctx.fillText(fuel + ' kg', W - 84, BAR_Y + 60);

  // ── SECTOR SPLITS (small, bottom centre-left) ──────────────────────────────
  const s1 = document.getElementById('dmS1')?.textContent || '--';
  const s2 = document.getElementById('dmS2')?.textContent || '--';
  const s3 = document.getElementById('dmS3')?.textContent || '--';
  [[s1,'S1',W/2-155],[s2,'S2',W/2-90],[s3,'S3',W/2-25]].forEach(([t,lbl,sx]) => {
    rrFill(sx, BAR_Y + 44, 58, 26, 4, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = '#555'; ctx.font = `9px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, sx + 5, BAR_Y + 51);
    ctx.fillStyle = '#ffffff'; ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'right';
    ctx.fillText(t === '--' ? '--' : t, sx + 53, BAR_Y + 62);
  });

  // ── MINIMAP (bottom-left, above bottom bar) ────────────────────────────────
  if (_mmCanvas) {
    ctx.globalAlpha = 0.90;
    ctx.drawImage(_mmCanvas, 10, BAR_Y - _mmCanvas.height - 8);
    ctx.globalAlpha = 1.0;
  }

  // ── COCKPIT IMMERSION OVERLAYS ─────────────────────────────────────────────

  // 1. Dark vignette — darkens all four edges
  const vig = ctx.createRadialGradient(W/2, H/2, H*0.25, W/2, H/2, H*0.85);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // 2. Helmet visor brow — dark curved bar at very top
  ctx.fillStyle = 'rgba(0,0,0,0.88)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H * 0.055);
  ctx.quadraticCurveTo(W/2, H * 0.10, 0, H * 0.055);
  ctx.closePath();
  ctx.fill();
  // Visor tint strip below brow (blue-tinted)
  const visorGrad = ctx.createLinearGradient(0, H*0.055, 0, H*0.14);
  visorGrad.addColorStop(0, 'rgba(30,80,180,0.35)');
  visorGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = visorGrad;
  ctx.fillRect(0, H*0.055, W, H*0.085);

  // 3. Left + Right cockpit wall panels (dark carbon sides)
  const leftPanel = ctx.createLinearGradient(0, 0, W * 0.14, 0);
  leftPanel.addColorStop(0,   'rgba(0,0,0,0.95)');
  leftPanel.addColorStop(0.7, 'rgba(0,0,0,0.4)');
  leftPanel.addColorStop(1,   'rgba(0,0,0,0)');
  ctx.fillStyle = leftPanel;
  ctx.fillRect(0, 0, W * 0.14, H);

  const rightPanel = ctx.createLinearGradient(W, 0, W * 0.86, 0);
  rightPanel.addColorStop(0,   'rgba(0,0,0,0.95)');
  rightPanel.addColorStop(0.7, 'rgba(0,0,0,0.4)');
  rightPanel.addColorStop(1,   'rgba(0,0,0,0)');
  ctx.fillStyle = rightPanel;
  ctx.fillRect(W * 0.86, 0, W * 0.14, H);

  // 4. Speed blur lines at high speed
  const spdPct2 = Math.min(1, dmCar.speed / C.maxSpeed);
  if (spdPct2 > 0.45) {
    const blurAlpha = (spdPct2 - 0.45) * 0.9;
    ctx.save();
    ctx.globalAlpha = blurAlpha * 0.6;
    // Horizontal speed streaks from edges
    const numLines = Math.floor(spdPct2 * 24);
    for (let li = 0; li < numLines; li++) {
      const ly = H * 0.18 + Math.random() * H * 0.55;
      const llen = 40 + Math.random() * 120 * spdPct2;
      const lx = Math.random() < 0.5 ? Math.random() * W * 0.25 : W * 0.75 + Math.random() * W * 0.25;
      const lg = ctx.createLinearGradient(lx, ly, lx + (lx < W/2 ? llen : -llen), ly);
      lg.addColorStop(0, `rgba(255,255,255,${0.6 * blurAlpha})`);
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(lx < W/2 ? lx : lx - llen, ly - 1, llen, 1.5);
    }
    ctx.restore();
  }

  // 5. Braking heat shimmer — red tint on heavy brake
  if (dmCar.brake > 0.7) {
    const brakeAlpha = (dmCar.brake - 0.7) * 0.5;
    const brakeGrad = ctx.createLinearGradient(0, H, 0, H * 0.7);
    brakeGrad.addColorStop(0, `rgba(255,30,0,${brakeAlpha * 0.4})`);
    brakeGrad.addColorStop(1, 'rgba(255,30,0,0)');
    ctx.fillStyle = brakeGrad;
    ctx.fillRect(0, H * 0.7, W, H * 0.3);
  }
}


// ── Race-start countdown (5 red lights, then GO!) ─────────────────────────
function _dmStartCountdown() {
  // In an online race, ignore the auto-countdown on track load — both cars
  // must launch together off the host's synced "start" signal.
  if (window.MP && window.MP.connected && !_mpStartAllowed) {
    _dmRaceState = 'idle';
    return;
  }
  _mpStartAllowed = false;
  _dmRaceState = 'countdown';
  _dmCountdownEndMs = performance.now() + 5000;   // 5 seconds: 4 light-on stages + 1 release
  const el = document.getElementById('dmCountdown');
  if (el) el.style.display = 'flex';
}
function _dmUpdateCountdown() {
  if (_dmRaceState !== 'countdown') return;
  const remain = _dmCountdownEndMs - performance.now();
  // Lights light up in stages: 5 lights -> 4 -> 3 -> 2 -> 1 -> all off (GO!)
  let lit = 0;
  if      (remain > 4000) lit = 1;
  else if (remain > 3000) lit = 2;
  else if (remain > 2000) lit = 3;
  else if (remain > 1000) lit = 4;
  else if (remain > 0)    lit = 5;
  else                    lit = 0;   // all off → race starts

  for (let i = 1; i <= 5; i++) {
    const lampEl = document.getElementById('dmLight' + i);
    if (lampEl) lampEl.classList.toggle('on', i <= lit && lit > 0);
  }
  const goEl = document.getElementById('dmGoText');
  if (goEl) goEl.style.display = (lit === 0 && remain > -800) ? 'block' : 'none';

  if (remain <= 0 && _dmRaceState === 'countdown') {
    _dmRaceState = 'racing';
    // Hide countdown UI after the "GO!" flash
    setTimeout(() => {
      const el = document.getElementById('dmCountdown');
      if (el) el.style.display = 'none';
    }, 800);
  }
}

// ── T3.3: Race mode toggle (Sprint Race ↔ Time Trial) ──────────────────
function dmToggleRaceMode() {
  _dmRaceMode = (_dmRaceMode === 'sprint') ? 'timetrial' : 'sprint';
  const btn = document.getElementById('dmModeBtn');
  if (btn) btn.textContent = (_dmRaceMode === 'sprint') ? '🏁 SPRINT RACE' : '⏱ TIME TRIAL';
  // Hide / show AI cars
  for (const ai of _aiCars) {
    if (ai.group) ai.group.visible = (_dmRaceMode === 'sprint');
  }
  // Update position HUD accordingly
  const posEl = document.getElementById('dmPosition');
  if (posEl) {
    posEl.style.display = (_dmRaceMode === 'sprint') ? '' : 'none';
  }
}
window.dmToggleRaceMode = dmToggleRaceMode;

// ── RESTART RACE ───────────────────────────────────────────────────────────────
function dmRestartRace() {
  resetCar();
  _dmRaceState = 'idle';
  // Re-show countdown for race mode; in practice just reset straight away
  if (_dmSpeedMode === 'race') {
    _dmStartCountdown();
  } else {
    _dmRaceState = 'racing';
  }
  if (typeof speakRadio === 'function') speakRadio('Box box. Restarting now. Lights out!', 'engineer');
}
window.dmRestartRace = dmRestartRace;

// ── TRACK INSTRUCTIONS (practice mode) ────────────────────────────────────────
// Looks ahead on the track curve to tell the driver what's coming next.
// Returns an object { icon, text, color } or null when not in practice mode.
//
// COORDINATE SYSTEM NOTE:
//   dmCurve[i].z = 40 + p[1] * (WORLD_H-80)  →  z increases DOWNWARD on screen.
//   This is a left-handed (screen) coordinate system.
//   Cross product ax*bz - az*bx > 0  ⟹  clockwise in screen space  ⟹  RIGHT turn.
//   Cross product < 0  ⟹  counter-clockwise  ⟹  LEFT turn.
//   (Verified: pressing D/Right increases dmCar.angle → car moves toward +z = south = RIGHT.)
function _getTrackInstruction() {
  if (_dmSpeedMode !== 'practice') return null;
  if (!dmCurve || dmCurve.length < 10) return null;

  const N    = dmCurve.length;
  const cur  = closestOnCurve(dmCar.x, dmCar.y);
  const idx  = cur.idx;
  const prog = cur.t;

  // ── 1. DRS zone check (highest priority) ─────────────────────────────────
  const tc = TRACK_CHARS[dmTrackKey];
  if (tc && tc.drs) {
    for (const z of tc.drs) {
      // Inside zone → FULL THROTTLE
      if (prog >= z.s && prog <= z.e) {
        return { icon: '⚡', text: 'FULL THROTTLE', color: '#00c853' };
      }
      // Approaching zone within 6% of track → warn
      const distToZone = (z.s - prog + 1) % 1;
      if (distToZone > 0 && distToZone < 0.06) {
        return { icon: '↗', text: 'DRS ZONE AHEAD', color: '#00c853' };
      }
    }
  }

  // ── 2. Corner detection via heading comparison ────────────────────────────
  // Compare the car's CURRENT heading to the heading at the lookahead point.
  // This directly tells us "how much do I need to turn in the next N points?"
  // Using 5% of track length — tight enough to not skip past nearby corners
  // (Monaco/Singapore/Hungaroring have corners every 3-8% of track length).
  const lookahead = Math.max(6, Math.floor(N * 0.05));

  // Current direction of travel (smooth it over a few points)
  const iC1 = idx;
  const iC2 = (idx + 3) % N;
  const curDx = dmCurve[iC2].x - dmCurve[iC1].x;
  const curDz = dmCurve[iC2].z - dmCurve[iC1].z;

  // Direction at the lookahead point
  const iL1 = (idx + lookahead) % N;
  const iL2 = (idx + lookahead + 3) % N;
  const laDx = dmCurve[iL2].x - dmCurve[iL1].x;
  const laDz = dmCurve[iL2].z - dmCurve[iL1].z;

  // Cross product of current direction × lookahead direction.
  // In screen-z-down space: cross > 0 = RIGHT, cross < 0 = LEFT.
  const cross = curDx * laDz - curDz * laDx;

  // Angle between current and lookahead headings — determines sharpness.
  const magCur = Math.sqrt(curDx*curDx + curDz*curDz);
  const magLa  = Math.sqrt(laDx*laDx + laDz*laDz);
  const cosA   = (magCur > 0 && magLa > 0)
    ? (curDx*laDx + curDz*laDz) / (magCur * magLa) : 1;
  const turnAngle = Math.acos(Math.max(-1, Math.min(1, cosA)));

  if (turnAngle < 0.10) {
    return { icon: '→', text: 'STRAIGHT', color: '#ffffff' };
  } else if (cross > 0) {
    // ── RIGHT turn ──────────────────────────────────────────────────────────
    if (turnAngle > 0.60)       return { icon: '↪', text: 'SHARP RIGHT',  color: '#ffd400' };
    else if (turnAngle > 0.25)  return { icon: '↱', text: 'TURN RIGHT',   color: '#4db8ff' };
    else                         return { icon: '⟶', text: 'SLIGHT RIGHT', color: '#c8e6ff' };
  } else {
    // ── LEFT turn ───────────────────────────────────────────────────────────
    if (turnAngle > 0.60)       return { icon: '↩', text: 'SHARP LEFT',   color: '#ffd400' };
    else if (turnAngle > 0.25)  return { icon: '↰', text: 'TURN LEFT',    color: '#4db8ff' };
    else                         return { icon: '⟵', text: 'SLIGHT LEFT',  color: '#c8e6ff' };
  }
}

// ── T3.2: Overtake banner ─────────────────────────────────────────────
function _dmShowOvertake(text, isNegative) {
  const el = document.getElementById('dmOvertake');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
  el.style.background = isNegative
    ? 'linear-gradient(135deg, rgba(60,60,80,0.95), rgba(20,20,40,0.95))'
    : 'linear-gradient(135deg, rgba(225,6,0,0.95), rgba(160,0,0,0.95))';
  el.style.borderColor = isNegative ? '#888' : '#ffd400';
  _dmOvertakeHideMs = performance.now() + 1600;
  // Re-trigger CSS animation
  el.style.animation = 'none';
  el.offsetHeight;
  el.style.animation = '';
}

// ═══════════════════════════════════════════════════════════════════════════
//  REALISM FX — tyre smoke, dust, exhaust flame, speed lines
// ═══════════════════════════════════════════════════════════════════════════

function _makeSmokeTex() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0,   'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
function _makeFlameTex() {
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 48;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(16, 18, 1, 16, 20, 22);
  g.addColorStop(0,   'rgba(255,255,220,1)');
  g.addColorStop(0.3, 'rgba(255,160,40,0.9)');
  g.addColorStop(0.7, 'rgba(220,60,20,0.5)');
  g.addColorStop(1,   'rgba(120,20,60,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 48);
  return new THREE.CanvasTexture(cv);
}

function _dmInitFX() {
  // ── Sprite pool for smoke / dust ──
  _smokePool = [];
  _smokeIdx = 0;
  const smokeTex = _makeSmokeTex();
  for (let i = 0; i < 36; i++) {
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0, depthWrite: false,
    }));
    spr.visible = false;
    spr.userData = { life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, grow: 0 };
    _scene.add(spr);
    _smokePool.push(spr);
  }

  // ── Exhaust flame — rides on the car's tail (car nose = local -Z) ──
  _exhaustFlame = new THREE.Sprite(new THREE.SpriteMaterial({
    map: _makeFlameTex(), transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  _exhaustFlame.scale.set(1.6, 2.2, 1);
  _exhaustFlame.position.set(0, 1.3, 8.2);
  _exhaustFlame.visible = false;
  if (_carBody) _carBody.add(_exhaustFlame);

  // ── 2D speed-line overlay canvas (stacked over the 3D canvas) ──
  _fxCanvas = document.getElementById('dmFXCanvas');
  if (!_fxCanvas) {
    _fxCanvas = document.createElement('canvas');
    _fxCanvas.id = 'dmFXCanvas';
    _fxCanvas.width = VIEW_W; _fxCanvas.height = VIEW_H;
    _fxCanvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;';
    const wrap = document.querySelector('.dm-canvas-wrap');
    if (wrap) wrap.appendChild(_fxCanvas);
  }
  _fxCtx = _fxCanvas.getContext('2d');
  _speedStreaks = [];
}

function _spawnSmoke(x, y, z, color, scale, life) {
  const spr = _smokePool[_smokeIdx];
  if (!spr) return;
  _smokeIdx = (_smokeIdx + 1) % _smokePool.length;
  spr.position.set(x, y, z);
  spr.material.color.setHex(color);
  spr.material.opacity = 0.55;
  spr.scale.set(scale, scale, 1);
  spr.userData = {
    life, maxLife: life,
    vx: (Math.random()-0.5) * 0.25,
    vy: 0.06 + Math.random() * 0.08,
    vz: (Math.random()-0.5) * 0.25,
    grow: 0.10 + Math.random() * 0.08,
  };
  spr.visible = true;
}

function _dmUpdateFX(dt) {
  if (!_scene) return;
  const sp = Math.min(1, Math.abs(dmCar.speed) / (C.maxSpeed || 1));

  // ── Emit smoke / dust based on car state ──
  const rearX = dmCar.x - Math.cos(dmCar.angle) * 7.5;
  const rearZ = dmCar.y - Math.sin(dmCar.angle) * 7.5;
  const { dist } = closestOnCurve(dmCar.x, dmCar.y);
  const offTrack = dist > TRACK_HALF_W + 18;

  if (dmCar.spinTime > 0) {
    // Spinning — heavy white tyre smoke
    _spawnSmoke(rearX, 1.0, rearZ, 0xffffff, 3.2, 42);
  } else if (offTrack && sp > 0.2) {
    // Off track — brown dust kicked up
    if (Math.random() < 0.7) _spawnSmoke(rearX, 0.8, rearZ, 0xc2a46b, 2.6, 34);
  } else if (dmCar.brake > 0.75 && sp > 0.45) {
    // Hard braking — lockup smoke at the rear tyres
    if (Math.random() < 0.5) _spawnSmoke(rearX, 0.7, rearZ, 0xe8e8ee, 1.8, 26);
  } else if (dmCar.throttle > 0.9 && sp < 0.25 && _dmRaceState === 'racing') {
    // Launch wheelspin
    if (Math.random() < 0.6) _spawnSmoke(rearX, 0.7, rearZ, 0xdddde4, 2.0, 30);
  }

  // ── Advance smoke particles ──
  for (const spr of _smokePool) {
    if (!spr.visible) continue;
    const u = spr.userData;
    u.life -= dt;
    if (u.life <= 0) { spr.visible = false; continue; }
    spr.position.x += u.vx * dt;
    spr.position.y += u.vy * dt;
    spr.position.z += u.vz * dt;
    const s = spr.scale.x + u.grow * dt;
    spr.scale.set(s, s, 1);
    spr.material.opacity = 0.55 * (u.life / u.maxLife);
  }

  // ── Exhaust flame flicker ──
  if (_exhaustFlame) {
    const show = (dmCar.throttle > 0.85 && Math.random() < 0.45) ||
                 (dmCar.brake > 0.5 && sp > 0.5 && Math.random() < 0.30);  // overrun crackle
    _exhaustFlame.visible = show && !_cockpitMode;
    if (show) {
      const f = 0.8 + Math.random() * 0.7;
      _exhaustFlame.scale.set(1.2 * f, 1.8 * f, 1);
    }
  }

  // ── Speed lines + vignette on the 2D overlay ──
  if (_fxCtx) {
    const ctx = _fxCtx, W = _fxCanvas.width, H = _fxCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (sp > 0.5 && !_cockpitMode) {
      const intensity = (sp - 0.5) * 2;          // 0..1 over top half of speed range
      // Maintain streak pool
      while (_speedStreaks.length < 22) {
        const a = Math.random() * Math.PI * 2;
        _speedStreaks.push({ a, r: 0.30 + Math.random() * 0.35, spd: 0.010 + Math.random() * 0.022 });
      }
      const cx = W/2, cy = H/2, maxR = Math.hypot(cx, cy);
      ctx.lineCap = 'round';
      for (const s of _speedStreaks) {
        s.r += s.spd * dt * (0.5 + intensity);
        if (s.r > 1) { s.r = 0.30 + Math.random() * 0.2; s.a = Math.random() * Math.PI * 2; }
        const r0 = s.r * maxR, r1 = r0 + (14 + 40 * intensity) * (s.r);
        ctx.strokeStyle = `rgba(255,255,255,${(0.16 * intensity * s.r).toFixed(3)})`;
        ctx.lineWidth = 1 + s.r * 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(s.a) * r0, cy + Math.sin(s.a) * r0);
        ctx.lineTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1);
        ctx.stroke();
      }
      // Speed vignette — darkens edges, focuses the eye down the road
      const vg = ctx.createRadialGradient(cx, cy, maxR * 0.55, cx, cy, maxR);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${(0.28 * intensity).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  MULTIPLAYER — render the opponent car + sync hooks (see multiplayer.js)
// ═══════════════════════════════════════════════════════════════════════════

// Floating nameplate sprite that always faces the camera.
function _mpMakeNameplate(name) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(0,180,230,0.92)';
  _roundRectPath(c, 4, 8, 248, 48, 12); c.fill();
  c.fillStyle = '#00121a';
  c.font = '900 30px "Titillium Web", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText((name || 'RIVAL').toUpperCase().slice(0, 12), 128, 33);
  const tex = new THREE.CanvasTexture(cv);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  spr.scale.set(15, 3.75, 1);
  spr.position.set(0, 13, 0);
  spr.renderOrder = 999;
  return spr;
}
function _roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Build the opponent car (cloned RB19, tinted cyan) once the model is ready.
function _mpEnsureOpponent() {
  const MP = window.MP;
  if (!MP || !MP.connected || !MP.remote) return;
  if (_mpCarGroup || !_dmCarModel || !_scene) return;

  const inst = _dmCarModel.clone(true);
  inst.traverse(obj => {
    if (obj.isMesh && obj.material) {
      const m = obj.material.clone();
      if (m.color) m.color = new THREE.Color(0x00d5ff);   // bright cyan rival
      if (m.emissive) { m.emissive = new THREE.Color(0x004a5a); m.emissiveIntensity = 0.6; }
      obj.material = m;
    }
  });
  const group = new THREE.Group();
  group.add(inst);
  const shadow = _makeBlobShadow(18, 9, 0.5);
  shadow.position.y = 0.60;
  group.add(shadow);
  group.add(_mpMakeNameplate(MP.opponentName));
  _scene.add(group);
  _mpCarGroup = group;
  _mpLerp = { x: MP.remote.x, y: MP.remote.y, a: MP.remote.a };
}

// Smoothly move the opponent toward the latest received state each frame.
function _mpUpdateOpponent(dt) {
  const MP = window.MP;
  if (!MP || !MP.connected) { if (_mpCarGroup) _mpRemoveOpponent(); return; }
  if (!MP.remote) return;
  _mpEnsureOpponent();
  if (!_mpCarGroup || !_mpLerp) return;

  const k = Math.min(1, 0.28 * dt);
  _mpLerp.x += (MP.remote.x - _mpLerp.x) * k;
  _mpLerp.y += (MP.remote.y - _mpLerp.y) * k;
  // shortest-arc angle interpolation
  let da = MP.remote.a - _mpLerp.a;
  while (da >  Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  _mpLerp.a += da * k;

  _mpCarGroup.position.set(_mpLerp.x, 0, _mpLerp.y);
  _mpCarGroup.rotation.y = -_mpLerp.a - Math.PI / 2;

  _mpUpdateGapHUD();
}

function _mpRemoveOpponent() {
  if (_mpCarGroup && _scene) _scene.remove(_mpCarGroup);
  _mpCarGroup = null;
  _mpLerp = null;
  const gap = document.getElementById('dmMpGap');
  if (gap) gap.style.display = 'none';
}

// Live gap banner: who's ahead in the 2-car race, and by how much.
function _mpUpdateGapHUD() {
  const MP = window.MP;
  const el = document.getElementById('dmMpGap');
  if (!el || !MP || !MP.connected || !MP.remote) { if (el) el.style.display = 'none'; return; }
  const myTotal    = (dmCar.lapCount || 0) + trackProgress(dmCar.x, dmCar.y);
  const theirTotal = (MP.remote.l || 0) + (MP.remote.p || 0);
  const ahead = myTotal >= theirTotal;
  const gapLaps = Math.abs(myTotal - theirTotal);
  const gapSec  = Math.min(99, gapLaps * 90).toFixed(1);   // ~90 s nominal lap
  el.style.display = 'flex';
  el.className = 'dm-mp-gap ' + (ahead ? 'lead' : 'trail');
  el.innerHTML = (gapLaps < 0.0008)
    ? `<b>1st</b><span>SIDE&nbsp;BY&nbsp;SIDE</span><i>0.0s</i>`
    : (ahead
        ? `<b>1st</b><span>LEADING</span><i>+${gapSec}s</i>`
        : `<b>2nd</b><span>CHASING ${MP.opponentName}</span><i>-${gapSec}s</i>`);
}

// ── Sync hooks (called from multiplayer.js) ──────────────────────────────────
window.onMpConnect = function(role) {
  // Hide AI opponents — this is a straight 1-v-1 between the two humans
  for (const ai of _aiCars) { if (ai.group) ai.group.visible = false; }
  _dmRaceState = 'idle';
  _mpStartAllowed = false;
  resetCar();
  // Reveal the host's START button; joiner just waits
  const sb = document.getElementById('dmMpStartBtn');
  if (sb) sb.style.display = (role === 'host') ? '' : 'none';
};

window.onMpTrack = function(trackKey) {
  // Joiner switches to whatever circuit the host is racing
  if (!trackKey || trackKey === dmTrackKey) return;
  const sel = document.getElementById('trackSelect');
  if (sel) sel.value = trackKey;
  // Re-init driver mode on the host's track (keeps the live MP connection)
  if (typeof initDriverMode === 'function') initDriverMode('dmCanvas', trackKey);
};

window.onMpStart = function() {
  _mpStartAllowed = true;
  resetCar();
  _dmStartCountdown();
};

window.onMpDisconnect = function() {
  _mpRemoveOpponent();
  for (const ai of _aiCars) { if (ai.group) ai.group.visible = (_dmRaceMode === 'sprint'); }
  const sb = document.getElementById('dmMpStartBtn');
  if (sb) sb.style.display = 'none';
};

// Host-only: launch the synced race for both players.
function dmMpHostStart() {
  if (!window.MP || !window.MP.connected || window.MP.role !== 'host') return;
  if (typeof mpStartRaceSignal === 'function') mpStartRaceSignal();
  _mpStartAllowed = true;
  resetCar();
  _dmStartCountdown();
}
window.dmMpHostStart = dmMpHostStart;

// ── Render loop ───────────────────────────────────────────────────────────────
function dmRender() {
  if (!_renderer || !_scene || !_camera) return;
  updateCamera();
  _mpUpdateOpponent(_dmLastDt || 1);
  drawMiniMap();
  _renderer.render(_scene, _camera);
  drawCockpitHUD();
  dmUpdateKeyHUD();
}

// ── On-screen keyboard HUD: highlights the pressed keys live ────────────
function dmUpdateKeyHUD() {
  const map = {
    up:    dmKeys['ArrowUp']    || dmKeys['KeyW'],
    down:  dmKeys['ArrowDown']  || dmKeys['KeyS'],
    left:  dmKeys['ArrowLeft']  || dmKeys['KeyA'],
    right: dmKeys['ArrowRight'] || dmKeys['KeyD'],
    space: dmKeys['Space'],
    r:     dmKeys['KeyR'],
  };
  for (const k in map) {
    const el = document.querySelector(`.dm-key[data-key="${k}"]`);
    if (el) el.classList.toggle('active', !!map[k]);
  }
}

// ── Fullscreen toggle (Real Racing 3 / immersive feel) ─────────────────
let _dmFullscreen = false;
function dmToggleFullscreen() {
  const wrap = document.querySelector('.dm-canvas-wrap');
  if (!wrap) return;
  _dmFullscreen = !_dmFullscreen;
  wrap.classList.toggle('dm-fullscreen', _dmFullscreen);
  document.body.classList.toggle('dm-fs-active', _dmFullscreen);
  setTimeout(() => {
    if (!_renderer || !_camera) return;
    if (_dmFullscreen) {
      const W = window.innerWidth, H = window.innerHeight;
      _renderer.setSize(W, H);
      _camera.aspect = W / H;
    } else {
      _renderer.setSize(VIEW_W, VIEW_H);
      _camera.aspect = VIEW_W / VIEW_H;
    }
    _camera.updateProjectionMatrix();
  }, 60);
}
window.dmToggleFullscreen = dmToggleFullscreen;

// ESC to exit fullscreen
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && _dmFullscreen) dmToggleFullscreen();
});

function dmGameLoop(ts) {
  if (!dmRunning) return;
  const dt = _dmLastTime ? Math.min((ts - _dmLastTime) / 16.67, 2) : 1;
  _dmLastTime = ts;
  _dmLastDt = dt;
  const mpOn = !!(window.MP && window.MP.connected);
  // Wrap each subsystem so any single bug never freezes the entire game loop.
  try { _dmUpdateCountdown(); } catch (e) { console.error('[dm] countdown err:', e); }
  try { dmPhysicsUpdate(dt);   } catch (e) { console.error('[dm] physics  err:', e); }
  if (!mpOn) { try { _updateAICars(dt); } catch (e) { console.error('[dm] AI err:', e); } }
  try { _dmUpdateFX(dt);       } catch (e) { console.error('[dm] fx       err:', e); }
  // Stream our car to the opponent (throttled inside mpSendState)
  if (mpOn && typeof mpSendState === 'function') {
    try {
      mpSendState({
        x: dmCar.x, y: dmCar.y, a: dmCar.angle, sp: dmCar.speed,
        g: dmCar.gear, dr: dmCar.drs,
        l: dmCar.lapCount || 0, p: trackProgress(dmCar.x, dmCar.y),
      });
    } catch (e) { console.error('[dm] mp send err:', e); }
  }
  try { dmRender();            } catch (e) { console.error('[dm] render   err:', e); }
  dmFrame = requestAnimationFrame(dmGameLoop);
}

// ── Public API ────────────────────────────────────────────────────────────────
function initDriverMode(canvasId, trackKey) {
  const canvasEl = document.getElementById(canvasId);
  if (!canvasEl) return;

  stopDriverMode();

  _mmCanvas = document.getElementById('dmMiniMap');
  _mmCtx    = _mmCanvas ? _mmCanvas.getContext('2d') : null;

  initScene(canvasEl);
  buildDMTrack(trackKey || 'monza');
  if (typeof setup !== 'undefined') calibrateFromSetup(setup);
  else _applySpeedMode();   // no setup yet — still apply practice/race scaling to defaults
  buildCarMesh();
  _dmInitFX();
  resetCar();

  if (typeof startEngineSound === 'function') startEngineSound();

  // Init HUD overlay canvas
  _hudOverlay = document.getElementById('dmHUDOverlay');
  _hudCtx2D = _hudOverlay ? _hudOverlay.getContext('2d') : null;
  if (_hudOverlay) _hudOverlay.style.display = 'none';

  const _typing = e => {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  };
  const onDown = e => {
    if (_typing(e)) return;   // don't drive the car while typing (e.g. room code)
    // Swallow browser defaults for game keys — fixes "Left arrow does nothing"
    // (when focus is on body, Left/Right can trigger horizontal scroll / nav)
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space',
         'KeyW','KeyA','KeyS','KeyD'].includes(e.code)) {
      e.preventDefault();
    }
    dmKeys[e.code] = true;
    if (e.code === 'KeyR') { resetCar(); if (typeof speakRadio === 'function') speakRadio('Car reset. Ready to go!', 'engineer'); }
    if (e.code === 'KeyC') dmToggleCockpit();
    // (removed) KeyV camera cycle
  };
  const onUp = e => {
    if (_typing(e)) return;
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
    dmKeys[e.code] = false;
  };
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup',   onUp);
  canvasEl._onDown = onDown;
  canvasEl._onUp   = onUp;

  dmRunning = true;
  _dmLastTime = null;
  // Ensure we start in ARCADE cam every time (top-down view — easiest to read)
  // (removed) camera-mode reset
  _cockpitMode = false;
  if (typeof _dmApplyCamUI === 'function') _dmApplyCamUI();
  dmFrame = requestAnimationFrame(dmGameLoop);
}

function stopDriverMode() {
  dmRunning = false;
  if (dmFrame) { cancelAnimationFrame(dmFrame); dmFrame = null; }
  if (typeof stopEngineSound === 'function') stopEngineSound();
  if (typeof stopSpeech     === 'function') stopSpeech();
  dmKeys = {};
  const el = document.getElementById('dmCanvas');
  if (el?._onDown) { window.removeEventListener('keydown', el._onDown); window.removeEventListener('keyup', el._onUp); }
  if (_renderer)   { _renderer.dispose(); _renderer = null; }
  _scene = null; _camera = null; _carGroup = null; _trackGroup = null;
  _cockpitMode = false;
  _cockpitGroup = null;
  _steeringWheel = null;
  _dmCamPos = null; _dmCamLook = null;
  _dmRaceState = "idle";
  // FX teardown
  _carBody = null; _dmSun = null;
  _smokePool = []; _exhaustFlame = null; _speedStreaks = [];
  if (_fxCtx && _fxCanvas) _fxCtx.clearRect(0, 0, _fxCanvas.width, _fxCanvas.height);
  _dmShakeImpulse = 0;
  // Drop opponent mesh refs (scene is gone). MP connection itself survives a
  // re-init so the opponent is rebuilt on the new track by _mpEnsureOpponent().
  _mpCarGroup = null; _mpLerp = null;
}

function refreshDriverModeSetup() {
  if (typeof setup !== 'undefined') calibrateFromSetup(setup);
}
