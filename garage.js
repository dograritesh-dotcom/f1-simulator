'use strict';

// ── Garage Mode — canvas car visualisation + AI design chat ──────────────────

// ── Populate driver dropdown ──────────────────────────────────────────────────
function garageInitDriverSelect() {
  const sel = document.getElementById('garageDriverSelect');
  if (!sel || typeof DRIVER_GRID === 'undefined') return;
  const curIdx = typeof selectedDriverIdx !== 'undefined' ? selectedDriverIdx : 0;
  sel.innerHTML = DRIVER_GRID.map((d, i) => `
    <option value="${i}" ${i === curIdx ? 'selected' : ''}>
      #${d.num} ${d.name} — ${d.team}
    </option>`).join('');
}

function garageSelectDriver(idx) {
  // Use app.js's selectDriver() to properly update the internal let variable + re-render driver grid
  if (typeof selectDriver === 'function') selectDriver(parseInt(idx));
  garageRefresh();
  if (typeof broadcastStateChange === 'function') broadcastStateChange();
}

// ── Draw car on canvas ────────────────────────────────────────────────────────
function garageDrawCar() {
  const canvas = document.getElementById('garageCarCanvas');
  if (!canvas) return;
  canvas.width = 900; canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const s      = (typeof setup !== 'undefined') ? setup : {};
  const curIdx = (typeof selectedDriverIdx !== 'undefined') ? selectedDriverIdx : 0;
  const driver = (typeof DRIVER_GRID !== 'undefined') ? DRIVER_GRID[curIdx] : null;
  const tc  = driver?.color  || '#E8002D';
  const acc = driver?.accent || '#ffffff';

  const rideH   = Math.max(20, Math.min(60, s.frontRideHeight || 35));
  const fwAngle = Math.max(0,  Math.min(15, s.frontWingAngle  || 7));
  const rwAngle = Math.max(0,  Math.min(15, s.rearWingAngle   || 8));

  // ── Layout ─────────────────────────────────────────────────────────────────
  const GROUND = 272;
  const LIFT   = (rideH - 20) * 0.4;
  const BASE   = GROUND - LIFT;
  const TR     = 46;       // tyre radius
  const FA     = 726;      // front axle x
  const RA     = 162;      // rear axle x

  // helpers
  function sh(hex, amt) {
    const n=parseInt(hex.replace('#',''),16);
    const r=Math.min(255,Math.max(0,(n>>16)+amt));
    const g=Math.min(255,Math.max(0,((n>>8)&0xff)+amt));
    const b=Math.min(255,Math.max(0,(n&0xff)+amt));
    return `rgb(${r},${g},${b})`;
  }
  function rr(x,y,w,h,r) {
    ctx.beginPath();
    ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y);
    ctx.arcTo(x+w,y,x+w,y+r,r); ctx.lineTo(x+w,y+h-r);
    ctx.arcTo(x+w,y+h,x+w-r,y+h,r); ctx.lineTo(x+r,y+h);
    ctx.arcTo(x,y+h,x,y+h-r,r); ctx.lineTo(x,y+r);
    ctx.arcTo(x,y,x+r,y,r); ctx.closePath();
  }

  // ── BACKGROUND ─────────────────────────────────────────────────────────────
  const bg = ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,'#080b14'); bg.addColorStop(1,'#10131e');
  ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
  // Grid floor lines
  ctx.strokeStyle='rgba(255,255,255,0.04)'; ctx.lineWidth=1;
  for(let gx=0;gx<W;gx+=60){ctx.beginPath();ctx.moveTo(gx,GROUND+TR+2);ctx.lineTo(gx,H);ctx.stroke();}
  ctx.strokeStyle='rgba(255,255,255,0.10)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.moveTo(10,GROUND+TR+2); ctx.lineTo(W-10,GROUND+TR+2); ctx.stroke();
  // Car shadow ellipse
  const shd=ctx.createRadialGradient(W/2,GROUND+TR+4,10,W/2,GROUND+TR+4,330);
  shd.addColorStop(0,'rgba(0,0,0,0.55)'); shd.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=shd;
  ctx.beginPath(); ctx.ellipse(W/2,GROUND+TR+4,330,16,0,0,Math.PI*2); ctx.fill();

  // ── REAR WING ──────────────────────────────────────────────────────────────
  const rwH  = 20 + rwAngle * 2.8;
  const RWX  = RA - 42;
  const RWY  = BASE - 78 - rwH;
  const RWW  = 82;
  // Endplates
  ctx.fillStyle='#111'; rr(RWX,RWY,7,rwH+32,2); ctx.fill();
  rr(RWX+RWW-7,RWY,7,rwH+32,2); ctx.fill();
  ctx.fillStyle=tc; ctx.globalAlpha=0.5;
  ctx.fillRect(RWX+2,RWY+rwH*0.1,5,rwH*0.7);
  ctx.fillRect(RWX+RWW-7,RWY+rwH*0.1,5,rwH*0.7);
  ctx.globalAlpha=1;
  // Main plane
  ctx.fillStyle='#1c1c1c'; rr(RWX+5,RWY+5,RWW-10,rwH*0.52,2); ctx.fill();
  // DRS flap (team colour)
  ctx.fillStyle=tc; rr(RWX+5,RWY+rwH*0.52+6,RWW-10,rwH*0.38,2); ctx.fill();
  // Accent strip
  ctx.fillStyle=acc; ctx.globalAlpha=0.55;
  ctx.fillRect(RWX+6,RWY+rwH*0.52+7,RWW-12,4); ctx.globalAlpha=1;
  // Pillar
  ctx.fillStyle='#222';
  ctx.fillRect(RWX+RWW/2-3,RWY+rwH+32,6,BASE-78-(RWY+rwH+32));

  // ── BEAM WING ──────────────────────────────────────────────────────────────
  ctx.fillStyle='#111'; ctx.fillRect(RA-32,BASE-28,58,5);
  ctx.fillStyle=tc;     ctx.fillRect(RA-30,BASE-34,54,5);

  // ── DIFFUSER ───────────────────────────────────────────────────────────────
  ctx.fillStyle='#0a0a0a';
  ctx.beginPath();
  ctx.moveTo(RA-35,BASE-10); ctx.lineTo(RA+14,BASE-10);
  ctx.lineTo(RA+14,BASE-2);  ctx.lineTo(RA-35,BASE+14);
  ctx.closePath(); ctx.fill();

  // ── REAR SUSPENSION (pull-rod) ─────────────────────────────────────────────
  ctx.strokeStyle='rgba(160,160,160,0.55)'; ctx.lineWidth=1.8;
  [[RA-4,BASE-24,RA-24,BASE-TR*0.65],[RA+12,BASE-22,RA-24,BASE-TR*0.65],
   [RA,BASE-8,RA-26,BASE-TR*0.2]].forEach(([x1,y1,x2,y2])=>{
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
  });

  // ── MAIN BODY ──────────────────────────────────────────────────────────────
  const BL = RA + 10;
  const BR = FA - 10;
  const BT = BASE - 58;
  const BH = 46;

  // Floor plate
  ctx.fillStyle='#0d0d0d'; rr(BL-6,BASE-7,BR-BL+32,9,2); ctx.fill();

  // Sidepod / monocoque shape
  ctx.fillStyle=tc;
  ctx.beginPath();
  ctx.moveTo(BL,BT+BH);
  ctx.lineTo(BL,BT+16);
  ctx.lineTo(BL+28,BT+2);
  ctx.bezierCurveTo(BL+110,BT-8,BL+200,BT-3,BL+290,BT+4);
  ctx.lineTo(BR-18,BT+10);
  ctx.lineTo(BR,BT+BH-4);
  ctx.bezierCurveTo(BR-55,BT+BH+2,BL+200,BT+BH+6,BL+70,BT+BH);
  ctx.closePath(); ctx.fill();

  // Sidepod darkened underside
  ctx.fillStyle=sh(tc,-38);
  ctx.beginPath();
  ctx.moveTo(BL,BT+BH);
  ctx.bezierCurveTo(BL+60,BT+BH+4,BL+200,BT+BH+6,BR-18,BT+BH-2);
  ctx.lineTo(BR,BT+BH-4);
  ctx.bezierCurveTo(BR-20,BT+BH+8,BL+180,BT+BH+10,BL+60,BT+BH+6);
  ctx.closePath(); ctx.fill();

  // Livery accent stripe
  ctx.fillStyle=acc; ctx.globalAlpha=0.6;
  ctx.beginPath();
  ctx.moveTo(BL+55,BT+5); ctx.lineTo(BR-28,BT+8);
  ctx.lineTo(BR-26,BT+17); ctx.lineTo(BL+57,BT+14);
  ctx.closePath(); ctx.fill(); ctx.globalAlpha=1;

  // Sidepod inlet
  const INX=BL+44, INY=BT+12;
  ctx.fillStyle='#050810';
  ctx.beginPath(); ctx.ellipse(INX,INY+12,15,20,-0.08,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle=sh(tc,-45); ctx.lineWidth=2;
  ctx.beginPath(); ctx.ellipse(INX,INY+12,15,20,-0.08,0,Math.PI*2); ctx.stroke();
  // Inlet highlight
  ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.ellipse(INX-3,INY+8,8,11,-0.1,Math.PI*1.1,Math.PI*1.7); ctx.stroke();

  // ── COCKPIT ────────────────────────────────────────────────────────────────
  const CPX = BL + (BR-BL)*0.4;

  ctx.fillStyle=sh(tc,-18);
  ctx.beginPath();
  ctx.ellipse(CPX,BT-2,36,22,0,Math.PI,0,true); ctx.fill();

  ctx.fillStyle='#060912';
  ctx.beginPath();
  ctx.ellipse(CPX,BT+4,28,15,0,Math.PI,0,true); ctx.fill();

  // Visor blue tint
  ctx.fillStyle='rgba(60,130,220,0.28)';
  ctx.beginPath();
  ctx.ellipse(CPX,BT+3,20,7,0,Math.PI,0,true); ctx.fill();

  // ── HALO ───────────────────────────────────────────────────────────────────
  const hg=ctx.createLinearGradient(CPX-42,BT-44,CPX+10,BT);
  hg.addColorStop(0,'#9a7a08'); hg.addColorStop(0.4,'#ffd700'); hg.addColorStop(1,'#c8a010');
  ctx.strokeStyle=hg; ctx.lineWidth=6; ctx.lineCap='round';
  ctx.beginPath();
  ctx.arc(CPX-10,BT-2,36,Math.PI*1.07,Math.PI*-0.02,false); ctx.stroke();
  // T-pillar
  const hpg=ctx.createLinearGradient(CPX-13,BT-38,CPX-7,BT-38);
  hpg.addColorStop(0,'#c8a010'); hpg.addColorStop(1,'#ffd700');
  ctx.fillStyle=hpg; ctx.fillRect(CPX-13,BT-36,6,34);

  // ── ENGINE COVER ───────────────────────────────────────────────────────────
  ctx.fillStyle=sh(tc,-22);
  ctx.beginPath();
  ctx.moveTo(CPX-58,BT+2);
  ctx.bezierCurveTo(CPX-78,BT-18,CPX-105,BT-22,CPX-128,BT-16);
  ctx.lineTo(CPX-132,BT+4); ctx.closePath(); ctx.fill();

  // Air intake on engine cover
  ctx.fillStyle='#050912'; rr(CPX-88,BT-20,30,22,3); ctx.fill();
  ctx.strokeStyle=sh(tc,-30); ctx.lineWidth=1.5; rr(CPX-88,BT-20,30,22,3); ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,0.08)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.moveTo(CPX-82,BT-9); ctx.lineTo(CPX-62,BT-9); ctx.stroke();

  // Wing mirror
  ctx.fillStyle='#1e1e1e'; rr(CPX+20,BT-14,20,6,2); ctx.fill();
  ctx.fillStyle='rgba(120,180,255,0.35)'; rr(CPX+22,BT-13,16,4,1); ctx.fill();

  // ── NOSE ───────────────────────────────────────────────────────────────────
  const NX1=BR, NY1T=BT+12, NY1B=BT+BH-8;
  const NX2=FA+20, NY2=BASE-12;

  ctx.fillStyle=sh(tc,-32);
  ctx.beginPath();
  ctx.moveTo(NX1,NY1B);
  ctx.bezierCurveTo(NX1+40,NY1B+8,NX1+90,NY2+4,NX2,NY2+5);
  ctx.lineTo(NX2,NY2);
  ctx.bezierCurveTo(NX1+88,NY2-2,NX1+38,NY1T+12,NX1,NY1T);
  ctx.closePath(); ctx.fill();

  ctx.fillStyle=tc;
  ctx.beginPath();
  ctx.moveTo(NX1,NY1T);
  ctx.bezierCurveTo(NX1+50,NY1T-10,NX1+118,NY2-20,NX2,NY2-2);
  ctx.lineTo(NX2,NY2);
  ctx.bezierCurveTo(NX1+88,NY2-2,NX1+38,NY1T+12,NX1,NY1B);
  ctx.closePath(); ctx.fill();

  // Nose tip
  ctx.fillStyle='#0e0e0e';
  ctx.beginPath(); ctx.ellipse(NX2+2,NY2,7,4,-0.28,0,Math.PI*2); ctx.fill();

  // ── TURNING VANES ──────────────────────────────────────────────────────────
  ctx.strokeStyle=sh(tc,-18); ctx.lineWidth=2.8; ctx.lineCap='round';
  for(let v=0;v<4;v++){
    ctx.beginPath();
    ctx.moveTo(BL+18+v*9,BASE-12);
    ctx.lineTo(BL+14+v*9,BASE-34); ctx.stroke();
  }

  // ── FRONT SUSPENSION (push-rod) ────────────────────────────────────────────
  ctx.strokeStyle='rgba(160,160,160,0.55)'; ctx.lineWidth=1.8;
  [[FA+8,BASE-26,FA+26,BASE-TR*0.6],[FA-8,BASE-24,FA+26,BASE-TR*0.6],
   [FA+10,BASE-10,FA+28,BASE-TR*0.22]].forEach(([x1,y1,x2,y2])=>{
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
  });

  // ── FRONT WING ─────────────────────────────────────────────────────────────
  const FWCX=FA+18, FWY=BASE-7;
  const fwTilt=fwAngle*0.016;
  ctx.save();
  ctx.translate(FWCX,FWY); ctx.rotate(-fwTilt);

  // Mainplane
  ctx.fillStyle='#111';
  ctx.beginPath();
  ctx.moveTo(-78,2); ctx.lineTo(34,2); ctx.lineTo(34,-6);
  ctx.bezierCurveTo(10,-9,-32,-8,-78,-6); ctx.closePath(); ctx.fill();

  // Flap 2
  ctx.fillStyle=tc;
  ctx.beginPath();
  ctx.moveTo(-72,-7); ctx.lineTo(30,-7); ctx.lineTo(28,-15);
  ctx.bezierCurveTo(4,-18,-38,-16,-72,-13); ctx.closePath(); ctx.fill();

  // Flap 3 top
  ctx.fillStyle=sh(tc,18);
  ctx.beginPath();
  ctx.moveTo(-64,-16); ctx.lineTo(24,-16); ctx.lineTo(22,-22);
  ctx.lineTo(-62,-21); ctx.closePath(); ctx.fill();

  // Accent strip on flap 3
  ctx.fillStyle=acc; ctx.globalAlpha=0.6;
  ctx.beginPath();
  ctx.moveTo(-56,-17); ctx.lineTo(16,-17); ctx.lineTo(14,-21); ctx.lineTo(-54,-20);
  ctx.closePath(); ctx.fill(); ctx.globalAlpha=1;

  // Endplate outer
  ctx.fillStyle='#181818'; rr(-84,-26,9,32,2); ctx.fill();
  ctx.fillStyle=tc; ctx.globalAlpha=0.5; ctx.fillRect(-83,-24,7,14); ctx.globalAlpha=1;
  // Endplate fins (slots)
  ctx.strokeStyle='#000'; ctx.lineWidth=1;
  for(let f=0;f<3;f++){
    ctx.beginPath(); ctx.moveTo(-83,-10+f*5); ctx.lineTo(-76,-10+f*5); ctx.stroke();
  }
  // Nose pylons
  ctx.fillStyle='#181818';
  ctx.fillRect(-5,-24,5,24); ctx.fillRect(12,-20,5,20);

  ctx.restore();

  // ── TYRES ──────────────────────────────────────────────────────────────────
  const cmap={C1:'#e8e8e8',C2:'#e0e0e0',C3:'#ffd700',C4:'#ff9500',C5:'#ff2828',Inter:'#22cc55'};
  const tyreCol=cmap[s.compound]||'#ffd700';

  [[FA,BASE],[RA,BASE]].forEach(([tx,ty])=>{
    // Shadow
    const tsh=ctx.createRadialGradient(tx,ty+TR+2,2,tx,ty+TR+2,TR*0.9);
    tsh.addColorStop(0,'rgba(0,0,0,0.55)'); tsh.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=tsh;
    ctx.beginPath(); ctx.ellipse(tx,ty+TR+3,TR*0.95,9,0,0,Math.PI*2); ctx.fill();

    // Tyre body
    ctx.fillStyle='#181818';
    ctx.beginPath(); ctx.arc(tx,ty,TR,0,Math.PI*2); ctx.fill();

    // Inner gradient sheen
    const tg=ctx.createRadialGradient(tx-14,ty-14,2,tx,ty,TR);
    tg.addColorStop(0,'rgba(70,70,70,0.45)'); tg.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=tg;
    ctx.beginPath(); ctx.arc(tx,ty,TR,0,Math.PI*2); ctx.fill();

    // Compound ring
    ctx.strokeStyle=tyreCol; ctx.lineWidth=4.5;
    ctx.beginPath(); ctx.arc(tx,ty,TR-6,0,Math.PI*2); ctx.stroke();

    // Pirelli lettering
    ctx.save(); ctx.translate(tx,ty); ctx.rotate(0.45);
    ctx.fillStyle='rgba(255,255,255,0.45)';
    ctx.font='bold 6px sans-serif'; ctx.textAlign='center';
    ctx.fillText('PIRELLI',0,-TR+12); ctx.restore();

    // Brake disc
    ctx.strokeStyle='#4a4a4a'; ctx.lineWidth=7;
    ctx.beginPath(); ctx.arc(tx,ty,19,0,Math.PI*2); ctx.stroke();
    ctx.strokeStyle='#333'; ctx.lineWidth=1;
    for(let v=0;v<8;v++){
      const a=v/8*Math.PI*2;
      ctx.beginPath();
      ctx.moveTo(tx+Math.cos(a)*12,ty+Math.sin(a)*12);
      ctx.lineTo(tx+Math.cos(a)*20,ty+Math.sin(a)*20); ctx.stroke();
    }

    // Brembo caliper
    ctx.fillStyle='#d4a800'; rr(tx+13,ty-9,12,16,2); ctx.fill();
    ctx.fillStyle='#c09600'; rr(tx+15,ty-7,8,12,1); ctx.fill();

    // Rim
    ctx.fillStyle='#282828';
    ctx.beginPath(); ctx.arc(tx,ty,16,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='#444'; ctx.lineWidth=2;
    for(let sp=0;sp<5;sp++){
      const a=sp/5*Math.PI*2;
      ctx.beginPath();
      ctx.moveTo(tx+Math.cos(a)*6,ty+Math.sin(a)*6);
      ctx.lineTo(tx+Math.cos(a)*15,ty+Math.sin(a)*15); ctx.stroke();
    }
    ctx.fillStyle='#3a3a3a';
    ctx.beginPath(); ctx.arc(tx,ty,5,0,Math.PI*2); ctx.fill();
  });

  // ── COMPONENT LABELS ───────────────────────────────────────────────────────
  function lbl(text,x,y,ang,col){
    const len=32;
    const ex=x+Math.cos(ang)*len, ey=y+Math.sin(ang)*len;
    ctx.strokeStyle='rgba(255,255,255,0.2)'; ctx.lineWidth=0.8; ctx.setLineDash([3,3]);
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(ex,ey); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font='bold 8px "Inter","Arial",sans-serif';
    const tw=ctx.measureText(text).width;
    const isL=Math.cos(ang)<0;
    const tx2=isL?ex-tw-4:ex+3, ty2=ey+4;
    ctx.fillStyle='rgba(0,0,0,0.65)'; rr(tx2-2,ty2-11,tw+6,13,2); ctx.fill();
    ctx.fillStyle=col; ctx.textAlign='left'; ctx.fillText(text,tx2+1,ty2);
  }
  lbl('FRONT WING',   FWCX-58, FWY-16,  -1.1,          '#5ed3ff');
  lbl('ENDPLATE',     FWCX-86, FWY-18,  -Math.PI*0.6,  '#aaa');
  lbl('HALO',         CPX-14,  BT-30,   -Math.PI*0.55, '#ffd700');
  lbl('AIR INTAKE',   CPX-76,  BT-14,   -Math.PI*0.5,  'rgba(255,255,255,0.75)');
  lbl('SIDEPOD',      BL+105,  BT+28,    Math.PI*0.38,  '#5ed3ff');
  lbl('INLET',        INX,     INY+4,   -Math.PI*0.45, '#aaa');
  lbl('DIFFUSER',     RA-22,   BASE-12,  Math.PI*0.85,  'rgba(255,255,255,0.7)');
  lbl('REAR WING',    RWX+36,  RWY-6,   -Math.PI*0.6,  '#5ed3ff');
  lbl('DRS FLAP',     RWX+44,  RWY+rwH*0.75, Math.PI*0.85, tc);
  lbl('BRAKE DISC',   FA+30,   BASE-24,  0.3,           '#ff9500');

  // ── DRIVER NAMEPLATE ───────────────────────────────────────────────────────
  if(driver){
    const pg=ctx.createLinearGradient(14,H-52,14,H-12);
    pg.addColorStop(0,'rgba(0,0,0,0.88)'); pg.addColorStop(1,'rgba(0,0,0,0.72)');
    rr(14,H-54,220,42,5); ctx.fillStyle=pg; ctx.fill();
    ctx.fillStyle='#e10600'; ctx.fillRect(14,H-54,4,42);
    ctx.fillStyle=tc; ctx.font='bold 12px "Inter","Arial",sans-serif'; ctx.textAlign='left';
    ctx.fillText(`#${driver.num}  ${driver.name.toUpperCase()}`,24,H-36);
    ctx.fillStyle='#777'; ctx.font='9px "Inter","Arial",sans-serif';
    ctx.fillText(driver.team,24,H-20);
  }

  // ── COMPOUND BADGE ─────────────────────────────────────────────────────────
  const comp=s.compound||'C3';
  ctx.beginPath(); ctx.arc(W-36,36,24,0,Math.PI*2);
  ctx.fillStyle='#111'; ctx.fill();
  ctx.strokeStyle=tyreCol; ctx.lineWidth=2.8;
  ctx.beginPath(); ctx.arc(W-36,36,24,0,Math.PI*2); ctx.stroke();
  ctx.fillStyle=tyreCol; ctx.font='bold 12px "Inter","Arial",sans-serif';
  ctx.textAlign='center'; ctx.fillText(comp,W-36,41); ctx.textAlign='left';
}

// ── Update garage spec bars ───────────────────────────────────────────────────
function garageUpdateSpecs() {
  if (typeof computeSetupScores !== 'function') return;
  const sc = computeSetupScores((typeof setup !== 'undefined') ? setup : {});
  const set = (id, val, max = 100) => {
    const el = document.getElementById(id);
    if (el) el.style.width = Math.round(Math.min(100, (val / max) * 100)) + '%';
  };
  set('gsDF',      sc.dfScore);
  set('gsDrag',    sc.dragScore);
  set('gsBalance', sc.balance);
  set('gsMech',    sc.mechGrip);
  set('gsPower',   sc.enginePower);
}

function garageRefresh() {
  garageDrawCar();
  garageUpdateSpecs();
  garageInitDriverSelect();
}

// ── AI Chat ───────────────────────────────────────────────────────────────────
const _chatHistory = [];

function garageSendChat() {
  const input = document.getElementById('garageChatInput');
  const text  = (input?.value || '').trim();
  if (!text) return;
  input.value = '';

  appendChatMsg(text, 'user');
  const response = garageProcessMessage(text);
  setTimeout(() => appendChatMsg(response, 'ai'), 400);
}

function appendChatMsg(text, role) {
  const chat = document.getElementById('garageChat');
  if (!chat) return;
  const isAI  = role === 'ai';
  const div   = document.createElement('div');
  div.className = `gc-msg ${isAI ? 'gc-ai' : 'gc-user'}`;
  div.innerHTML = `
    ${isAI ? '<span class="gc-avatar">🤖</span>' : ''}
    <div class="gc-bubble">${text}</div>
    ${!isAI ? '<span class="gc-avatar">🧑</span>' : ''}
  `;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
  _chatHistory.push({ role, text });
}

// ── Natural language → setup parser ──────────────────────────────────────────
function garageProcessMessage(input) {
  const lo = input.toLowerCase();
  const s  = (typeof setup !== 'undefined') ? setup : {};
  const changes = [];
  let followUp  = '';

  // ── Track-specific presets ───────────────────────────────────────────────
  if (lo.includes('monza') || (lo.includes('low drag') && lo.includes('fast'))) {
    applySetup({ frontWingAngle:2, rearWingAngle:2, beamWing:1, divePlane:1, diffuserAngle:12, frontFlap:20, engineMode:'5', mgukDeploy:100, compound:'C3', brakeBias:57 });
    changes.push('🏁 <strong>Monza spec</strong>: minimum drag wings, flat diffuser, max engine power');
    followUp = 'Want me to also fit C1 Hard tyres for maximum stint length at Monza? Or C3 Mediums for best qualifying pace?';
  } else if (lo.includes('monaco') || lo.includes('street') || lo.includes('maximum downforce')) {
    applySetup({ frontWingAngle:12, rearWingAngle:14, beamWing:7, divePlane:5, diffuserAngle:26, frontFlap:80, engineMode:'3', mgukDeploy:60, compound:'C5' });
    changes.push('🌆 <strong>Monaco spec</strong>: max downforce front & rear, full aero package');
    followUp = 'Monaco also benefits from a soft compound tyre. Should I fit C5 Softs?';
  } else if (lo.includes('silverstone') || lo.includes('balanced') || lo.includes('medium downforce')) {
    applySetup({ frontWingAngle:9, rearWingAngle:10, beamWing:4, diffuserAngle:20, frontFlap:50, engineMode:'4', mgukDeploy:80, compound:'C3' });
    changes.push('🇬🇧 <strong>Silverstone spec</strong>: balanced aero for high-speed corners + straights');
    followUp = 'Good choice! Silverstone rewards mechanical grip too. Want me to stiffen the suspension slightly?';
  } else if (lo.includes('spa') || lo.includes('eau rouge') || lo.includes('low-medium')) {
    applySetup({ frontWingAngle:5, rearWingAngle:6, beamWing:2, engineMode:'5', mgukDeploy:95 });
    changes.push('🇧🇪 <strong>Spa spec</strong>: low-medium drag, max power for Kemmel straight');
    followUp = 'Spa is also tough on tyres through Eau Rouge. Want me to set a C2 Medium for better durability?';
  }

  // ── Aero adjustments ────────────────────────────────────────────────────
  else if (lo.includes('more downforce') || lo.includes('more grip') || lo.includes('add wing')) {
    const fw = Math.min(15, (s.frontWingAngle || 7) + 3);
    const rw = Math.min(15, (s.rearWingAngle  || 8) + 3);
    applySetup({ frontWingAngle: fw, rearWingAngle: rw });
    changes.push(`⬆️ Front wing → <strong>${fw}°</strong>, Rear wing → <strong>${rw}°</strong>`);
    followUp = 'Added downforce! This helps cornering speed but adds drag on straights. Want to know the speed trade-off?';
  } else if (lo.includes('less drag') || lo.includes('reduce drag') || lo.includes('trim wing') || lo.includes('less wing')) {
    const fw = Math.max(1, (s.frontWingAngle || 7) - 3);
    const rw = Math.max(1, (s.rearWingAngle  || 8) - 3);
    applySetup({ frontWingAngle: fw, rearWingAngle: rw });
    changes.push(`⬇️ Front wing → <strong>${fw}°</strong>, Rear wing → <strong>${rw}°</strong>`);
    followUp = 'Less drag means higher top speed — great for power circuits! Corner grip will be reduced though.';
  }

  // ── Engine/power ─────────────────────────────────────────────────────────
  else if (lo.includes('max power') || lo.includes('full power') || lo.includes('mode 5') || lo.includes('engine power')) {
    applySetup({ engineMode:'5', mgukDeploy:100 });
    changes.push('⚡ Engine → <strong>Mode 5</strong>, MGU-K → <strong>100%</strong>');
    followUp = 'Full power mode! Engine lifespan will be shorter — real F1 teams call this "PU party mode". Run laps simulation to see the lap time!';
  } else if (lo.includes('save engine') || lo.includes('engine mode 1') || lo.includes('conserve')) {
    applySetup({ engineMode:'1', mgukDeploy:50 });
    changes.push('🔋 Engine → <strong>Mode 1</strong> (save), MGU-K → <strong>50%</strong>');
    followUp = 'Engine is being saved. Use this at the end of a race when the gap is comfortable.';
  }

  // ── Tyre compound ────────────────────────────────────────────────────────
  else if (lo.includes('soft') || lo.includes('c5') || lo.includes('qualifying')) {
    applySetup({ compound: 'C5' });
    changes.push('🔴 Fitted <strong>C5 Soft</strong> tyres — fastest but only 13-16 laps before cliff');
    followUp = 'Softs are great for qualifying! For a race, you\'ll need to plan your pit stop carefully. Want to run a race stint simulation?';
  } else if (lo.includes('medium') || lo.includes('c3')) {
    applySetup({ compound: 'C3' });
    changes.push('🟡 Fitted <strong>C3 Medium</strong> tyres — the balanced choice, ~25 laps');
    followUp = 'Mediums are the most common choice for the first stint. Solid balance of pace and durability!';
  } else if (lo.includes('hard') || lo.includes('c1') || lo.includes('long stint') || lo.includes('save tyre')) {
    applySetup({ compound: 'C1' });
    changes.push('⚪ Fitted <strong>C1 Hard</strong> tyres — 38-42 laps, great for long stints');
    followUp = 'Hards are tough to get into temperature but last forever. Perfect for a one-stop strategy!';
  } else if (lo.includes('wet') || lo.includes('rain') || lo.includes('intermediate') || lo.includes('inter')) {
    applySetup({ compound: 'Inter' });
    changes.push('🟢 Fitted <strong>Intermediate</strong> tyres — for damp/drying conditions');
    followUp = 'Inters are the most critical decision in F1 — call it too early and you suffer, too late and you lose positions!';
  }

  // ── Suspension ───────────────────────────────────────────────────────────
  else if (lo.includes('stiff') || lo.includes('stiffen') || lo.includes('hard suspension')) {
    applySetup({ frontSpring:220, rearSpring:280, frontARB:8, rearARB:9 });
    changes.push('🔩 Suspension stiffened: Springs 220/280 N/mm, ARB 8/9');
    followUp = 'Stiff suspension improves aero balance and reduces body roll, but feels bumpy on kerbs. Use with care on street circuits!';
  } else if (lo.includes('soft suspension') || lo.includes('comfortable') || lo.includes('smooth')) {
    applySetup({ frontSpring:140, rearSpring:170, frontARB:3, rearARB:4 });
    changes.push('🛋️ Suspension softened: Springs 140/170 N/mm, ARB 3/4');
    followUp = 'Soft suspension helps over kerbs and bumpy tracks. Red Bull are famous for running very stiff though — it\'s a team philosophy!';
  }

  // ── Brakes ───────────────────────────────────────────────────────────────
  else if (lo.includes('brake') || lo.includes('stopping') || lo.includes('bias')) {
    applySetup({ brakeBias:57, absLevel:1 });
    changes.push('🛑 Brakes optimised: Bias → <strong>57%</strong> front, ABS → <strong>1</strong>');
    followUp = 'Brake bias controls whether the front or rear brakes harder. Too much front = locking up into corners. Too little = understeer on entry!';
  }

  // ── Fuel ─────────────────────────────────────────────────────────────────
  else if (lo.includes('light fuel') || lo.includes('qualifying fuel') || lo.includes('28') || lo.includes('minimum fuel')) {
    applySetup({ fuelLoad: 28 });
    changes.push('⛽ Fuel → <strong>28 kg</strong> (qualifying load — 4-5 laps)');
    followUp = 'Light fuel means a faster car! Every 10kg of fuel costs about 0.35s per lap. It adds up over a race distance.';
  } else if (lo.includes('full fuel') || lo.includes('race fuel') || lo.includes('70')) {
    applySetup({ fuelLoad: 70 });
    changes.push('⛽ Fuel → <strong>70 kg</strong> (full race load)');
    followUp = 'Full tank! The car will be heavier at first but lighter at the end. Modern F1 races use around 100kg — efficiency has improved a lot!';
  }

  // ── Driver selection ─────────────────────────────────────────────────────
  else if (lo.includes('verstappen') || lo.includes('ver') || lo.includes('red bull')) {
    selectDriverByShort('VER');
    changes.push('👨‍🦱 Selected <strong>Max Verstappen</strong> — Red Bull Racing');
    followUp = 'Verstappen is the reigning champion. Red Bull cars are famous for extreme low rake and mechanical grip. Want me to apply a Red Bull-style setup?';
  } else if (lo.includes('hamilton') || lo.includes('lewis') || lo.includes('mercedes')) {
    selectDriverByShort('HAM');
    changes.push('🏆 Selected <strong>Lewis Hamilton</strong> — Mercedes');
    followUp = 'The 7-time world champion! Mercedes cars typically run high rake and focus on tyre management. Apply a Mercedes-style setup?';
  } else if (lo.includes('leclerc') || lo.includes('charles') || lo.includes('ferrari')) {
    selectDriverByShort('LEC');
    changes.push('🔴 Selected <strong>Charles Leclerc</strong> — Ferrari');
    followUp = 'Ferrari! Famous for aggressive aerodynamics. Charles is incredibly quick in qualifying. Want a Ferrari Q3 setup?';
  } else if (lo.includes('norris') || lo.includes('lando') || lo.includes('mclaren')) {
    selectDriverByShort('NOR');
    changes.push('🟠 Selected <strong>Lando Norris</strong> — McLaren');
    followUp = 'McLaren have been flying lately! Their car is brilliant on tyre management. Apply a McLaren-style balanced setup?';
  }

  // ── Help / info ──────────────────────────────────────────────────────────
  else if (lo.includes('help') || lo.includes('what can') || lo.includes('how')) {
    return `Here's what I can do:<br>
    🏎️ <strong>Track presets</strong>: "Setup for Monza", "Monaco spec"<br>
    🔧 <strong>Aero</strong>: "More downforce", "Less drag", "Add front wing"<br>
    ⚡ <strong>Engine</strong>: "Max power", "Save engine"<br>
    🏁 <strong>Tyres</strong>: "Soft tyres", "Hard tyres", "Fit inters"<br>
    🔩 <strong>Suspension</strong>: "Stiff suspension", "Soft suspension"<br>
    👨‍🦱 <strong>Driver</strong>: "Drive as Verstappen", "Choose Hamilton"<br>
    Try asking anything — I'll do my best to tune your car!`;
  } else {
    return `🤔 I didn't quite catch that! Try things like:<br>
    <em>"Set up for Monza"</em> · <em>"More downforce"</em> · <em>"Fit soft tyres"</em> · <em>"Choose Verstappen"</em> · <em>"Max engine power"</em><br><br>
    Or type <strong>"help"</strong> to see everything I can do!`;
  }

  // Apply changes and refresh visuals
  if (typeof scheduleLiveUpdate === 'function') scheduleLiveUpdate();
  garageRefresh();

  let reply = `✅ Done!<br>${changes.join('<br>')}`;
  if (followUp) reply += `<br><br>💡 <em>${followUp}</em>`;
  return reply;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function applySetup(overrides) {
  // setup is a const object in app.js — mutate its properties directly
  if (typeof setup === 'undefined') return;
  Object.entries(overrides).forEach(([key, val]) => {
    // Compound uses a button group, not a slider
    if (key === 'compound') {
      const btn = document.querySelector(`[data-compound="${val}"]`);
      if (btn && typeof selectCompound === 'function') selectCompound(btn);
      else setup[key] = val; // fallback: set directly
      return;
    }
    setup[key] = val;
    // Try slider/select by id matching the key (e.g. id="frontWingAngle")
    // or by data-key attribute (e.g. data-key="frontWingAngle")
    const el = document.getElementById(key) || document.querySelector(`[data-key="${key}"]`);
    if (el) {
      if (el.tagName === 'SELECT') {
        el.value = val;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        // Clamp to slider range to prevent NaN in physics calculations
        const min = parseFloat(el.min);
        const max = parseFloat(el.max);
        const clamped = Math.max(isNaN(min) ? -Infinity : min, Math.min(isNaN(max) ? Infinity : max, val));
        el.value = clamped;
        setup[key] = parseFloat(el.value); // keep setup in sync with clamped value
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });
  if (typeof broadcastStateChange === 'function') broadcastStateChange();
}

function selectDriverByShort(short) {
  if (typeof DRIVER_GRID === 'undefined') return;
  const idx = DRIVER_GRID.findIndex(d => d.short === short);
  if (idx >= 0) garageSelectDriver(idx);
}

function shadeColor(hex, percent) {
  let r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  r = Math.max(0, Math.min(255, r + percent));
  g = Math.max(0, Math.min(255, g + percent));
  b = Math.max(0, Math.min(255, b + percent));
  return `rgb(${r},${g},${b})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ── Init on page load and tab switch ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Kick off a redraw whenever setup changes
  const orig = window.scheduleLiveUpdate;
  window.scheduleLiveUpdate = function() {
    if (orig) orig();
    // Redraw garage if it's visible
    if (document.getElementById('view-garage')?.style.display !== 'none') {
      requestAnimationFrame(garageRefresh);
    }
  };
});

// Called by app.js tab switcher when garage tab is clicked
function initGarageMode() {
  garageInitDriverSelect();
  garageRefresh();
}
