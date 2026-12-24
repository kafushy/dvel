// HUD, SVG pads, v0.5 transition bars & queue previews, TEL strip, and v0.6 DBG arena/model selectors
import { INNER_S, calcStats, splitAffordableTail, tagMotifs } from './config.js';
import { isPostureLocked } from './combat.js';
import { listArenas } from './scenes/registry.js';
import { listModels } from './models/registry.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_CIRC = 2 * Math.PI * 28; // ~175.93
const SEG_LABEL_POS = { '1': [0, 0], '2': [0, -64], '4': [0, 64], '3': [-64, 0], '5': [64, 0] };

function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function segSvgPoints(seg) {
  const R = 96;
  const r = R * INNER_S;
  if (seg === '2') return `${-R},${-R} ${R},${-R} ${r},${-r} ${-r},${-r}`;
  if (seg === '4') return `${-R},${R} ${-r},${r} ${r},${r} ${R},${R}`;
  if (seg === '3') return `${-R},${-R} ${-r},${-r} ${-r},${r} ${-R},${R}`;
  if (seg === '5') return `${R},${-R} ${R},${R} ${r},${r} ${r},${-r}`;
  return `${-r},${-r} ${r},${-r} ${r},${r} ${-r},${r}`;
}

function buildPadSVG(svgNode) {
  const polys = {};
  const orders = {};
  ['1', '2', '3', '4', '5'].forEach(id => {
    const p = svgEl('polygon', { points: segSvgPoints(id), class: 'seg-poly' });
    svgNode.appendChild(p);
    polys[id] = p;
    const [lx, ly] = SEG_LABEL_POS[id];
    const lbl = svgEl('text', { x: lx, y: ly, class: 'seg-lbl' });
    lbl.textContent = id;
    svgNode.appendChild(lbl);
    const ord = svgEl('text', { x: lx + 14, y: ly - 12, class: 'seg-order' });
    svgNode.appendChild(ord);
    orders[id] = ord;
  });
  const trail = svgEl('polyline', {
    fill: 'none',
    stroke: '#4cc9f0',
    'stroke-width': 5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-opacity': 0.85,
    points: ''
  });
  svgNode.appendChild(trail);
  return { polys, orders, trail };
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

  const leftSvg = buildPadSVG(el('svgLeft'));
  const rightSvg = buildPadSVG(el('svgRight'));

  // Reset-on-input inactivity decay ring + top edge bar inside right pad SVG (zero layout shift)
  const decayRingSvg = svgEl('circle', {
    cx: 0,
    cy: 0,
    r: 28,
    fill: 'none',
    stroke: '#f5cc7a',
    'stroke-width': 3.5,
    'stroke-dasharray': String(RING_CIRC),
    'stroke-dashoffset': String(RING_CIRC),
    transform: 'rotate(-90)',
    opacity: '0.88'
  });
  const decayBarBg = svgEl('rect', {
    x: -96,
    y: -99,
    width: 192,
    height: 3.5,
    rx: 2,
    fill: 'rgba(255,255,255,0.10)'
  });
  const decayBarFill = svgEl('rect', {
    x: -96,
    y: -99,
    width: 0,
    height: 3.5,
    rx: 2,
    fill: '#f5cc7a'
  });
  el('svgRight').appendChild(decayRingSvg);
  el('svgRight').appendChild(decayBarBg);
  el('svgRight').appendChild(decayBarFill);

  let lastBufKey = '';
  let lastPMotifKey = '';
  let lastOMotifKey = '';

  function populateSelect(selectEl, items, selectedId) {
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

  function setTelVisible(visible) {
    el('telStrip').classList.toggle('hidden', !visible);
    el('btnTel').classList.toggle('active', visible);
    el('chkTel').checked = visible;
  }

  function setSfxActive(on) {
    el('btnSfx').classList.toggle('active', on);
    el('chkSfx').checked = on;
  }

  function syncControls(cfg) {
    setTelVisible(Boolean(cfg.showTel));
    setSfxActive(Boolean(cfg.sfxOn));
    el('chkArcs').checked = Boolean(cfg.showArcs);
    el('chkText').checked = Boolean(cfg.showText);
    el('chkJuice').checked = Boolean(cfg.juiceOn);

    el('rngMoveMs').value = String(cfg.moveStepMs);
    el('lblMoveMs').textContent = String(cfg.moveStepMs);

    el('rngDrawMs').value = String(cfg.drawStepMs);
    el('lblDrawMs').textContent = String(cfg.drawStepMs);

    el('rngOrbit').value = String(cfg.orbitSpeedDeg);
    el('lblOrbit').textContent = String(cfg.orbitSpeedDeg);

    el('rngDecay').value = String(cfg.decaySec);
    el('lblDecay').textContent = Number(cfg.decaySec).toFixed(1);

    el('rngRegen').value = String(cfg.stamRegen);
    el('lblRegen').textContent = Number(cfg.stamRegen).toFixed(1);

    el('rngOpac').value = String(cfg.playerOpacity);
    el('lblOpac').textContent = Number(cfg.playerOpacity).toFixed(2);

    document.querySelectorAll('#aiPills .pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === cfg.aiMode);
    });
  }

  function floatPop(text, color = '#fff', size = 20, topPct = 36) {
    const d = document.createElement('div');
    d.className = 'float-pop';
    d.textContent = text;
    d.style.color = color;
    d.style.fontSize = `${size}px`;
    d.style.top = `${topPct}%`;
    el('floatingLayer').appendChild(d);
    setTimeout(() => d.remove(), 960);
  }

  function flashPadErr(label) {
    const sh = el('padRight');
    sh.classList.add('err-flash');
    setTimeout(() => sh.classList.remove('err-flash'), 280);
    if (label) floatPop(label, '#ff6b57', 15, 56);
  }

  function flashStamBar() {
    el('pStamBar').classList.add('flash');
    setTimeout(() => el('pStamBar').classList.remove('flash'), 300);
  }

  function showFallback(msg) {
    el('fallbackMsg').textContent = msg;
    el('fallbackNotice').classList.remove('hidden');
  }

  function showMatchEnd(win, stats) {
    const title = el('matchTitle');
    title.textContent = win ? 'VICTORY' : 'DEFEAT';
    title.className = win ? 'win' : 'lose';
    el('statPerf').textContent = String(stats.perfParries);
    el('statParry').textContent = String(stats.parries);
    el('statEvade').textContent = String(stats.evades);
    el('statTrack').textContent = String(stats.tracks);
    el('matchOverlay').classList.remove('hidden');
  }

  function hideMatchEnd() {
    el('matchOverlay').classList.add('hidden');
  }

  function renderBufReadout(prefix, tail, isQueued) {
    const key = `${prefix.join('')}|${tail.join('')}|${isQueued ? 1 : 0}`;
    if (key === lastBufKey) return;
    lastBufKey = key;

    const wrap = el('rightBufReadout');
    wrap.textContent = '';
    prefix.forEach(digit => {
      const s = document.createElement('span');
      s.className = 'buf-digit prefix';
      s.textContent = digit;
      wrap.appendChild(s);
    });
    tail.forEach(digit => {
      const s = document.createElement('span');
      s.className = `buf-digit ${isQueued ? 'queued' : 'tail'}`;
      s.textContent = digit;
      wrap.appendChild(s);
    });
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
    const lastDiscarded = inputSnap?.lastDiscarded || null;
    const commitInfo = state.lastCommitInfo || {};

    // HP & Stamina bars
    el('pHpTxt').textContent = `${Math.ceil(p.hp)}/${cfg.maxHp}`;
    el('oHpTxt').textContent = `${Math.ceil(o.hp)}/${cfg.maxHp}`;
    const pHpPct = `${(p.hp / cfg.maxHp) * 100}%`;
    const oHpPct = `${(o.hp / cfg.maxHp) * 100}%`;
    el('pHpBar').style.width = pHpPct;
    el('pHpTrail').style.width = pHpPct;
    el('oHpBar').style.width = oHpPct;
    el('oHpTrail').style.width = oHpPct;

    el('pStamTxt').textContent = p.stam.toFixed(1);
    el('oStamTxt').textContent = o.stam.toFixed(1);
    el('pStamBar').style.width = `${(p.stam / cfg.maxStam) * 100}%`;
    el('oStamBar').style.width = `${(o.stam / cfg.maxStam) * 100}%`;

    el('pStanceTag').textContent = `ST ${p.stance}`;
    el('oStanceTag').textContent = `ST ${o.stance}`;

    const pGc = el('pGuardChip');
    if (p.swordGuard === null) {
      pGc.textContent = 'LOWERED';
      pGc.className = 'guard-chip undef';
    } else {
      pGc.textContent = `GUARD: ${p.swordGuard}`;
      pGc.className = p.stage === 'LOCKED' ? 'guard-chip lock' : 'guard-chip';
    }

    const oGc = el('oGuardChip');
    if (o.swordGuard === null) {
      oGc.textContent = 'LOWERED';
      oGc.className = 'guard-chip undef';
    } else {
      oGc.textContent = `GUARD: ${o.swordGuard}`;
      oGc.className = o.stage === 'LOCKED' ? 'guard-chip lock' : 'guard-chip';
    }

    // Left pad: logical stance, posture lock, queue preview, and 400ms transition bar
    const pLocked = isPostureLocked(p);
    el('leftStanceLbl').textContent = `STANCE ${p.stance}`;
    el('padLeft').classList.toggle('posture-locked', pLocked);
    const lb = el('leftLockBadge');
    if (pLocked) {
      lb.className = `pad-badge show ${p.queuedAttack ? 'queued' : 'locked'}`;
      el('leftLockTxt').textContent = p.queuedAttack ? 'QUEUED' : 'LOCKED';
    } else {
      lb.className = 'pad-badge';
    }
    ['1', '2', '3', '4', '5'].forEach(id => {
      leftSvg.polys[id].setAttribute('class', `seg-poly${p.stance === id ? ` active-stance-${id}` : ''}`);
    });

    if (p.moveQueue && p.moveQueue.length > 0) {
      el('leftQueuePreview').textContent = `Q: ${p.moveQueue.join('→')}`;
    } else {
      el('leftQueuePreview').textContent = '\u00A0';
    }

    const leftFill = el('leftTransFill');
    const leftLbl = el('leftTransLbl');
    if (p.moveTrans) {
      const mPct = Math.min(100, Math.max(0, (p.moveTrans.elapsedMs / Math.max(1, p.moveTrans.durMs)) * 100));
      leftFill.style.width = `${mPct.toFixed(1)}%`;
      leftFill.classList.toggle('flipped', Boolean(p.moveTrans.flipped));
      leftLbl.textContent = `${p.moveTrans.from}→${p.moveTrans.to} ${Math.round(p.moveTrans.elapsedMs)}ms`;
    } else {
      leftFill.style.width = '0%';
      leftFill.classList.remove('flipped');
      leftLbl.textContent = '';
    }

    // Right pad: rolling buffer split into muted unaffordable prefix vs bright affordable tail
    const activeRaw = p.queuedAttack ? p.queuedAttack.seq : p.buffer;
    const split = splitAffordableTail(activeRaw, p.stam);
    const orderMap = {};
    split.tail.forEach((s, i) => { orderMap[s] = i + 1; });

    ['1', '2', '3', '4', '5'].forEach(id => {
      rightSvg.polys[id].classList.toggle('active-sword', p.swordGuard === id && p.stage !== 'LOCKED');
      rightSvg.polys[id].classList.toggle('visited-sword', split.tail.includes(id));
      rightSvg.orders[id].textContent = orderMap[id] || '';
    });
    rightSvg.trail.setAttribute('points', trailPts.join(' '));

    renderBufReadout(split.prefix, split.tail, Boolean(p.queuedAttack));

    if (p.drawQueue && p.drawQueue.length > 0) {
      el('rightQueuePreview').textContent = `Q:${p.drawQueue.map(step => fmtSeg(step.to)).join('→')}`;
    } else {
      el('rightQueuePreview').textContent = '';
    }

    const rightFill = el('rightTransFill');
    const rightLbl = el('rightTransLbl');
    if (p.drawTrans) {
      const dPct = Math.min(100, Math.max(0, (p.drawTrans.elapsedMs / Math.max(1, p.drawTrans.durMs)) * 100));
      rightFill.style.width = `${dPct.toFixed(1)}%`;
      rightFill.classList.toggle('flipped', Boolean(p.drawTrans.flipped));
      rightLbl.textContent = `${p.drawTrans.kind.toUpperCase()} ${fmtSeg(p.drawTrans.from)}→${fmtSeg(p.drawTrans.to)} ${Math.round(p.drawTrans.elapsedMs)}ms`;
    } else {
      rightFill.style.width = '0%';
      rightFill.classList.remove('flipped');
      rightLbl.textContent = '';
    }

    // Discard flash chip on FIFO overflow (>5)
    const dc = el('discardChip');
    if (lastDiscarded && nowMs - lastDiscarded.atMs < 650) {
      dc.textContent = `-${lastDiscarded.seg}`;
      dc.classList.add('show');
    } else {
      dc.classList.remove('show');
    }

    // Reset-on-input inactivity decay indicator (radial ring + top edge bar)
    const decayPct = activeRaw.length > 0 && !p.queuedAttack && cfg.decaySec > 0
      ? Math.max(0, Math.min(1, p.decayTimer / cfg.decaySec))
      : 0;
    decayRingSvg.setAttribute('stroke-dashoffset', String(RING_CIRC * (1 - decayPct)));
    decayBarFill.setAttribute('width', String(192 * decayPct));

    // Move stat preview
    if (activeRaw.length > 0) {
      if (split.tail.length > 0) {
        const st = calcStats(split.tail.length);
        const cutNote = split.prefix.length > 0 ? ` (cut ${split.prefix.join('')})` : '';
        el('atkPreview').textContent = `${split.tail.join('→')} q${st.q} · ${st.staminaCost}⚡ · ${st.speed.toFixed(2)}s · ${st.baseDamage} dmg${cutNote}`;
      } else {
        el('atkPreview').textContent = `${activeRaw.join('')} · LOW STAM (<3⚡)`;
      }
    } else {
      el('atkPreview').textContent = '\u00A0';
    }

    const rb = el('rightStatusBadge');
    el('padRight').classList.toggle('queued', Boolean(p.queuedAttack));
    if (p.queuedAttack) {
      rb.textContent = 'QUEUED';
      rb.className = 'pad-badge show queued';
    } else if (p.stage === 'LOCKED') {
      rb.textContent = p.activeAttack ? p.activeAttack.phase.toUpperCase() : 'LOCKED';
      rb.className = 'pad-badge show warn';
    } else if (p.stage === 'RECOVERING') {
      rb.textContent = 'RECOVER';
      rb.className = 'pad-badge show';
    } else {
      rb.className = 'pad-badge';
    }

    // Opponent telegraph pill
    el('oppPill').classList.toggle('hidden', !cfg.showText);
    const oSeq = o.stage === 'LOCKED' && o.activeAttack ? o.activeAttack.seq : o.buffer;
    const oStr = oSeq.join('') || '-';
    el('oStageDot').className = `stage-dot ${o.stage}`;
    el('oPillText').textContent = `${o.stance} · ${o.stage === 'LOCKED' ? oStr : (oSeq.join('→') || '-')} · ${o.stage}`;
    el('oPillBar').style.width =
      o.stage === 'LOCKED' && o.activeAttack && o.activeAttack.phase === 'strike'
        ? `${Math.min(100, Math.max(0, (1 - o.lockTimer / Math.max(0.01, o.activeAttack.stats.speed)) * 100))}%`
        : '0%';

    // Shared telemetry strings for TEL strip & Debug Drawer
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
      el('telMove').textContent = `M:${pMoveStr}`;
      el('telDraw').textContent = `D:${pDrawStr}`;
      el('telEnemy').textContent = `E:${oStr}`;
      el('telRaw').textContent = `RAW:${liveRawStr}`;
      el('telTail').textContent = `TAIL:${liveTailStr}`;
      el('telOrbit').textContent = `Δx:${Number(state.orbitDeltaX).toFixed(2)} ω:${Math.round(state.orbitOmegaDeg)}°/s`;
      el('telGuard').textContent = `G:${p.swordGuard === null ? 'NULL' : p.swordGuard}`;
      el('telPhase').textContent = `P:${pPhaseStr}`;
      el('telRefund').textContent = `REF:${refStr}`;
    }

    // Debug drawer live readout
    if (!el('debugDrawer').classList.contains('hidden')) {
      const pSeq = p.stage === 'LOCKED' && p.activeAttack ? p.activeAttack.seq : split.tail;
      el('dbgPShort').textContent = `${p.stance} ${pSeq.join('') || '-'} (q=${pSeq.length})`;
      el('dbgPBuffer').textContent = `RAW: ${liveRawStr} | TAIL: ${liveTailStr}`;
      el('dbgPState').textContent = `${pPhaseStr} · G: ${p.swordGuard === null ? 'NULL' : p.swordGuard}`;
      el('dbgPTrans').textContent = `M:${pMoveStr} | D:${pDrawStr}`;
      el('dbgPStats').textContent = `HP ${Math.ceil(p.hp)} · ST ${p.stam.toFixed(1)}`;
      renderMotifs('dbgPMotifs', tagMotifs(p.stance, pSeq), true);

      const oPhaseStr = o.stage === 'LOCKED' && o.activeAttack ? o.activeAttack.phase.toUpperCase() : o.stage;
      el('dbgOShort').textContent = `${o.stance} ${oStr} (q=${oSeq.length})`;
      el('dbgOState').textContent = `${oPhaseStr} · G: ${o.swordGuard === null ? 'NULL' : o.swordGuard}`;
      el('dbgOTrans').textContent = `M:${fmtMoveTrans(o)} | D:${fmtDrawTrans(o)}`;
      el('dbgOStats').textContent = `HP ${Math.ceil(o.hp)} · ST ${o.stam.toFixed(1)}`;
      renderMotifs('dbgOMotifs', tagMotifs(o.stance, oSeq), false);

      const orbitDeg = Number(sceneTel?.orbitDeg ?? 0);
      const targetX = Number(sceneTel?.targetX ?? 0);
      const tipX = Number(sceneTel?.tipX ?? 0);

      el('orbitCheckTxt').textContent =
        `Orbit: Δx ${Number(state.orbitDeltaX).toFixed(2)} · ω ${Math.round(state.orbitOmegaDeg)}°/s · ${orbitDeg.toFixed(0)}° (xP:${Number(state.xP).toFixed(2)} xE:${Number(state.xE).toFixed(2)})`;
      const xDiff = Math.abs(targetX - tipX);
      el('xCheckTxt').textContent =
        `X-Check: targetX ${targetX.toFixed(2)} | tipX ${tipX.toFixed(2)}`;
      el('xCheckBadge').textContent = xDiff < 0.25 ? 'OK' : 'SYNC';
      el('refundTelemetryTxt').textContent = `Ref: ${refStr}`;
    }
  }

  // Bind UI controls
  el('btnRst').addEventListener('click', () => handlers.onReset?.());
  el('btnDbgReset').addEventListener('click', () => handlers.onReset?.());
  el('btnRematch').addEventListener('click', () => handlers.onReset?.());

  el('btnSfx').addEventListener('click', () => handlers.onToggleSfx?.());
  el('chkSfx').addEventListener('change', e => handlers.onToggleSfx?.(e.target.checked));

  el('btnTel').addEventListener('click', () => handlers.onToggleTel?.());
  el('chkTel').addEventListener('change', e => handlers.onToggleTel?.(e.target.checked));

  el('btnDbg').addEventListener('click', () => {
    const d = el('debugDrawer');
    d.classList.toggle('hidden');
    el('btnDbg').classList.toggle('active', !d.classList.contains('hidden'));
  });
  el('btnCloseDbg').addEventListener('click', () => {
    el('debugDrawer').classList.add('hidden');
    el('btnDbg').classList.remove('active');
  });

  el('selArena').addEventListener('change', e => handlers.onArenaChange?.(e.target.value));
  el('selPlayerModel').addEventListener('change', e => handlers.onPlayerModelChange?.(e.target.value));
  el('selOppModel').addEventListener('change', e => handlers.onOppModelChange?.(e.target.value));

  document.querySelectorAll('#aiPills .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#aiPills .pill-btn').forEach(x => x.classList.remove('active'));
      btn.classList.add('active');
      handlers.onAiMode?.(btn.dataset.mode);
    });
  });

  el('chkArcs').addEventListener('change', e => handlers.onToggleArcs?.(e.target.checked));
  el('chkText').addEventListener('change', e => handlers.onToggleText?.(e.target.checked));
  el('chkJuice').addEventListener('change', e => handlers.onToggleJuice?.(e.target.checked));

  el('rngMoveMs').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblMoveMs').textContent = String(val);
    handlers.onMoveStepMs?.(val);
  });
  el('rngDrawMs').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblDrawMs').textContent = String(val);
    handlers.onDrawStepMs?.(val);
  });
  el('rngOrbit').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblOrbit').textContent = String(val);
    handlers.onOrbitSpeed?.(val);
  });
  el('rngDecay').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblDecay').textContent = val.toFixed(1);
    handlers.onDecaySec?.(val);
  });
  el('rngRegen').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblRegen').textContent = val.toFixed(1);
    handlers.onStamRegen?.(val);
  });
  el('rngOpac').addEventListener('input', e => {
    const val = Number(e.target.value);
    el('lblOpac').textContent = val.toFixed(2);
    handlers.onPlayerOpacity?.(val);
  });

  el('btnForce54123').addEventListener('click', () => handlers.onForceSequence?.('54123', '1'));
  el('btnForce315').addEventListener('click', () => handlers.onForceSequence?.('315', '3'));
  el('btnStam55').addEventListener('click', () => handlers.onSetPlayerStam?.(5.5));
  el('btnStam25').addEventListener('click', () => handlers.onSetPlayerStam?.(2.5));
  el('btnStamFull').addEventListener('click', () => handlers.onRefillStam?.());

  return {
    sync,
    syncControls,
    setTelVisible,
    setSfxActive,
    setStageSelectors,
    floatPop,
    flashPadErr,
    flashStamBar,
    showFallback,
    showMatchEnd,
    hideMatchEnd
  };
}
