'use strict';

// ── Catmull-Rom spline interpolation ──────────────────────────────────────────
function catmullRomPoints(pts, closed = true, steps = 12) {
  const result = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let t = 0; t < steps; t++) {
      const s = t / steps;
      const s2 = s * s, s3 = s2 * s;
      const x = 0.5 * ((2*p1[0]) + (-p0[0]+p2[0])*s + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*s2 + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*s3);
      const y = 0.5 * ((2*p1[1]) + (-p0[1]+p2[1])*s + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*s2 + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*s3);
      result.push([x, y]);
    }
  }
  if (closed) result.push(result[0]);
  return result;
}

// Normalise t ∈ [0,1] → index into interpolated points array
function pointAtT(curve, t) {
  const idx = Math.min(Math.floor(t * (curve.length - 1)), curve.length - 2);
  const frac = t * (curve.length - 1) - idx;
  return [
    curve[idx][0] + frac * (curve[idx+1][0] - curve[idx][0]),
    curve[idx][1] + frac * (curve[idx+1][1] - curve[idx][1]),
  ];
}

// ── Canvas helpers ────────────────────────────────────────────────────────────
function toCanvas(pt, bbox, W, H, pad = 28) {
  return [
    pad + (pt[0] - bbox.minX) / (bbox.maxX - bbox.minX) * (W - 2*pad),
    pad + (pt[1] - bbox.minY) / (bbox.maxY - bbox.minY) * (H - 2*pad),
  ];
}

function getBBox(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// ── Track renderer ────────────────────────────────────────────────────────────
let animFrame = null;
let animT = 0;
let isAnimating = false;
let currentCurve = null;
let currentBBox = null;

function drawTrack(canvasId, trackKey) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const track = TRACK_DATA[trackKey];
  if (!track) return;

  const raw = catmullRomPoints(track.pts, true, 16);
  currentCurve = raw;
  currentBBox = getBBox(raw);
  const bbox = currentBBox;

  function toPx(pt) { return toCanvas(pt, bbox, W, H, 30); }

  ctx.clearRect(0, 0, W, H);

  // ── Track shadow ──
  ctx.beginPath();
  raw.forEach((p, i) => {
    const [cx, cy] = toPx(p);
    i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
  });
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // ── Asphalt base ──
  ctx.beginPath();
  raw.forEach((p, i) => {
    const [cx, cy] = toPx(p);
    i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
  });
  ctx.strokeStyle = '#3a3a48';
  ctx.lineWidth = 11;
  ctx.stroke();

  // ── DRS zones (green overlay) ──
  (track.drs || []).forEach(zone => {
    const startIdx = Math.floor(zone.s * (raw.length - 1));
    const endIdx   = Math.floor(zone.e * (raw.length - 1));
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const [cx, cy] = toPx(raw[i]);
      i === startIdx ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
    }
    ctx.strokeStyle = 'rgba(0,214,107,0.85)';
    ctx.lineWidth = 11;
    ctx.stroke();
  });

  // ── Braking zones (red/orange overlay) ──
  (track.braking || []).forEach(zone => {
    const startIdx = Math.floor(zone.s * (raw.length - 1));
    const endIdx   = Math.floor(zone.e * (raw.length - 1));
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const [cx, cy] = toPx(raw[i]);
      i === startIdx ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
    }
    ctx.strokeStyle = 'rgba(225,6,0,0.75)';
    ctx.lineWidth = 11;
    ctx.stroke();
  });

  // ── White centre line ──
  ctx.beginPath();
  raw.forEach((p, i) => {
    const [cx, cy] = toPx(p);
    i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 10]);
  ctx.stroke();
  ctx.setLineDash([]);

  // ── Start/finish line ──
  const [sx, sy] = toPx(raw[0]);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-6, -3, 12, 6);
  // chequered mini
  const sq = 3;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      if ((r + c) % 2 === 0) {
        ctx.fillStyle = '#111';
        ctx.fillRect(-6 + c*sq, -3 + r*sq, sq, sq);
      }
    }
  }
  ctx.restore();

  // ── Corner markers ──
  ctx.font = 'bold 9px "Segoe UI", system-ui, sans-serif';
  (track.cornerMarkers || []).forEach(cm => {
    const pt = pointAtT(raw, cm.t);
    const [cx, cy] = toPx(pt);
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd700';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cm.num, cx, cy);
  });

  // ── Track name watermark ──
  ctx.font = 'bold 11px "Segoe UI", system-ui';
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(track.name.toUpperCase(), W/2, 6);

  // Start animation
  if (animFrame) cancelAnimationFrame(animFrame);
  animT = 0;
  isAnimating = true;
  animateCarSmall(ctx, raw, bbox, W, H, track);
}

function animateCarSmall(ctx, raw, bbox, W, H, track) {
  function toPx(pt) { return toCanvas(pt, bbox, W, H, 30); }

  function draw() {
    if (!isAnimating) return;
    // Erase only the small region around the car by redrawing entire canvas is too heavy;
    // instead we use a full redraw at low frequency — track is cached below
    drawTrackStatic(ctx, raw, bbox, W, H, track);

    // Car dot
    const [cx, cy] = toPx(pointAtT(raw, animT));
    // Glow
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 12);
    grd.addColorStop(0, 'rgba(225,6,0,0.9)');
    grd.addColorStop(1, 'rgba(225,6,0,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI*2);
    ctx.fillStyle = grd;
    ctx.fill();
    // Car body
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI*2);
    ctx.fillStyle = '#e10600';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Speed readout
    const spd = track.speedProfile || [];
    const spdIdx = Math.floor(animT * (spd.length - 1));
    const speed = spd[spdIdx] || 250;
    ctx.font = 'bold 10px "Segoe UI"';
    ctx.fillStyle = '#e10600';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${speed} km/h`, cx + 9, cy - 8);

    animT = (animT + 0.0025) % 1;
    animFrame = requestAnimationFrame(draw);
  }
  draw();
}

// Cached static track draw (without car) — called each animation frame
function drawTrackStatic(ctx, raw, bbox, W, H, track) {
  function toPx(pt) { return toCanvas(pt, bbox, W, H, 30); }
  ctx.clearRect(0, 0, W, H);

  // Shadow
  ctx.beginPath();
  raw.forEach((p,i) => { const [x,y]=toPx(p); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
  ctx.strokeStyle='rgba(0,0,0,0.45)'; ctx.lineWidth=14; ctx.lineJoin='round'; ctx.lineCap='round'; ctx.stroke();

  // Asphalt
  ctx.beginPath();
  raw.forEach((p,i) => { const [x,y]=toPx(p); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
  ctx.strokeStyle='#3a3a48'; ctx.lineWidth=11; ctx.stroke();

  // DRS
  (track.drs||[]).forEach(z => {
    const s=Math.floor(z.s*(raw.length-1)), e=Math.floor(z.e*(raw.length-1));
    ctx.beginPath();
    for(let i=s;i<=e;i++){const[x,y]=toPx(raw[i]);i===s?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle='rgba(0,214,107,0.85)'; ctx.lineWidth=11; ctx.stroke();
  });

  // Braking
  (track.braking||[]).forEach(z => {
    const s=Math.floor(z.s*(raw.length-1)), e=Math.floor(z.e*(raw.length-1));
    ctx.beginPath();
    for(let i=s;i<=e;i++){const[x,y]=toPx(raw[i]);i===s?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle='rgba(225,6,0,0.75)'; ctx.lineWidth=11; ctx.stroke();
  });

  // Dashed centre
  ctx.beginPath();
  raw.forEach((p,i)=>{const[x,y]=toPx(p);i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);});
  ctx.strokeStyle='rgba(255,255,255,0.06)'; ctx.lineWidth=1.5; ctx.setLineDash([6,10]); ctx.stroke(); ctx.setLineDash([]);

  // Start line
  const[sx,sy]=toPx(raw[0]);
  ctx.save(); ctx.translate(sx,sy);
  ctx.fillStyle='#fff'; ctx.fillRect(-6,-3,12,6);
  for(let r=0;r<2;r++)for(let c=0;c<4;c++)if((r+c)%2===0){ctx.fillStyle='#111';ctx.fillRect(-6+c*3,-3+r*3,3,3);}
  ctx.restore();

  // Corners
  ctx.font='bold 9px "Segoe UI",system-ui,sans-serif';
  (track.cornerMarkers||[]).forEach(cm=>{
    const[cx,cy]=toPx(pointAtT(raw,cm.t));
    ctx.beginPath(); ctx.arc(cx,cy,7,0,Math.PI*2);
    ctx.fillStyle='#ffd700'; ctx.fill();
    ctx.strokeStyle='#000'; ctx.lineWidth=1.5; ctx.stroke();
    ctx.fillStyle='#000'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(cm.num,cx,cy);
  });
}

function stopAnimation() {
  isAnimating = false;
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
}

// ── Track info panel ──────────────────────────────────────────────────────────
function renderTrackInfo(trackKey) {
  const el = document.getElementById('trackInfoPanel');
  if (!el) return;
  const t = TRACK_DATA[trackKey];
  if (!t) return;
  el.innerHTML = `
    <div class="ti-header">
      <span class="ti-flag">${t.flag}</span>
      <div>
        <div class="ti-name">${t.name}</div>
        <div class="ti-type">${t.type}</div>
      </div>
    </div>
    <p class="ti-blurb">${t.blurb}</p>
    <div class="ti-stats">
      <div class="ti-stat"><span class="ti-stat-val">${t.length} km</span><span class="ti-stat-lbl">Length</span></div>
      <div class="ti-stat"><span class="ti-stat-val">${t.laps}</span><span class="ti-stat-lbl">Laps</span></div>
      <div class="ti-stat"><span class="ti-stat-val">${t.corners}</span><span class="ti-stat-lbl">Corners</span></div>
    </div>
    <div class="ti-legend">
      <span class="leg-item"><span class="leg-dot drs"></span>DRS Zone</span>
      <span class="leg-item"><span class="leg-dot brake"></span>Braking Zone</span>
      <span class="leg-item"><span class="leg-dot marker"></span>Corner</span>
    </div>
  `;
}

// ── F1 School panel ───────────────────────────────────────────────────────────
function renderF1School() {
  const el = document.getElementById('f1SchoolContent');
  if (!el) return;

  // Car SVG diagram
  const carSvg = `
  <svg id="carDiagram" viewBox="0 0 480 180" class="car-diagram">
    <!-- Chassis body -->
    <g id="svg-chassis" class="car-part" onclick="highlightPart('chassis')">
      <ellipse cx="240" cy="110" rx="155" ry="28" fill="#2a2a35" stroke="#555" stroke-width="1.5"/>
      <text x="240" y="115" text-anchor="middle" fill="#666" font-size="9" font-family="Segoe UI">MONOCOQUE</text>
    </g>
    <!-- Side pods -->
    <g id="svg-sidepods" class="car-part" onclick="highlightPart('sidepods')">
      <rect x="120" y="96" width="70" height="28" rx="6" fill="#1e1e28" stroke="#444" stroke-width="1.5"/>
      <rect x="290" y="96" width="70" height="28" rx="6" fill="#1e1e28" stroke="#444" stroke-width="1.5"/>
    </g>
    <!-- Rear wing -->
    <g id="svg-rearwing" class="car-part" onclick="highlightPart('rearwing')">
      <rect x="56" y="84" width="52" height="8" rx="3" fill="#e10600" stroke="#a00" stroke-width="1.5"/>
      <rect x="56" y="96" width="52" height="5" rx="2" fill="#cc0400"/>
      <line x1="68" y1="92" x2="68" y2="101" stroke="#a00" stroke-width="1.5"/>
      <line x1="82" y1="92" x2="82" y2="101" stroke="#a00" stroke-width="1.5"/>
      <line x1="96" y1="92" x2="96" y2="101" stroke="#a00" stroke-width="1.5"/>
    </g>
    <!-- Front wing -->
    <g id="svg-frontwing" class="car-part" onclick="highlightPart('frontwing')">
      <rect x="368" y="115" width="60" height="7" rx="3" fill="#0090ff" stroke="#006cc2" stroke-width="1.5"/>
      <rect x="374" y="107" width="48" height="9" rx="2" fill="#0090ff" stroke="#006cc2" stroke-width="1"/>
      <line x1="380" y1="107" x2="380" y2="115" stroke="#006cc2" stroke-width="1.5"/>
      <line x1="392" y1="107" x2="392" y2="115" stroke="#006cc2" stroke-width="1.5"/>
      <line x1="404" y1="107" x2="404" y2="115" stroke="#006cc2" stroke-width="1.5"/>
      <line x1="416" y1="107" x2="416" y2="115" stroke="#006cc2" stroke-width="1.5"/>
    </g>
    <!-- Nose -->
    <g id="svg-nose" class="car-part" onclick="highlightPart('sidepods')">
      <polygon points="360,105 420,110 360,120" fill="#222230" stroke="#555" stroke-width="1.5"/>
    </g>
    <!-- Wheels -->
    <g id="svg-wheels" class="car-part" onclick="highlightPart('wheels')">
      <!-- Front left -->
      <circle cx="370" cy="132" r="20" fill="#1a1a1a" stroke="#ffd700" stroke-width="2.5"/>
      <circle cx="370" cy="132" r="10" fill="#111" stroke="#444" stroke-width="1"/>
      <circle cx="370" cy="132" r="3" fill="#ffd700"/>
      <!-- Rear left -->
      <circle cx="118" cy="132" r="24" fill="#1a1a1a" stroke="#ffd700" stroke-width="2.5"/>
      <circle cx="118" cy="132" r="12" fill="#111" stroke="#444" stroke-width="1"/>
      <circle cx="118" cy="132" r="3" fill="#ffd700"/>
    </g>
    <!-- Diffuser -->
    <g id="svg-diffuser" class="car-part" onclick="highlightPart('diffuser')">
      <polygon points="80,124 140,120 140,138 80,138" fill="#ff8c00" stroke="#cc6600" stroke-width="1.5" opacity="0.9"/>
      <line x1="95" y1="120" x2="95" y2="138" stroke="#cc6600" stroke-width="1"/>
      <line x1="110" y1="119" x2="110" y2="138" stroke="#cc6600" stroke-width="1"/>
      <line x1="125" y1="119" x2="125" y2="138" stroke="#cc6600" stroke-width="1"/>
    </g>
    <!-- Driver helmet -->
    <ellipse cx="296" cy="97" rx="16" ry="14" fill="#e10600" stroke="#a00" stroke-width="1.5"/>
    <ellipse cx="296" cy="97" rx="12" ry="7" fill="rgba(150,220,255,0.5)" stroke="#adf" stroke-width="1"/>
    <!-- Halo -->
    <path d="M 275,92 Q 295,82 315,92" stroke="#ffd700" stroke-width="2.5" fill="none"/>
  </svg>`;

  let html = carSvg;
  html += '<div class="school-grid">';
  F1_SCHOOL.forEach(comp => {
    html += `
    <div class="school-card" id="card-${comp.id}" onclick="highlightPart('${comp.id}')">
      <div class="school-card-header" style="border-left:4px solid ${comp.color}">
        <span class="school-emoji">${comp.emoji}</span>
        <div>
          <div class="school-name">${comp.name}</div>
          <div class="school-tagline">${comp.tagline}</div>
        </div>
      </div>
      <p class="school-desc">${comp.description}</p>
      <div class="school-fact">${comp.funFact}</div>
    </div>`;
  });
  html += '</div>';
  el.innerHTML = html;
}

function highlightPart(id) {
  // Reset all cards
  document.querySelectorAll('.school-card').forEach(c => c.classList.remove('highlighted'));
  document.querySelectorAll('.car-part').forEach(p => p.classList.remove('active-part'));

  // Highlight selected card
  const card = document.getElementById('card-' + id);
  if (card) {
    card.classList.add('highlighted');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Map id to SVG group
  const svgMap = {
    chassis: 'svg-chassis',
    frontwing: 'svg-frontwing',
    rearwing: 'svg-rearwing',
    wheels: 'svg-wheels',
    sidepods: 'svg-sidepods',
    diffuser: 'svg-diffuser',
  };
  const svgEl = document.getElementById(svgMap[id]);
  if (svgEl) svgEl.classList.add('active-part');
}

// ── Main init ─────────────────────────────────────────────────────────────────
function initTrackView() {
  const trackKey = document.getElementById('trackSelect')?.value || 'monza';
  drawTrack('trackCanvas', trackKey);
  renderTrackInfo(trackKey);
}
