// @dvel file=src/input.js rev=0.7.0 contract=input-v0.7 requires=config-v0.7,combat-v0.5
// Multi-touch pad handler:
// - Left pad: simultaneous 400ms stance steps (overwrite if non-opposite, queue if opposite)
// - Right pad: 16-step interpolation, rolling 5-segment FIFO buffer, 200ms FIFO raise/draw/lower steps
// - Decay timer (1.0s): ONLY ticks when no input activity and no draw animation is playing
// - Immediate release lock: lifting immediately locks inputs & commits remainingMove -> remainingDraw -> speed

import { INNER_S, INTERP_STEPS, isAdjacent } from './config.js';
import {
  cancelToLower,
  commitBuffer,
  enqueueDraw,
  isDrawAnimating,
  isPostureLocked,
  queueBuffer,
  requestMove
} from './combat.js';

export const MODULE_META = Object.freeze({
  file: 'src/input.js',
  rev: '0.7.0',
  contract: 'input-v0.7'
});

export function hitTestNorm(nx, ny) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (ax <= INNER_S && ay <= INNER_S) return '1';
  if (ny < 0 && ay >= ax) return '2';
  if (ny > 0 && ay >= ax) return '4';
  if (nx < 0) return '3';
  return '5';
}

export function createInputController({ padLeftEl, padRightEl, getState, getCfg, emitEvent }) {
  let leftPid = null;
  let rightPid = null;
  let lastLeftSeg = '1';
  let lastNorm = null;
  let rightTrailPts = [];
  let lastDiscarded = null; // { seg, atMs }
  const keys = new Set();

  function pushSegment(seg, nowMs, isTouchDown = false) {
    const state = getState();
    const cfg = getCfg();
    const p = state.player;

    if (isPostureLocked(p)) return false;

    p.heldSeg = seg;

    // Dwelling inside current segment does NOT append or reset decay timer
    if (!isTouchDown && p.buffer.length > 0 && p.buffer[p.buffer.length - 1] === seg) {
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
      lastDiscarded = { seg: removed, atMs: nowMs };
      emitEvent?.({ type: 'discard', seg: removed });
    }

    // Route through 200ms FIFO draw stepper (queues raise behind active lower if re-grabbing mid-lower)
    enqueueDraw(p, seg, cfg);

    // Reset decay timer on every accepted quadrant change (including FIFO overflow)
    p.decayTimer = cfg.decaySec;

    if (p.stage === 'IDLE') {
      p.stage = 'DRAWING';
    }
    emitEvent?.({ type: 'segTick', seg });
    return true;
  }

  // 1.0s decay ONLY ticks down when nothing is going on (no draw transition / queue running)
  function tickInputDecay(dt) {
    const state = getState();
    const cfg = getCfg();
    const p = state.player;

    if (p.buffer.length === 0) {
      if (p.decayTimer > 0) p.decayTimer = 0;
      return;
    }
    if (p.stage === 'LOCKED' || p.queuedAttack !== null) return;
    if (isDrawAnimating(p)) {
      // Keep decay paused at full while draw steps are actively animating
      p.decayTimer = cfg.decaySec;
      return;
    }

    p.decayTimer = Math.max(0, p.decayTimer - dt);
    if (p.decayTimer <= 0) {
      p.buffer = [];
      p.decayTimer = 0;
      // If thumb is lifted, lower smoothly over 200ms; if still resting on a wedge, keep guard active
      if (rightPid === null) {
        p.heldSeg = null;
        if (p.stage === 'DRAWING') p.stage = 'IDLE';
        cancelToLower(p, cfg);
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

  // Left pad (body stance — 0 stamina, 400ms steps, overwrite/opposite-queue rule)
  function applyLeftInput(seg) {
    const state = getState();
    const cfg = getCfg();
    const p = state.player;
    p.leftHeldSeg = seg;

    if (isPostureLocked(p)) {
      return;
    }
    requestMove(p, seg, cfg);
  }

  function onLeftDown(e) {
    e.preventDefault();
    emitEvent?.({ type: 'userGesture' });
    if (leftPid !== null) return;

    const state = getState();
    leftPid = e.pointerId;
    padLeftEl.setPointerCapture(e.pointerId);

    const { nx, ny } = pointerToNorm(padLeftEl, e);
    const seg = hitTestNorm(nx, ny);
    lastLeftSeg = seg;
    state.player.leftHeldSeg = seg;

    if (isPostureLocked(state.player)) {
      emitEvent?.({ type: 'postureLocked' });
      return;
    }
    requestMove(state.player, seg, getCfg());
  }

  function onLeftMove(e) {
    if (e.pointerId !== leftPid) return;
    e.preventDefault();

    const state = getState();
    const cfg = getCfg();
    const { nx, ny } = pointerToNorm(padLeftEl, e);
    const seg = hitTestNorm(nx, ny);
    if (seg === lastLeftSeg) return;

    lastLeftSeg = seg;
    state.player.leftHeldSeg = seg;

    if (isPostureLocked(state.player)) return;
    requestMove(state.player, seg, cfg);
  }

  function onLeftUp(e) {
    if (e.pointerId !== leftPid) return;
    leftPid = null;
    lastLeftSeg = '1';
    applyLeftInput('1');
  }

  // Right pad (sword path — FIFO draw queue + immediate release lock)
  function onRightDown(e) {
    e.preventDefault();
    emitEvent?.({ type: 'userGesture' });
    const state = getState();
    const p = state.player;

    if (rightPid !== null || state.matchOver) return;
    if (isPostureLocked(p)) {
      emitEvent?.({ type: 'postureLocked' });
      return;
    }

    rightPid = e.pointerId;
    padRightEl.setPointerCapture(e.pointerId);

    p.buffer = [];
    rightTrailPts = [];
    const { nx, ny } = pointerToNorm(padRightEl, e);
    lastNorm = { x: nx, y: ny };
    rightTrailPts.push(`${(nx * 96).toFixed(1)},${(ny * 96).toFixed(1)}`);

    pushSegment(hitTestNorm(nx, ny), performance.now(), true);
  }

  function onRightMove(e) {
    if (e.pointerId !== rightPid) return;
    e.preventDefault();

    const state = getState();
    if (isPostureLocked(state.player)) return;

    const nowMs = performance.now();
    const { nx, ny } = pointerToNorm(padRightEl, e);

    if (lastNorm) {
      for (let i = 1; i <= INTERP_STEPS; i++) {
        const t = i / INTERP_STEPS;
        const ix = lastNorm.x + (nx - lastNorm.x) * t;
        const iy = lastNorm.y + (ny - lastNorm.y) * t;
        pushSegment(hitTestNorm(ix, iy), nowMs, false);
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
    p.heldSeg = null;

    if (cancelled || state.matchOver) {
      p.buffer = [];
      p.decayTimer = 0;
      if (p.stage === 'DRAWING') p.stage = 'IDLE';
      if (p.stage !== 'LOCKED') cancelToLower(p, cfg);
      return;
    }

    if (isPostureLocked(p)) {
      return;
    }

    if (p.buffer.length === 0) {
      p.decayTimer = 0;
      if (p.stage === 'DRAWING') p.stage = 'IDLE';
      cancelToLower(p, cfg);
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
    let seg = '1';
    if (keys.has('w') || keys.has('arrowup')) seg = '2';
    else if (keys.has('s') || keys.has('arrowdown')) seg = '4';
    else if (keys.has('a') || keys.has('arrowleft') || keys.has('q')) seg = '3';
    else if (keys.has('d') || keys.has('arrowright') || keys.has('e')) seg = '5';
    if (seg === lastLeftSeg) return;
    lastLeftSeg = seg;
    applyLeftInput(seg);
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
      lastLeftSeg = '1';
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
