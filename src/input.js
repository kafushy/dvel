// Multi-touch pad handler: 16-step interpolation, rolling 5-segment FIFO buffer, reset-on-input decay
import { INNER_S, INTERP_STEPS, isAdjacent } from './config.js';
import { commitBuffer, isPostureLocked, queueBuffer } from './combat.js';

export function hitTestNorm(nx, ny) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (ax <= INNER_S && ay <= INNER_S) return '1';
  if (ny < 0 && ay >= ax) return '2';
  if (ny > 0 && ay >= ax) return '4';
  if (nx < 0) return '3';
  return '5';
}

export function createInputController({
  padLeftEl,
  padRightEl,
  getState,
  getCfg,
  emitEvent
}) {
  let leftPid = null;
  let rightPid = null;
  let lastNorm = null;
  let rightTrailPts = [];
  let lastDiscarded = null; // { seg, atMs }
  const keys = new Set();

  function pushSegment(seg, nowMs) {
    const state = getState();
    const cfg = getCfg();
    const p = state.player;

    // Active held wedge always tracks finger position (for -1 Parry guard)
    p.heldGuard = seg;
    p.swordGuard = seg;

    // Dwelling inside current segment does NOT append or reset decay timer
    if (p.buffer.length > 0 && p.buffer[p.buffer.length - 1] === seg) {
      return false;
    }

    // Enforce wheel-graph adjacency (interpolation guarantees center 1 is visited)
    if (p.buffer.length > 0 && !isAdjacent(p.buffer[p.buffer.length - 1], seg)) {
      return false;
    }

    p.buffer.push(seg);

    // Rolling 5-segment FIFO discard on overflow
    if (p.buffer.length > cfg.maxQ) {
      const removed = p.buffer.shift();
      lastDiscarded = { seg: removed, atMs };
      emitEvent?.({ type: 'discard', seg: removed });
    }

    // Reset inactivity decay timer on every new appended segment
    p.decayTimer = cfg.decaySec;

    if (p.stage === 'IDLE') {
      p.stage = 'DRAWING';
    }
    emitEvent?.({ type: 'segTick', seg });
    return true;
  }

  function tickInputDecay(dt) {
    const state = getState();
    const p = state.player;

    if (p.buffer.length === 0) {
      if (p.decayTimer > 0) p.decayTimer = 0;
      return;
    }
    if (p.stage === 'LOCKED') return;

    p.decayTimer = Math.max(0, p.decayTimer - dt);
    if (p.decayTimer <= 0) {
      p.buffer = [];
      p.decayTimer = 0;
      // Preserve held wedge guard if thumb is still down; otherwise lower sword to null
      if (rightPid === null) {
        p.heldGuard = null;
        if (p.stage === 'DRAWING') p.stage = 'IDLE';
        p.swordGuard = null;
      } else {
        p.swordGuard = p.heldGuard;
      }
      emitEvent?.({ type: 'bufferDecay' });
    }
  }

  function pointerToNorm(el, e) {
    const r = el.getBoundingClientRect();
    return {
      nx: ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1,
      ny: ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1
    };
  }

  // Left pad (body stance — 0 stamina, multi-touch)
  function onLeftDown(e) {
    e.preventDefault();
    emitEvent?.({ type: 'userGesture' });
    if (leftPid !== null) return;

    const state = getState();
    leftPid = e.pointerId;
    padLeftEl.setPointerCapture(e.pointerId);

    if (isPostureLocked(state.player)) {
      emitEvent?.({ type: 'postureLocked' });
    }
    const { nx, ny } = pointerToNorm(padLeftEl, e);
    state.player.desiredStance = hitTestNorm(nx, ny);
  }

  function onLeftMove(e) {
    if (e.pointerId !== leftPid) return;
    e.preventDefault();
    const { nx, ny } = pointerToNorm(padLeftEl, e);
    getState().player.desiredStance = hitTestNorm(nx, ny);
  }

  function onLeftUp(e) {
    if (e.pointerId !== leftPid) return;
    leftPid = null;
    getState().player.desiredStance = '1';
  }

  // Right pad (sword path — rolling buffer + interpolated traversal)
  function onRightDown(e) {
    e.preventDefault();
    emitEvent?.({ type: 'userGesture' });
    const state = getState();
    if (rightPid !== null || state.matchOver) return;

    rightPid = e.pointerId;
    padRightEl.setPointerCapture(e.pointerId);

    const p = state.player;
    p.buffer = [];
    rightTrailPts = [];
    const { nx, ny } = pointerToNorm(padRightEl, e);
    lastNorm = { x: nx, y: ny };
    rightTrailPts.push(`${(nx * 96).toFixed(1)},${(ny * 96).toFixed(1)}`);

    pushSegment(hitTestNorm(nx, ny), performance.now());
  }

  function onRightMove(e) {
    if (e.pointerId !== rightPid) return;
    e.preventDefault();

    const nowMs = performance.now();
    const { nx, ny } = pointerToNorm(padRightEl, e);

    if (lastNorm) {
      for (let i = 1; i <= INTERP_STEPS; i++) {
        const t = i / INTERP_STEPS;
        const ix = lastNorm.x + (nx - lastNorm.x) * t;
        const iy = lastNorm.y + (ny - lastNorm.y) * t;
        pushSegment(hitTestNorm(ix, iy), nowMs);
      }
    }

    lastNorm = { x: nx, y: ny };
    rightTrailPts.push(`${(nx * 96).toFixed(1)},${(ny * 96).toFixed(1)}`);
    if (rightTrailPts.length > 48) rightTrailPts.shift();
  }

  function onRightRelease(e, cancelled) {
    if (e.pointerId !== rightPid) return;
    rightPid = null;
    lastNorm = null;
    rightTrailPts = [];

    const state = getState();
    const cfg = getCfg();
    const p = state.player;
    p.heldGuard = null;

    if (cancelled || state.matchOver) {
      p.buffer = [];
      p.decayTimer = 0;
      if (p.stage === 'DRAWING') p.stage = 'IDLE';
      if (p.stage !== 'LOCKED') p.swordGuard = null;
      return;
    }

    if (p.buffer.length === 0) {
      // Lifted after inactivity decay or empty: clean cancel, 0 cost, sword lowers to null
      p.decayTimer = 0;
      if (p.stage === 'DRAWING') p.stage = 'IDLE';
      if (p.stage !== 'LOCKED') p.swordGuard = null;
      return;
    }

    if (p.stage === 'RECOVERING') {
      queueBuffer(p, p.buffer, emitEvent);
    } else if (p.stage === 'IDLE' || p.stage === 'DRAWING') {
      commitBuffer(state, p, p.buffer, cfg, emitEvent);
    }
  }

  const onRightUp = e => onRightRelease(e, false);
  const onRightCancel = e => onRightRelease(e, true);

  // Desktop keyboard stance fallback
  function syncKeys() {
    if (leftPid !== null) return;
    const p = getState().player;
    if (keys.has('w') || keys.has('arrowup')) p.desiredStance = '2';
    else if (keys.has('s') || keys.has('arrowdown')) p.desiredStance = '4';
    else if (keys.has('a') || keys.has('arrowleft') || keys.has('q')) p.desiredStance = '3';
    else if (keys.has('d') || keys.has('arrowright') || keys.has('e')) p.desiredStance = '5';
    else p.desiredStance = '1';
  }

  function onKeyDown(e) {
    keys.add(e.key.toLowerCase());
    syncKeys();
  }

  function onKeyUp(e) {
    keys.delete(e.key.toLowerCase());
    syncKeys();
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  padLeftEl.addEventListener('pointerdown', onLeftDown);
  padLeftEl.addEventListener('pointermove', onLeftMove);
  padLeftEl.addEventListener('pointerup', onLeftUp);
  padLeftEl.addEventListener('pointercancel', onLeftUp);

  padRightEl.addEventListener('pointerdown', onRightDown);
  padRightEl.addEventListener('pointermove', onRightMove);
  padRightEl.addEventListener('pointerup', onRightUp);
  padRightEl.addEventListener('pointercancel', onRightCancel);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  document.addEventListener('contextmenu', onContextMenu);

  return {
    tickInputDecay,
    reset() {
      leftPid = null;
      rightPid = null;
      lastNorm = null;
      rightTrailPts = [];
      lastDiscarded = null;
    },
    getSnapshot() {
      return {
        rightTrailPts,
        lastDiscarded,
        rightDown: rightPid !== null,
        leftDown: leftPid !== null
      };
    },
    destroy() {
      padLeftEl.removeEventListener('pointerdown', onLeftDown);
      padLeftEl.removeEventListener('pointermove', onLeftMove);
      padLeftEl.removeEventListener('pointerup', onLeftUp);
      padLeftEl.removeEventListener('pointercancel', onLeftUp);
      padRightEl.removeEventListener('pointerdown', onRightDown);
      padRightEl.removeEventListener('pointermove', onRightMove);
      padRightEl.removeEventListener('pointerup', onRightUp);
      padRightEl.removeEventListener('pointercancel', onRightCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('contextmenu', onContextMenu);
    }
  };
}
