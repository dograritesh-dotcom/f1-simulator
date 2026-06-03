'use strict';

// ── Race Strategy Simulator ────────────────────────────────────────────────────

const RACE_LAPS = {
  monza: 53, monaco: 78, silverstone: 52, spa: 44,
  suzuka: 53, singapore: 61, hungaroring: 70, bahrain: 57
};

const TRACK_NAMES = {
  monza: 'Monza', monaco: 'Monaco', silverstone: 'Silverstone',
  spa: 'Spa-Francorchamps', suzuka: 'Suzuka', singapore: 'Singapore',
  hungaroring: 'Hungaroring', bahrain: 'Bahrain'
};

const PIT_LOSS    = 22.5;   // seconds (in lap + stationary + out lap delta)
const FUEL_PER_LAP = 1.8;   // kg per lap

const C_COLOR = {
  C1: '#d8d8d8', C2: '#e8e8e8', C3: '#ffd700',
  C4: '#ff9500', C5: '#ff2828', Inter: '#22cc55'
};
const C_TEXT = {   // label text color on compound background
  C1: '#111', C2: '#111', C3: '#111',
  C4: '#fff', C5: '#fff', Inter: '#fff'
};
const C_NAME = {
  C1: 'C1 Hard', C2: 'C2 Hard', C3: 'C3 Medium',
  C4: 'C4 Medium', C5: 'C5 Soft', Inter: 'Inter'
};

// ── UI state ──────────────────────────────────────────────────────────────────
let _stratStints  = [{ compound: 'C4', laps: 24 }, { compound: 'C3', laps: 29 }];
let _stratChart   = null;
let _stratInited  = false;

// ─────────────────────────────────────────────────────────────────────────────
// SIMULATION ENGINE
// ─────────────────────────────────────────────────────────────────────────────
function simStrategy(stints, trackKey) {
  const totalLaps   = stints.reduce((s, t) => s + t.laps, 0);
  const startFuel   = Math.min(110, totalLaps * FUEL_PER_LAP + 3); // 3 kg reserve
  const laps        = [];
  let cumTime       = 0;
  let raceLap       = 1;
  let fuelBurned    = 0;

  stints.forEach((stint, si) => {
    const stintFuel0 = Math.max(2, startFuel - fuelBurned);

    for (let sl = 1; sl <= stint.laps; sl++) {
      const fuel  = Math.max(2, stintFuel0 - (sl - 1) * FUEL_PER_LAP);
      const grip  = tyreGripAtLap(sl, stint.compound, setup);
      const [s1, s2, s3] = computeSectorTimes(setup, trackKey, fuel, grip);
      const lapT  = s1 + s2 + s3;

      cumTime += lapT;
      const pit = (sl === stint.laps && si < stints.length - 1);
      if (pit) cumTime += PIT_LOSS;

      const tm     = TYRE_MODEL[stint.compound] || {};
      const cliff  = sl >= (tm.cliffLap || 99);
      const warm   = sl <= (tm.warmLaps || 2);

      laps.push({
        raceLap, sl, si,
        compound: stint.compound,
        lapT: parseFloat(lapT.toFixed(3)),
        s1: parseFloat(s1.toFixed(3)),
        s2: parseFloat(s2.toFixed(3)),
        s3: parseFloat(s3.toFixed(3)),
        fuel: Math.round(fuel * 10) / 10,
        grip: Math.round(grip * 100),
        pit, cliff, warm, cumTime
      });
      raceLap++;
    }
    fuelBurned += stint.laps * FUEL_PER_LAP;
  });

  return laps;
}

// ── Pre-built strategies per circuit type ─────────────────────────────────────
function autoStrategies(trackKey) {
  const N  = RACE_LAPS[trackKey] || 53;
  const tc = TRACK_CHARS[trackKey] || {};
  const f  = x => Math.floor(N * x);

  // Ensure last stint absorbs any rounding difference so stints sum exactly to N
  function exact(template) {
    const stints  = template.map(s => ({ ...s }));
    const used    = stints.slice(0, -1).reduce((s, t) => s + t.laps, 0);
    stints[stints.length - 1].laps = Math.max(3, N - used);
    return stints;
  }

  if (tc.idealDf < 40) {
    // Power circuits: Monza, Spa
    return {
      '1-Stop':    exact([{ compound: 'C3', laps: f(0.45) }, { compound: 'C2', laps: 0 }]),
      '2-Stop':    exact([{ compound: 'C4', laps: f(0.30) }, { compound: 'C3', laps: f(0.32) }, { compound: 'C2', laps: 0 }]),
      'Aggressive':exact([{ compound: 'C5', laps: f(0.22) }, { compound: 'C4', laps: f(0.28) }, { compound: 'C3', laps: 0 }])
    };
  } else if (tc.idealDf > 75) {
    // Street circuits: Monaco, Singapore, Hungary
    return {
      '1-Stop':    exact([{ compound: 'C4', laps: f(0.42) }, { compound: 'C3', laps: 0 }]),
      '2-Stop':    exact([{ compound: 'C5', laps: f(0.28) }, { compound: 'C4', laps: f(0.35) }, { compound: 'C3', laps: 0 }]),
      'Aggressive':exact([{ compound: 'C5', laps: f(0.22) }, { compound: 'C5', laps: f(0.23) }, { compound: 'C4', laps: 0 }])
    };
  } else {
    // Balanced: Silverstone, Suzuka, Bahrain
    return {
      '1-Stop':    exact([{ compound: 'C4', laps: f(0.45) }, { compound: 'C3', laps: 0 }]),
      '2-Stop':    exact([{ compound: 'C5', laps: f(0.28) }, { compound: 'C4', laps: f(0.32) }, { compound: 'C3', laps: 0 }]),
      'Aggressive':exact([{ compound: 'C5', laps: f(0.22) }, { compound: 'C5', laps: f(0.22) }, { compound: 'C4', laps: 0 }])
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TIMELINE CANVAS
// ─────────────────────────────────────────────────────────────────────────────
function drawStratTimeline(allResults) {
  const canvas = document.getElementById('stratTimeline');
  if (!canvas) return;

  const rows = allResults.length;
  const W    = canvas.width;
  const H    = canvas.height;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const PAD_L   = 92;
  const PAD_R   = 70;  // space for total time label
  const PAD_T   = 10;
  const PAD_BOT = 22;
  const AVAIL_H = H - PAD_T - PAD_BOT;
  const ROW_H   = Math.floor(AVAIL_H / rows);
  const BAR_H   = Math.max(20, Math.min(38, ROW_H - 18));

  const maxLap  = Math.max(...allResults.map(r => r.laps.length > 0 ? r.laps[r.laps.length - 1].raceLap : 1));
  const lapToX  = lap => PAD_L + ((lap - 1) / Math.max(1, maxLap - 1)) * (W - PAD_L - PAD_R);

  allResults.forEach((res, ri) => {
    const rowY = PAD_T + ri * ROW_H;
    const barY = rowY + Math.floor((ROW_H - BAR_H) / 2) + 2;

    // Row label
    ctx.fillStyle = '#9a9aaa';
    ctx.font      = 'bold 10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(res.label, PAD_L - 8, barY + BAR_H / 2 + 4);

    if (!res.laps || res.laps.length === 0) return;

    // Group laps into stints for drawing
    const drawStints = [];
    let cur = null;
    res.laps.forEach(lap => {
      if (!cur || lap.si !== cur.si) {
        if (cur) drawStints.push(cur);
        cur = { si: lap.si, compound: lap.compound, start: lap.raceLap, end: lap.raceLap, cliffAt: null };
      }
      cur.end = lap.raceLap;
      if (lap.cliff && !cur.cliffAt) cur.cliffAt = lap.raceLap;
    });
    if (cur) drawStints.push(cur);

    drawStints.forEach(ds => {
      const x1 = lapToX(ds.start);
      const x2 = lapToX(ds.end + 0.5);
      const w  = Math.max(4, x2 - x1);

      // Base fill
      ctx.fillStyle = C_COLOR[ds.compound] + 'ee';
      _roundRect(ctx, x1, barY, w, BAR_H, 5);
      ctx.fill();

      // Warm-up shimmer (first 2-3 laps)
      const warmEnd = lapToX(Math.min(ds.end + 0.5, ds.start + 2.5));
      const warmW   = Math.min(w, warmEnd - x1);
      if (warmW > 0) {
        const grad = ctx.createLinearGradient(x1, 0, x1 + warmW, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0.35)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        _roundRect(ctx, x1, barY, warmW, BAR_H, 5);
        ctx.fill();
      }

      // Cliff zone — diagonal hatch overlay
      if (ds.cliffAt) {
        const cx    = lapToX(ds.cliffAt);
        const cliffW = x2 - cx;
        if (cliffW > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(cx, barY, cliffW, BAR_H);
          ctx.clip();
          ctx.fillStyle = 'rgba(255,50,50,0.30)';
          ctx.fillRect(cx, barY, cliffW, BAR_H);
          ctx.strokeStyle = 'rgba(255,80,80,0.45)';
          ctx.lineWidth = 1;
          for (let hx = cx - BAR_H; hx < cx + cliffW + BAR_H; hx += 9) {
            ctx.beginPath();
            ctx.moveTo(hx, barY + BAR_H);
            ctx.lineTo(hx + BAR_H, barY);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Compound label
      if (w > 28) {
        ctx.fillStyle = C_TEXT[ds.compound];
        ctx.font      = `bold ${BAR_H > 28 ? 11 : 9}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(ds.compound, x1 + w / 2, barY + BAR_H / 2 + 4);
      }

      // Stint border
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth   = 1;
      _roundRect(ctx, x1, barY, w, BAR_H, 5);
      ctx.stroke();
    });

    // Pit markers
    res.laps.filter(l => l.pit).forEach(l => {
      const px = lapToX(l.raceLap) + 1;
      ctx.save();
      ctx.strokeStyle = '#ffffffbb';
      ctx.lineWidth   = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px, barY - 4);
      ctx.lineTo(px, barY + BAR_H + 4);
      ctx.stroke();
      ctx.setLineDash([]);
      // PIT label
      ctx.fillStyle  = '#fff';
      ctx.font       = '8px monospace';
      ctx.textAlign  = 'center';
      ctx.fillText(`PIT L${l.raceLap}`, px, barY - 6);
      ctx.restore();
    });

    // Total race time on right edge
    const totalTime = res.laps[res.laps.length - 1]?.cumTime;
    if (totalTime) {
      ctx.fillStyle  = '#e8e8f0';
      ctx.font       = 'bold 10px monospace';
      ctx.textAlign  = 'left';
      ctx.fillText(fmtLap(totalTime), W - PAD_R + 6, barY + BAR_H / 2 + 4);
    }
  });

  // Lap axis at bottom
  const axisY = H - 6;
  ctx.fillStyle  = '#5a5a70';
  ctx.font       = '9px monospace';
  ctx.textAlign  = 'center';
  const axisTicks = 6;
  for (let i = 0; i <= axisTicks; i++) {
    const lap = Math.round(1 + (maxLap - 1) * (i / axisTicks));
    const x   = lapToX(lap);
    ctx.fillText('L' + lap, x, axisY);
  }
}

function _roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y,     x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x,     y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x,     y,     x + r, y);
  ctx.closePath();
}

// ─────────────────────────────────────────────────────────────────────────────
// LAP TIME CHART (Chart.js)
// ─────────────────────────────────────────────────────────────────────────────
const STRAT_COLORS = ['#ffd700', '#0090ff', '#00d66b', '#ff8c00', '#a855f7'];

function renderStratChart(allResults) {
  const el = document.getElementById('stratLapChart');
  if (!el) return;

  if (_stratChart) { _stratChart.destroy(); _stratChart = null; }

  const datasets = [];

  allResults.forEach((res, i) => {
    const col = STRAT_COLORS[i % STRAT_COLORS.length];

    // Main lap time line
    datasets.push({
      label: res.label,
      data: res.laps.map(l => ({ x: l.raceLap, y: l.lapT })),
      borderColor:     col,
      backgroundColor: col + '18',
      borderWidth:     i === 0 ? 2 : 1.5,
      pointRadius:     0,
      tension:         0.25,
      fill:            false,
      order:           i
    });

    // Pit stop markers (triangles)
    const pitPoints = res.laps.filter(l => l.pit).map(l => ({ x: l.raceLap, y: l.lapT + PIT_LOSS }));
    if (pitPoints.length) {
      datasets.push({
        label: '__pit_' + i,
        data: pitPoints,
        borderColor:     col,
        backgroundColor: col + 'cc',
        borderWidth:     0,
        pointRadius:     7,
        pointStyle:      'triangle',
        showLine:        false,
        order:           i
      });
    }
  });

  _stratChart = new Chart(el, {
    type: 'scatter',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: {
        legend: {
          display: allResults.length > 1,
          labels: {
            color:     '#9a9aaa',
            font:      { size: 11 },
            usePointStyle: true,
            filter:    item => !item.text.startsWith('__pit_')
          }
        },
        tooltip: {
          callbacks: {
            label: ctx => {
              if (ctx.dataset.label.startsWith('__pit_')) return `Pit stop — +${PIT_LOSS}s`;
              return `${ctx.dataset.label}  L${ctx.raw.x}: ${fmtLap(ctx.raw.y)}`;
            }
          },
          backgroundColor: '#1a1a28',
          titleColor:      '#e8e8f0',
          bodyColor:       '#9a9aaa',
          borderColor:     '#3a3a50',
          borderWidth:     1
        }
      },
      scales: {
        x: {
          type:  'linear',
          title: { display: true, text: 'Lap', color: '#7a7a90', font: { size: 11 } },
          grid:  { color: 'rgba(58,58,72,0.5)' },
          ticks: { color: '#7a7a90', font: { size: 10 } }
        },
        y: {
          title: { display: true, text: 'Lap Time', color: '#7a7a90', font: { size: 11 } },
          grid:  { color: 'rgba(58,58,72,0.5)' },
          ticks: {
            color:    '#7a7a90',
            font:     { size: 10 },
            callback: v => fmtLap(v)
          }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// STINT EDITOR
// ─────────────────────────────────────────────────────────────────────────────
function renderStintEditor() {
  const el = document.getElementById('stratStintList');
  if (!el) return;

  const trackKey  = document.getElementById('trackSelect').value;
  const totalRace = RACE_LAPS[trackKey] || 53;
  const usedLaps  = _stratStints.reduce((s, t) => s + t.laps, 0);

  el.innerHTML = _stratStints.map((stint, i) => `
    <div class="ss-row">
      <span class="ss-num">S${i + 1}</span>
      <select class="ss-comp"
        style="border-left:4px solid ${C_COLOR[stint.compound]}"
        onchange="updateStintCompound(${i}, this.value)">
        ${Object.entries(C_NAME).map(([k, v]) =>
          `<option value="${k}" ${k === stint.compound ? 'selected' : ''}>${v}</option>`
        ).join('')}
      </select>
      <input class="ss-laps" type="number" value="${stint.laps}" min="3" max="80"
        onchange="updateStintLaps(${i}, +this.value)" />
      <span class="ss-laps-lbl">laps</span>
      ${_stratStints.length > 1
        ? `<button class="ss-remove" onclick="removeStint(${i})" title="Remove stint">✕</button>`
        : '<span class="ss-remove-ph"></span>'}
    </div>
  `).join('');

  // Total laps counter
  const totEl = document.getElementById('stratTotalLaps');
  if (totEl) {
    const diff = usedLaps - totalRace;
    totEl.textContent = `${usedLaps} / ${totalRace} laps`;
    totEl.style.color = Math.abs(diff) <= 1 ? 'var(--green)'
                      : diff > 0            ? 'var(--red)'
                      : 'var(--text-muted)';
  }

  // Add stint button disabled state
  const addBtn = document.getElementById('stratAddStintBtn');
  if (addBtn) addBtn.disabled = _stratStints.length >= 4;
}

function updateStintCompound(idx, compound) {
  if (_stratStints[idx]) _stratStints[idx].compound = compound;
  renderStintEditor();
}

function updateStintLaps(idx, laps) {
  if (_stratStints[idx]) _stratStints[idx].laps = Math.max(3, Math.min(80, laps || 3));
  renderStintEditor();
}

function addStint() {
  if (_stratStints.length >= 4) return;
  _stratStints.push({ compound: 'C3', laps: 12 });
  renderStintEditor();
}

function removeStint(idx) {
  if (_stratStints.length <= 1) return;
  _stratStints.splice(idx, 1);
  renderStintEditor();
}

function loadStratPreset(name) {
  const trackKey = document.getElementById('trackSelect').value;
  const presets  = autoStrategies(trackKey);
  if (presets[name]) {
    _stratStints = presets[name].map(s => ({ ...s }));
    renderStintEditor();
    runCurrentStrategy();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// RUN & COMPARE
// ─────────────────────────────────────────────────────────────────────────────
function runCurrentStrategy() {
  const trackKey = document.getElementById('trackSelect').value;
  const laps     = simStrategy(_stratStints, trackKey);
  const result   = { label: 'My Strategy', stints: _stratStints, laps };

  // Timeline
  const tCanvas = document.getElementById('stratTimeline');
  if (tCanvas) {
    tCanvas.height = 118;
    drawStratTimeline([result]);
  }

  renderStratChart([result]);
  renderStratCards([result]);
}

function runStrategyComparison() {
  const trackKey = document.getElementById('trackSelect').value;
  const presets  = autoStrategies(trackKey);

  const allResults = [
    { label: 'My Strategy', stints: _stratStints,              laps: simStrategy(_stratStints, trackKey) },
    ...Object.entries(presets).map(([name, stints]) => ({
      label: name, stints, laps: simStrategy(stints, trackKey)
    }))
  ];

  // Resize timeline canvas for all rows
  const tCanvas = document.getElementById('stratTimeline');
  if (tCanvas) {
    tCanvas.height = 24 + allResults.length * 54;
    drawStratTimeline(allResults);
  }

  renderStratChart(allResults);
  renderStratCards(allResults);
}

// ─────────────────────────────────────────────────────────────────────────────
// STRATEGY COMPARISON CARDS
// ─────────────────────────────────────────────────────────────────────────────
function renderStratCards(results) {
  const el = document.getElementById('stratCards');
  if (!el) return;
  if (!results || results.length === 0) { el.innerHTML = ''; return; }

  const times   = results.map(r => r.laps.length ? r.laps[r.laps.length - 1].cumTime : Infinity);
  const bestT   = Math.min(...times);
  const totalN  = results[0]?.laps.length || 0;

  el.innerHTML = results.map((res, i) => {
    const total   = times[i];
    const delta   = total - bestT;
    const isBest  = delta < 0.001;
    const pitLaps = res.laps.filter(l => l.pit).map(l => `L${l.raceLap}`).join(' · ');
    const stops   = res.stints.length - 1;
    const startFuel = Math.min(110, res.stints.reduce((s, t) => s + t.laps, 0) * FUEL_PER_LAP + 3);

    const compSeq = res.stints.map(s =>
      `<span class="sc-dot" style="background:${C_COLOR[s.compound]};color:${C_TEXT[s.compound]}">${s.compound}</span>`
    ).join('<span class="sc-arrow">→</span>');

    return `<div class="strat-card ${isBest ? 'strat-card-best' : ''}">
      ${isBest ? '<div class="sc-badge">⚡ FASTEST</div>' : ''}
      <div class="sc-label">${res.label}</div>
      <div class="sc-compounds">${compSeq}</div>
      <div class="sc-time">${fmtLap(total)}</div>
      <div class="sc-delta" style="color:${isBest ? 'var(--green)' : '#7a7a90'}">
        ${isBest ? '🏆 Optimal' : '+' + delta.toFixed(1) + 's'}
      </div>
      <div class="sc-meta">${stops}-stop · Pit: ${pitLaps || '—'}</div>
      <div class="sc-fuel">⛽ ${startFuel.toFixed(1)} kg start fuel</div>
    </div>`;
  }).join('');
}

// ─────────────────────────────────────────────────────────────────────────────
// UNDERCUT CALCULATOR
// ─────────────────────────────────────────────────────────────────────────────
function calcUndercut() {
  const gap         = parseFloat(document.getElementById('undercutGap').value)       || 3.0;
  const pitLapN     = parseInt(document.getElementById('undercutPitLap').value)      || 20;
  const rivalPitIn  = parseInt(document.getElementById('undercutRivalPitLap').value) || 28;
  const ourComp     = document.getElementById('undercutOurComp').value;
  const rivalComp   = document.getElementById('undercutRivalComp').value;
  const trackKey    = document.getElementById('trackSelect').value;

  // Lap times: fresh tyre vs rival's worn tyre at the lap they'll be on after our stop
  const ourGrip   = tyreGripAtLap(1,            ourComp,   setup);
  const rivalGrip = tyreGripAtLap(pitLapN + 1,  rivalComp, setup);

  const [o1, o2, o3] = computeSectorTimes(setup, trackKey, 30, ourGrip);
  const [r1, r2, r3] = computeSectorTimes(setup, trackKey, 35, rivalGrip);
  const tyreDelta = (r1+r2+r3) - (o1+o2+o3);  // +ve = we're faster/lap

  // Laps between our pit and rival's pit (window to build the gap)
  const windowLaps = Math.max(0, rivalPitIn - pitLapN);

  // Time we gain in clean air before rival pits
  const timeGained = tyreDelta * windowLaps;

  // Initial deficit after our stop: we're (PIT_LOSS - gap) behind
  // (gap = how far ahead we are — negative means we're already behind)
  const deficitAfterStop = PIT_LOSS - gap;

  // Gap when rival pits: deficit_after_stop - time_gained
  // When rival pits they lose PIT_LOSS themselves → we gain that back
  const finalGap = deficitAfterStop - timeGained - PIT_LOSS;
  // +ve finalGap = we emerge ahead; -ve = rival still ahead

  const works = finalGap < -0.5;   // we're ahead after both stops
  const risky = !works && finalGap > -5;

  const el = document.getElementById('undercutResult');
  if (!el) return;

  const fgStr = (-finalGap >= 0 ? '+' : '') + (-finalGap).toFixed(1) + 's';

  el.innerHTML = `
    <div class="uc-result ${works ? 'uc-success' : risky ? 'uc-risky' : 'uc-fail'}">
      <div class="uc-verdict">
        ${works ? '✅ UNDERCUT WORKS' : risky ? '⚠️ MARGINAL' : '❌ UNDERCUT FAILS'}
      </div>
      <div class="uc-rows">
        <div class="uc-row"><span>Advantage on fresh rubber:</span><strong>${tyreDelta >= 0 ? '+' : ''}${tyreDelta.toFixed(2)}s/lap</strong></div>
        <div class="uc-row"><span>Window laps (our pit → theirs):</span><strong>${windowLaps} laps</strong></div>
        <div class="uc-row"><span>Time gained in window:</span><strong>+${timeGained.toFixed(1)}s</strong></div>
        <div class="uc-row"><span>Gap after both cars pit:</span><strong>${fgStr}</strong></div>
      </div>
      <div class="uc-tip">${
        works
          ? `🟢 Box on L${pitLapN} — you emerge ${(-finalGap).toFixed(1)}s ahead after rival's stop.`
          : tyreDelta <= 0
            ? '🔴 No tyre advantage over rival. Stay out or switch compound.'
            : risky
              ? `🟡 Very close — extend rival's window or push harder in first ${windowLaps} laps.`
              : `🔴 Not enough laps between stops. Need ${Math.ceil(deficitAfterStop / Math.max(0.01, tyreDelta))} laps of window to make it work.`
      }</div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// INIT / REFRESH
// ─────────────────────────────────────────────────────────────────────────────
function initStrategyView() {
  const trackKey  = document.getElementById('trackSelect').value;
  const totalLaps = RACE_LAPS[trackKey] || 53;

  // Update track badge
  const infoEl = document.getElementById('stratTrackInfo');
  if (infoEl) infoEl.textContent = `${TRACK_NAMES[trackKey] || trackKey} — ${totalLaps} Laps`;

  // Adapt stints to current track if lap counts are way off
  const usedLaps = _stratStints.reduce((s, t) => s + t.laps, 0);
  if (Math.abs(usedLaps - totalLaps) > 8) {
    const presets  = autoStrategies(trackKey);
    _stratStints   = presets['1-Stop'].map(s => ({ ...s }));
  }

  renderStintEditor();
  runCurrentStrategy();
}
