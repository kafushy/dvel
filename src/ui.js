// @dvel file=src/ui.js rev=0.7.0 contract=ui-v0.7 requires=config@0.7.0,combat@0.7.0,scenes/registry@0.6.0,models/registry@0.6.0
// Zero-HUD interface: simplified half-opacity pads, diegetic HP/Stamina perimeter meters, invisible top tap zone -> Options drawer

import { INNER_S, splitAffordableTail, tagMotifs } from './config.js';
import { isPostureLocked } from './combat.js';
import { listArenas } from './scenes/registry.js';
import { listModels } from './models/registry.js';

export const MODULE_META = Object.freeze({
  file: 'src/ui.js',
  rev: '0.7.0',
  contract: 'ui-v0.7'
});

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAD_R = 95;
const PAD_RX = 14;
// Perimeter of rounded rect (-95,-95,190,190,rx=14): 4*(190 - 2*14) + 2*PI*14
const METER_PERIM = 4 * (PAD_R * 2 - PAD_RX * 2) + 2 * Math.PI * PAD_RX;

function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function segSvgPoints(seg) {
  const R = PAD_R;
  const r = R * INNER_S;
  if (seg === '2') return `${-R},${-R} ${R},${-R} ${r},${-r} ${-r},${-r}`;
  if (seg === '4') return `${-R},${R} ${-r},${r} ${r},${r} ${R},${R}`;
  if (seg === '3') return `${-R},${-R} ${-r},${-r} ${-r},${r} ${-R},${R}`;
  if (seg === '5') return `${R},${-R} ${R},${R} ${r},${r} ${r},${-r}`;
  return `${-r},${-r} ${r},${-r} ${r},${r} ${-r},${r}`;
}

// Simplified half-opacity pad: hit polygons + inner quadrant/center dividers only + outer perimeter meter
function buildPadSVG(svgNode, isLeft) {
  const R = PAD_R;
  const r = R * INNER_S;
  const polys = {};

  // 1. Minimal segment fill polygons (no labels, no order badges, no outer rings)
  ['1', '2', '3', '4', '5'].forEach(id => {
    const p = svgEl('polygon', {
      points: segSvgPoints(id),
      class: 'seg-poly',
      stroke: 'none'
    });
    svgNode.appendChild(p);
    polys[id] = p;
  });

  // 2. Clean inner divider lines (4 diagonal corner connectors + center square)
  const divAttrs = {
    stroke: 'rgba(255,255,255,0.22)',
    'stroke-width': '1.25',
    fill: 'none',
    'pointer-events': 'none'
  };
  [
    [-R + 4, -R + 4, -r, -r],
    [R - 4, -R + 4, r, -r],
    [-R + 4, R - 4, -r, r],
    [R - 4, R - 4, r, r]
  ].forEach(([x1, y1, x2, y2]) => {
    svgNode.appendChild(svgEl('line', { x1, y1, x2, y2, ...divAttrs }));
  });
  svgNode.appendChild(svgEl('rect', {
    x: -r,
    y: -r,
    width: r * 2,
    height: r * 2,
    ...divAttrs
  }));

  // 3. Subtle swipe trail on right pad
  let trail = null;
  if (!isLeft) {
    trail = svgEl('polyline', {
      fill: 'none',
      stroke: '#4cc9f0',
      'stroke-width': '4',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-opacity': '0.68',
      points: ''
    });
    svgNode.appendChild(trail);
  }

  // 4. Diegetic perimeter meter (left = Player HP, right = Player Stamina)
  const meterTrack = svgEl('rect', {
    x: -R,
    y: -R,
    width: R * 2,
    height: R * 2,
    rx: PAD_RX,
    ry: PAD_RX,
    fill: 'none',
    stroke: 'rgba(255,255,255,0.12)',
    'stroke-width': '3.5',
    'pointer-events': 'none'
  });
  svgNode.appendChild(meterTrack);

  const meterFill = svgEl('rect', {
    x: -R,
    y: -R,
    width: R * 2,
    height: R * 2,
    rx: PAD_RX,
    ry: PAD_RX,
    fill: 'none',
    stroke: isLeft ? '#e63946' : '#4cc9f0',
    'stroke-width': '4.2',
    'stroke-linecap': 'round',
    'stroke-dasharray': String(METER_PERIM),
    'stroke-dashoffset': '0',
    'pointer-events': 'none',
    class: isLeft ? 'pad-meter hp' : 'pad-meter stam'
  });
  svgNode.appendChild(meterFill);

  return { polys, trail, meterTrack, meterFill };
}

function fmtSeg(seg) {
  return seg === null || seg === undefined ? 'Ø' : seg;
}

function fmtMoveTrans(f) {
  if (f.moveTrans) {
    const mark = f.moveTrans.flipped ? '*' : '';
    return `${f.moveTrans.from}→${f.moveTrans.to}(${Math.round(f.moveTrans.elapsedMs)}ms${mark})`;
  }
  if (f.moveQueue && f.moveQueue.length > 0) {
    return `Q:${f.moveQueue.join('→')}`;
  }
  return 'IDLE';
}

function fmtDrawTrans(f) {
  if (f.drawTrans) {
    const mark = f.drawTrans.flipped ? '*' : '';
    return `${f.drawTrans.kind}:${fmtSeg(f.drawTrans.from)}→${fmtSeg(f.drawTrans.to)}(${Math.round(f.drawTrans.elapsedMs)}ms${mark})`;
  }
  if (f.drawQueue && f.drawQueue.length > 0) {
    return `Q:${f.drawQueue.map(step => fmtSeg(step.to)).join('→')}`;
  }
  return 'IDLE';
}

export function createUIController(handlers) {
  const el = id => document.getElementById(id);

  const leftSvg = buildPadSVG(el('svgLeft'), true);
  const rightSvg = buildPadSVG(el('svgRight'), false);

  let lastPMotifKey = '';
  let lastOMotifKey = '';
  let popupsEnabled = false;
  let stamFlashUntil = 0;
  let stamFlashColor = null;
  let rightErrUntil = 0;

  function populateSelect(selectEl, items, selectedId) {
    if (!selectEl) return;
    selectEl.textContent = '';
    items.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.label;
      selectEl.appendChild(opt);
    });
    const hasMatch = items.some(i => i.id === selectedId);
    selectEl.value = hasMatch ? selectedId : (items[0]?.id || '');
  }

  function setStageSelectors(arenaId, playerModelId, oppModelId) {
    populateSelect(el('selArena'), listArenas(), arenaId);
    populateSelect(el('selPlayerModel'), listModels(), playerModelId);
    populateSelect(el('selOppModel'), listModels(), oppModelId);
  }

  function openOptions() {
    el('debugDrawer')?.classList.remove('hidden');
    el('drawerBackdrop')?.classList.remove('hidden');
  }

  function closeOptions() {
    el('debugDrawer')?.classList.add('hidden');
    el('drawerBackdrop')?.classList.add('hidden');
  }

  function setTelVisible(visible) {
    el('telStrip')?.classList.toggle('hidden', !visible);
    const chk = el('chkTel');
    if (chk) chk.checked = Boolean(visible);
  }

  function setSfxActive(on) {
    const chk = el('chkSfx');
    if (chk) chk.checked = Boolean(on);
  }

  function setPopupsEnabled(on) {
    popupsEnabled = Boolean(on);
    const chk = el('chkPopups');
    if (chk) chk.checked = popupsEnabled;
  }

  function setModuleStatus(report) {
    const txt = el('moduleCheckTxt');
    const badge = el('moduleCheckBadge');
    if (!txt || !badge || !report) return;

    if (report.ok) {
      txt.textContent = `Modules: ${report.checked}/${report.total} verified`;
      badge.textContent = 'OK';
      badge.className = 'ok-badge';
    } else {
      txt.textContent = `Modules: ${report.mismatches.length} mismatch (${report.mismatches.map(m => m.key).join(', ')})`;
      badge.textContent = 'WARN';
      badge.className = 'ok-badge warn';
    }
  }

  function syncControls(cfg) {
    setTelVisible(Boolean(cfg.showTel));
    setSfxActive(Boolean(cfg.sfxOn));
    setPopupsEnabled(Boolean(cfg.showPopups));

    const chkArcs = el('chkArcs');
    if (chkArcs) chkArcs.checked = Boolean(cfg.showArcs);
    const chkText = el('chkText');
    if (chkText) chkText.checked = Boolean(cfg.showText);
    const chkJuice = el('chkJuice');
    if (chkJuice) chkJuice.checked = Boolean(cfg.juiceOn);

    const setRange = (rngId, lblId, val, fmt = v => String(v)) => {
      const r = el(rngId);
      const l = el(lblId);
      if (r) r.value = String(val);
      if (l) l.textContent = fmt(val);
    };

    setRange('rngMoveMs', 'lblMoveMs', cfg.moveStepMs);
    setRange('rngDrawMs', 'lblDrawMs', cfg.drawStepMs);
    setRange('rngOrbit', 'lblOrbit', cfg.orbitSpeedDeg);
    setRange('rngTorqueRamp', 'lblTorqueRamp', cfg.torqueRampMs);
    setRange('rngDecay', 'lblDecay', cfg.decaySec, v => Number(v).toFixed(1));
    setRange('rngRegen', 'lblRegen', cfg.stamRegen, v => Number(v).toFixed(1));
    setRange('rngOpac', 'lblOpac', cfg.playerOpacity, v => Number(v).toFixed(2));

    document.querySelectorAll('#aiPills .pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === cfg.aiMode);
    });
  }

  function floatPop(text, color = '#fff', size = 20, topPct = 36) {
    if (!popupsEnabled) return;
    const layer = el('floatingLayer');
    if (!layer) return;
    const d = document.createElement('div');
    d.className = 'float-pop';
    d.textContent = text;
    d.style.color = color;
    d.style.fontSize = `${size}px`;
    d.style.top = `${topPct}%`;
    layer.appendChild(d);
    setTimeout(() => d.remove(), 960);
  }

  // SVG perimeter pulse instead of decorative box border flash
  function flashPadErr(label) {
    rightErrUntil = performance.now() + 300;
    if (label) floatPop(label, '#ff6b57', 15, 56);
  }

  function flashStamBar() {
    stamFlashUntil = performance.now() + 320;
    stamFlashColor = '#ff6b57';
  }

  function flashStamRefund() {
    stamFlashUntil = performance.now() + 360;
    stamFlashColor = '#f5cc7a';
  }

  function showFallback(msg) {
    const msgEl = el('fallbackMsg');
    if (msgEl) msgEl.textContent = msg;
    el('fallbackNotice')?.classList.remove('hidden');
  }

  function showMatchEnd(win, stats) {
    const title = el('matchTitle');
    if (title) {
      title.textContent = win ? 'VICTORY' : 'DEFEAT';
      title.className = win ? 'win' : 'lose';
    }
    if (el('statPerf')) el('statPerf').textContent = String(stats.perfParries);
    if (el('statParry')) el('statParry').textContent = String(stats.parries);
    if (el('statEvade')) el('statEvade').textContent = String(stats.evades);
    if (el('statTrack')) el('statTrack').textContent = String(stats.tracks);
    el('matchOverlay')?.classList.remove('hidden');
  }

  function hideMatchEnd() {
    el('matchOverlay')?.classList.add('hidden');
  }

  function renderMotifs(containerId, tags, isPlayer) {
    const key = tags.join('|');
    if (isPlayer) {
      if (key === lastPMotifKey) return;
      lastPMotifKey = key;
    } else {
      if (key === lastOMotifKey) return;
      lastOMotifKey = key;
    }
    const wrap = el(containerId);
    if (!wrap) return;
    wrap.textContent = '';
    tags.forEach(tag => {
      const span = document.createElement('span');
      span.className = 'motif-pill';
      span.textContent = tag;
      wrap.appendChild(span);
    });
  }

  function sync(state, cfg, inputSnap, sceneTel, nowMs) {
    const p = state.player;
    const o = state.opponent;
    const trailPts = inputSnap?.rightTrailPts || [];
    const commitInfo = state.lastCommitInfo || {};

    // 1. Left pad: minimal active stance highlight + Player HP perimeter meter
    const pLocked = isPostureLocked(p);
    el('padLeft')?.classList.toggle('posture-locked', pLocked);

    ['1', '2', '3', '4', '5'].forEach(id => {
      leftSvg.polys[id].setAttribute('class', `seg-poly${p.stance === id ? ` active-stance-${id}` : ''}`);
    });

    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, cfg.maxHp)));
    leftSvg.meterFill.setAttribute('stroke-dashoffset', String(METER_PERIM * (1 - hpRatio)));
    if (p.hitFlash > 0) {
      leftSvg.meterFill.setAttribute('stroke', '#ff8a80');
      leftSvg.meterFill.setAttribute('stroke-width', '5.6');
    } else {
      leftSvg.meterFill.setAttribute('stroke', hpRatio <= 0.25 ? '#ff4d3d' : '#e63946');
      leftSvg.meterFill.setAttribute('stroke-width', '4.2');
    }

    // 2. Right pad: minimal active/visited highlight + Player Stamina perimeter meter
    const activeRaw = p.queuedAttack ? p.queuedAttack.seq : p.buffer;
    const split = splitAffordableTail(activeRaw, p.stam);

    ['1', '2', '3', '4', '5'].forEach(id => {
      rightSvg.polys[id].classList.toggle('active-sword', p.swordGuard === id && p.stage !== 'LOCKED');
      rightSvg.polys[id].classList.toggle('visited-sword', split.tail.includes(id));
    });
    if (rightSvg.trail) {
      rightSvg.trail.setAttribute('points', trailPts.join(' '));
    }
    el('padRight')?.classList.toggle('queued', Boolean(p.queuedAttack));

    const stamRatio = Math.max(0, Math.min(1, p.stam / Math.max(1, cfg.maxStam)));
    rightSvg.meterFill.setAttribute('stroke-dashoffset', String(METER_PERIM * (1 - stamRatio)));
    if (nowMs < rightErrUntil) {
      rightSvg.meterFill.setAttribute('stroke', '#ff595e');
      rightSvg.meterFill.setAttribute('stroke-width', '5.8');
    } else if (nowMs < stamFlashUntil && stamFlashColor) {
      rightSvg.meterFill.setAttribute('stroke', stamFlashColor);
      rightSvg.meterFill.setAttribute('stroke-width', '5.4');
    } else if (p.queuedAttack) {
      rightSvg.meterFill.setAttribute('stroke', '#f5cc7a');
      rightSvg.meterFill.setAttribute('stroke-width', '4.5');
    } else {
      rightSvg.meterFill.setAttribute('stroke', '#4cc9f0');
      rightSvg.meterFill.setAttribute('stroke-width', '4.2');
    }

    // 3. Optional Enemy Text telegraph pill (hidden by default)
    const oppPill = el('oppPill');
    const oSeq = o.stage === 'LOCKED' && o.activeAttack ? o.activeAttack.seq : o.buffer;
    const oStr = oSeq.join('') || '-';
    if (oppPill) {
      oppPill.classList.toggle('hidden', !cfg.showText);
      if (cfg.showText) {
        const dot = el('oStageDot');
        if (dot) dot.className = `stage-dot ${o.stage}`;
        const txt = el('oPillText');
        if (txt) txt.textContent = `${o.stance} · ${o.stage === 'LOCKED' ? oStr : (oSeq.join('→') || '-')} · ${o.stage}`;
        const bar = el('oPillBar');
        if (bar) {
          bar.style.width =
            o.stage === 'LOCKED' && o.activeAttack && o.activeAttack.phase === 'strike'
              ? `${Math.min(100, Math.max(0, (1 - o.lockTimer / Math.max(0.01, o.activeAttack.stats.speed)) * 100))}%`
              : '0%';
        }
      }
    }

    // 4. Shared telemetry strings for optional TEL strip & Options/Debug drawer
    const drawerOpen = !el('debugDrawer')?.classList.contains('hidden');
    if (!cfg.showTel && !drawerOpen) return;

    const liveRawStr = activeRaw.length > 0 ? activeRaw.join('') : (commitInfo.rawBuffer || '-');
    const liveTailStr =
      p.stage === 'LOCKED' && p.activeAttack
        ? p.activeAttack.seqStr
        : activeRaw.length > 0
          ? (split.tail.join('') || 'CANCEL')
          : (commitInfo.canceled ? 'CANCEL' : (commitInfo.tail || '-'));
    const refStr = state.lastRefundInfo
      ? `${state.lastRefundInfo.who} ${state.lastRefundInfo.beforeRefund.toFixed(1)}→${state.lastRefundInfo.afterRefund.toFixed(1)} (+${state.lastRefundInfo.refund.toFixed(1)})`
      : '-';
    const pMoveStr = fmtMoveTrans(p);
    const pDrawStr = fmtDrawTrans(p);
    const pPhaseStr = p.stage === 'LOCKED' && p.activeAttack ? p.activeAttack.phase.toUpperCase() : p.stage;

    if (cfg.showTel) {
      if (el('telMove')) el('telMove').textContent = `M:${pMoveStr}`;
      if (el('telDraw')) el('telDraw').textContent = `D:${pDrawStr}`;
      if (el('telEnemy')) el('telEnemy').textContent = `E:${oStr}`;
      if (el('telRaw')) el('telRaw').textContent = `RAW:${liveRawStr}`;
      if (el('telTail')) el('telTail').textContent = `TAIL:${liveTailStr}`;
      if (el('telOrbit')) el('telOrbit').textContent = `Δx:${Number(state.orbitDeltaX).toFixed(2)} ω:${Math.round(state.orbitOmegaDeg)}°/s`;
      if (el('telGuard')) el('telGuard').textContent = `G:${p.swordGuard === null ? 'NULL' : p.swordGuard}`;
      if (el('telPhase')) el('telPhase').textContent = `P:${pPhaseStr}`;
      if (el('telRefund')) el('telRefund').textContent = `REF:${refStr}`;
    }

    if (drawerOpen) {
      const pSeq = p.stage === 'LOCKED' && p.activeAttack ? p.activeAttack.seq : split.tail;
      if (el('dbgPShort')) el('dbgPShort').textContent = `${p.stance} ${pSeq.join('') || '-'} (q=${pSeq.length})`;
      if (el('dbgPBuffer')) el('dbgPBuffer').textContent = `RAW: ${liveRawStr} | TAIL: ${liveTailStr}`;
      if (el('dbgPState')) el('dbgPState').textContent = `${pPhaseStr} · G: ${p.swordGuard === null ? 'NULL' : p.swordGuard}`;
      if (el('dbgPTrans')) el('dbgPTrans').textContent = `M:${pMoveStr} | D:${pDrawStr}`;
      if (el('dbgPStats')) el('dbgPStats').textContent = `HP ${Math.ceil(p.hp)} · ST ${p.stam.toFixed(1)}`;
      renderMotifs('dbgPMotifs', tagMotifs(p.stance, pSeq), true);

      const oPhaseStr = o.stage === 'LOCKED' && o.activeAttack ? o.activeAttack.phase.toUpperCase() : o.stage;
      if (el('dbgOShort')) el('dbgOShort').textContent = `${o.stance} ${oStr} (q=${oSeq.length})`;
      if (el('dbgOState')) el('dbgOState').textContent = `${oPhaseStr} · G: ${o.swordGuard === null ? 'NULL' : o.swordGuard}`;
      if (el('dbgOTrans')) el('dbgOTrans').textContent = `M:${fmtMoveTrans(o)} | D:${fmtDrawTrans(o)}`;
      if (el('dbgOStats')) el('dbgOStats').textContent = `HP ${Math.ceil(o.hp)} · ST ${o.stam.toFixed(1)}`;
      renderMotifs('dbgOMotifs', tagMotifs(o.stance, oSeq), false);

      const orbitDeg = Number(sceneTel?.orbitDeg ?? 0);
      const targetX = Number(sceneTel?.targetX ?? 0);
      const tipX = Number(sceneTel?.tipX ?? 0);

      if (el('orbitCheckTxt')) {
        el('orbitCheckTxt').textContent =
          `Orbit: Δx ${Number(state.orbitDeltaX).toFixed(2)} · ω ${Math.round(state.orbitOmegaDeg)}°/s · ${orbitDeg.toFixed(0)}° (xP:${Number(state.xP).toFixed(2)} xE:${Number(state.xE).toFixed(2)})`;
      }
      const xDiff = Math.abs(targetX - tipX);
      if (el('xCheckTxt')) el('xCheckTxt').textContent = `X-Check: targetX ${targetX.toFixed(2)} | tipX ${tipX.toFixed(2)}`;
      if (el('xCheckBadge')) el('xCheckBadge').textContent = xDiff < 0.25 ? 'OK' : 'SYNC';
      if (el('refundTelemetryTxt')) el('refundTelemetryTxt').textContent = `Ref: ${refStr}`;
    }
  }

  // Bind Options drawer open/close (invisible top tap zone + CLOSE + outside backdrop click)
  el('optionsTapZone')?.addEventListener('click', openOptions);
  el('btnCloseDbg')?.addEventListener('click', closeOptions);
  el('drawerBackdrop')?.addEventListener('click', closeOptions);

  // Bind actions & toggles
  el('btnDbgReset')?.addEventListener('click', () => handlers.onReset?.());
  el('btnRematch')?.addEventListener('click', () => handlers.onReset?.());

  el('selArena')?.addEventListener('change', e => handlers.onArenaChange?.(e.target.value));
  el('selPlayerModel')?.addEventListener('change', e => handlers.onPlayerModelChange?.(e.target.value));
  el('selOppModel')?.addEventListener('change', e => handlers.onOppModelChange?.(e.target.value));

  document.querySelectorAll('#aiPills .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#aiPills .pill-btn').forEach(x => x.classList.remove('active'));
      btn.classList.add('active');
      handlers.onAiMode?.(btn.dataset.mode);
    });
  });

  el('chkArcs')?.addEventListener('change', e => handlers.onToggleArcs?.(e.target.checked));
  el('chkText')?.addEventListener('change', e => handlers.onToggleText?.(e.target.checked));
  el('chkPopups')?.addEventListener('change', e => handlers.onTogglePopups?.(e.target.checked));
  el('chkTel')?.addEventListener('change', e => handlers.onToggleTel?.(e.target.checked));
  el('chkJuice')?.addEventListener('change', e => handlers.onToggleJuice?.(e.target.checked));
  el('chkSfx')?.addEventListener('change', e => handlers.onToggleSfx?.(e.target.checked));

  el('rngMoveMs')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblMoveMs')) el('lblMoveMs').textContent = String(val);
    handlers.onMoveStepMs?.(val);
  });
  el('rngDrawMs')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblDrawMs')) el('lblDrawMs').textContent = String(val);
    handlers.onDrawStepMs?.(val);
  });
  el('rngOrbit')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblOrbit')) el('lblOrbit').textContent = String(val);
    handlers.onOrbitSpeed?.(val);
  });
  el('rngTorqueRamp')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblTorqueRamp')) el('lblTorqueRamp').textContent = String(val);
    handlers.onTorqueRampMs?.(val);
  });
  el('rngDecay')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblDecay')) el('lblDecay').textContent = val.toFixed(1);
    handlers.onDecaySec?.(val);
  });
  el('rngRegen')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblRegen')) el('lblRegen').textContent = val.toFixed(1);
    handlers.onStamRegen?.(val);
  });
  el('rngOpac')?.addEventListener('input', e => {
    const val = Number(e.target.value);
    if (el('lblOpac')) el('lblOpac').textContent = val.toFixed(2);
    handlers.onPlayerOpacity?.(val);
  });

  el('btnForce54123')?.addEventListener('click', () => handlers.onForceSequence?.('54123', '1'));
  el('btnForce315')?.addEventListener('click', () => handlers.onForceSequence?.('315', '3'));
  el('btnStam55')?.addEventListener('click', () => handlers.onSetPlayerStam?.(5.5));
  el('btnStam25')?.addEventListener('click', () => handlers.onSetPlayerStam?.(2.5));
  el('btnStamFull')?.addEventListener('click', () => handlers.onRefillStam?.());

  return {
    sync,
    syncControls,
    setTelVisible,
    setSfxActive,
    setPopupsEnabled,
    setModuleStatus,
    setStageSelectors,
    openOptions,
    closeOptions,
    floatPop,
    flashPadErr,
    flashStamBar,
    flashStamRefund,
    showFallback,
    showMatchEnd,
    hideMatchEnd
  };
}
