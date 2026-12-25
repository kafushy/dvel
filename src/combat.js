// @dvel file=src/combat.js rev=0.7.0 contract=combat-v0.5 requires=config-v0.7
// Pure headless combat rules engine:
// - Universal 50/50 transition steppers (400ms move, 200ms raise/draw/lower)
// - Asymmetric buffering: movement overwrite-if-non-opposite / queue-if-opposite; FIFO draw queue
// - Sequential release commit: remainingMove (clear moveQueue) -> remainingDraw -> speed
// - Continuous smoothed orbit torque slew (torqueRampMs) into & out of LOCKED
// - Decomposed lateral (3/5 only, 1 vs 1 = 0) + depth (2: +1/+1, 4: -1/-1) modifiers

import {
  MUTUAL_WINDOW_SEC,
  STANCE_LAT_X,
  calcStats,
  depthAtkMod,
  depthDefMod,
  isOpposite,
  lateralMod,
  splitAffordableTail
} from './config.js';

export const MODULE_META = Object.freeze({
  file: 'src/combat.js',
  rev: '0.7.0',
  contract: 'combat-v0.5'
});

const DEG2RAD = Math.PI / 180;

export function createFighter(isPlayer, cfg) {
  return {
    isPlayer,
    hp: cfg.maxHp,
    stam: cfg.maxStam,
    stance: '1',         // Logical stance (flips at 50% midpoint of moveTrans)
    leftHeldSeg: '1',    // Desired stance from left pad / AI when unlocked
    torqueX: 0,          // Continuous smoothed lateral orbit torque (-1..+1)
    moveTrans: null,     // { from, to, elapsedMs, durMs, flipped }
    moveQueue: [],       // Pending destination stance strings
    swordGuard: null,    // Logical guard (flips at 50% midpoint of drawTrans; null = lowered)
    heldSeg: null,       // Wedge physically held by right thumb (null if lifted)
    drawTrans: null,     // { from, to, elapsedMs, durMs, flipped, kind: 'raise'|'draw'|'lower' }
    drawQueue: [],       // FIFO queue of { to, kind }
    stage: 'IDLE',       // IDLE | DRAWING | LOCKED | RECOVERING
    buffer: [],          // Rolling 1..5 segment string array
    decayTimer: 0,       // Paused during input activity and draw transitions
    activeAttack: null,  // { seq, seqStr, stance, stats, stamBefore, stamSpent, phase }
    queuedAttack: null,  // { seq, seqStr } evaluated at end of RECOVERING
    lockTimer: 0,
    recoverTimer: 0,
    recoverDur: 0,
    pendingSharedRec: 0,
    hitFlash: 0,
    moveFlipCue: 0,
    drawFlipCue: 0,
    perfParries: 0,
    parries: 0,
    evades: 0,
    tracks: 0
  };
}

export function createMatchState(cfg) {
  return {
    player: createFighter(true, cfg),
    opponent: createFighter(false, cfg),
    matchOver: false,
    winner: null,
    orbitAngle: 0,
    orbitDeltaX: 0,
    orbitOmegaDeg: 0,
    orbitOmegaRad: 0,
    xP: 0,
    xE: 0,
    lastCommitInfo: {
      rawBuffer: '',
      droppedPrefix: '',
      tail: '',
      cost: 0,
      canceled: false,
      fromQueue: false
    },
    lastRefundInfo: null
  };
}

export function isPostureLocked(f) {
  return f.stage === 'LOCKED' || f.queuedAttack !== null;
}

export function isDrawAnimating(f) {
  return f.drawTrans !== null || f.drawQueue.length > 0;
}

function getFighterTargetTorqueX(f) {
  if (f.stage === 'LOCKED' && f.activeAttack && f.activeAttack.phase !== 'moveFinish') {
    return 0;
  }
  if (f.moveTrans) {
    const t = Math.min(1, Math.max(0, f.moveTrans.elapsedMs / Math.max(1, f.moveTrans.durMs)));
    const xFrom = STANCE_LAT_X[f.moveTrans.from] ?? 0;
    const xTo = STANCE_LAT_X[f.moveTrans.to] ?? 0;
    return xFrom + (xTo - xFrom) * t;
  }
  return STANCE_LAT_X[f.stance] ?? 0;
}

function stepFighterTorque(f, cfg, dt) {
  const targetX = getFighterTargetTorqueX(f);
  const rampSec = Math.max(0.02, (cfg.torqueRampMs ?? 400) / 1000);
  const maxStep = dt / rampSec;
  const diff = targetX - f.torqueX;
  if (Math.abs(diff) <= maxStep) {
    f.torqueX = targetX;
  } else {
    f.torqueX += Math.sign(diff) * maxStep;
  }
}

// Continuous smoothed per-fighter lateral orbit torque
export function getFighterTorqueX(f) {
  return typeof f.torqueX === 'number' ? f.torqueX : (STANCE_LAT_X[f.stance] ?? 0);
}

export function updateOrbit(state, cfg, dt) {
  const xP = getFighterTorqueX(state.player);
  const xE = getFighterTorqueX(state.opponent);
  const deltaX = xP - xE;
  const omegaDeg = cfg.orbitSpeedDeg * deltaX;
  const omegaRad = omegaDeg * DEG2RAD;

  state.xP = xP;
  state.xE = xE;
  state.orbitDeltaX = deltaX;
  state.orbitOmegaDeg = omegaDeg;
  state.orbitOmegaRad = omegaRad;
  state.orbitAngle += omegaRad * dt;
}

function classifyDrawKind(from, to) {
  if (from === null && to !== null) return 'raise';
  if (from !== null && to === null) return 'lower';
  return 'draw';
}

function startMoveStep(f, from, to, cfg) {
  f.moveTrans = {
    from,
    to,
    elapsedMs: 0,
    durMs: Math.max(20, cfg.moveStepMs),
    flipped: false
  };
}

function startDrawStep(f, from, to, cfg, kindOverride) {
  f.drawTrans = {
    from,
    to,
    elapsedMs: 0,
    durMs: Math.max(20, cfg.drawStepMs),
    flipped: false,
    kind: kindOverride || classifyDrawKind(from, to)
  };
}

// Left-pad movement policy:
// - matches active goal -> clear pending
// - NOT opposite active goal -> overwrite pending queue with [dest]
// - IS opposite active goal (2<->4, 3<->5) -> queue normally behind pending
export function requestMove(f, dest, cfg, options = {}) {
  if (!dest) return false;
  if (!options.force && isPostureLocked(f)) return false;

  if (!f.moveTrans) {
    if (dest === f.stance) {
      f.moveQueue = [];
      return false;
    }
    startMoveStep(f, f.stance, dest, cfg);
    return true;
  }

  const activeGoal = f.moveTrans.to;
  if (dest === activeGoal) {
    f.moveQueue = [];
    return true;
  }

  if (!isOpposite(dest, activeGoal)) {
    f.moveQueue = [dest];
    return true;
  }

  const last = f.moveQueue.length > 0 ? f.moveQueue[f.moveQueue.length - 1] : null;
  if (last !== dest) {
    f.moveQueue.push(dest);
  }
  return true;
}

// Right-pad FIFO draw queue (handles raise null->seg, draw segA->segB, lower seg->null)
export function enqueueDraw(f, dest, cfg, options = {}) {
  if (!f.drawTrans) {
    if (dest === f.swordGuard) return false;
    startDrawStep(f, f.swordGuard, dest, cfg, classifyDrawKind(f.swordGuard, dest));
    return true;
  }

  const tailDest = f.drawQueue.length > 0 ? f.drawQueue[f.drawQueue.length - 1].to : f.drawTrans.to;
  if (dest === tailDest) return false;

  // Preserve active raise/lower; cap queued steps generously to avoid runaway backlog during frantic scribbles
  const maxQueued = options.maxQueued ?? cfg.maxQ + 2;
  if (dest !== null && f.drawQueue.length >= maxQueued) {
    const dropIdx = f.drawQueue.findIndex(item => item.kind === 'draw');
    if (dropIdx >= 0) f.drawQueue.splice(dropIdx, 1);
  }

  f.drawQueue.push({ to: dest, kind: classifyDrawKind(tailDest, dest) });
  return true;
}

// Cancel pending unstarted draws and smoothly lower sword to null over 200ms
export function cancelToLower(f, cfg) {
  f.drawQueue = [];
  if (!f.drawTrans) {
    if (f.swordGuard !== null) {
      startDrawStep(f, f.swordGuard, null, cfg, 'lower');
    }
    return;
  }
  if (f.drawTrans.to !== null) {
    f.drawQueue.push({ to: null, kind: 'lower' });
  }
}

function advanceAttackPhase(state, f, cfg, emitEvent) {
  const atk = f.activeAttack;
  if (!atk) return;

  if (atk.phase === 'moveFinish') {
    if (f.moveTrans) return;
    atk.stance = f.stance;
    if (isDrawAnimating(f)) {
      atk.phase = 'drawFinish';
    } else {
      enterStrikePhase(f);
    }
    refreshOrbitSnapshot(state, cfg);
    emitEvent?.({ type: 'phaseChange', fighter: f, phase: atk.phase });
    return;
  }

  if (atk.phase === 'drawFinish') {
    if (isDrawAnimating(f)) return;
    enterStrikePhase(f);
    emitEvent?.({ type: 'phaseChange', fighter: f, phase: atk.phase });
  }
}

function enterStrikePhase(f) {
  const atk = f.activeAttack;
  if (!atk) return;
  atk.phase = 'strike';
  atk.stance = f.stance;
  f.swordGuard = atk.seq[atk.seq.length - 1];
  f.lockTimer = atk.stats.speed;
}

function refreshOrbitSnapshot(state, cfg) {
  state.xP = getFighterTorqueX(state.player);
  state.xE = getFighterTorqueX(state.opponent);
  state.orbitDeltaX = state.xP - state.xE;
  state.orbitOmegaDeg = cfg.orbitSpeedDeg * state.orbitDeltaX;
  state.orbitOmegaRad = state.orbitOmegaDeg * DEG2RAD;
}

// Immediate lock on release: evaluate affordable tail & deduct stamina immediately,
// clear moveQueue (finish active moveTrans), then run remainingDraw, then speed = 0.5 + q / 4.
export function commitBuffer(state, f, bufferArr, cfg, emitEvent, options = {}) {
  const raw = bufferArr ? bufferArr.slice() : [];
  if (raw.length === 0) return false;

  const { prefix, tail, cost: spent, q } = splitAffordableTail(raw, f.stam);

  if (f.isPlayer) {
    state.lastCommitInfo = {
      rawBuffer: raw.join(''),
      droppedPrefix: prefix.join(''),
      tail: tail.join(''),
      cost: spent,
      canceled: q === 0,
      fromQueue: Boolean(options.fromQueue)
    };
  }

  f.buffer = [];
  f.decayTimer = 0;
  f.heldSeg = null;

  if (q === 0) {
    // Insufficient stamina (< 3): cancel cleanly, 0 stamina spent, 200ms lower to null
    cancelToLower(f, cfg);
    if (f.stage === 'DRAWING') f.stage = 'IDLE';
    emitEvent?.({ type: 'cancelLowStam', fighter: f, rawBuffer: raw.join('') });
    return false;
  }

  const stats = calcStats(q);
  const stamBefore = f.stam;

  f.stam = Math.max(0, f.stam - spent);
  f.moveQueue = []; // Clear pending moves; active moveTrans (if any) finishes to its goal stance

  // Ensure a stale trailing lower step is never left at the end of a committed draw queue
  while (f.drawQueue.length > 0 && f.drawQueue[f.drawQueue.length - 1].to === null) {
    f.drawQueue.pop();
  }
  const finalSeg = tail[tail.length - 1];
  const lastTarget =
    f.drawQueue.length > 0
      ? f.drawQueue[f.drawQueue.length - 1].to
      : (f.drawTrans ? f.drawTrans.to : f.swordGuard);
  if (lastTarget !== finalSeg) {
    enqueueDraw(f, finalSeg, cfg, { maxQueued: cfg.maxQ + 4 });
  }

  f.activeAttack = {
    seq: tail.slice(),
    seqStr: tail.join(''),
    stance: f.moveTrans ? f.moveTrans.to : f.stance,
    stats,
    stamBefore,
    stamSpent: spent,
    phase: 'moveFinish'
  };
  f.stage = 'LOCKED';
  f.lockTimer = stats.speed;

  // Immediately skip moveFinish / drawFinish if already settled
  advanceAttackPhase(state, f, cfg, emitEvent);
  refreshOrbitSnapshot(state, cfg);

  emitEvent?.({
    type: 'commit',
    fighter: f,
    seq: tail,
    seqStr: tail.join(''),
    droppedPrefix: prefix,
    cost: spent,
    stamBefore,
    stamAfter: f.stam,
    fromQueue: Boolean(options.fromQueue)
  });

  return true;
}

// Store raw buffer during RECOVERING; immediately freezes movement & evaluates tail when recovery ends
export function queueBuffer(f, bufferArr, emitEvent) {
  if (!bufferArr || bufferArr.length === 0) return false;
  f.queuedAttack = { seq: bufferArr.slice(), seqStr: bufferArr.join('') };
  f.buffer = [];
  f.decayTimer = 0;
  f.heldSeg = null;
  f.moveQueue = []; // Freeze posture on active moveTrans goal (or current stance)
  emitEvent?.({ type: 'queued', fighter: f, seqStr: f.queuedAttack.seqStr });
  return true;
}

function enterRecovery(f, duration, cfg) {
  const finalDur = Math.max(duration, f.pendingSharedRec || 0);
  f.activeAttack = null;
  f.stage = 'RECOVERING';
  f.recoverTimer = finalDur;
  f.recoverDur = finalDur;
  f.pendingSharedRec = 0;
  if (f.heldSeg === null) {
    cancelToLower(f, cfg);
  }
}

export function resolveConnection(state, att, def, cfg, emitEvent) {
  const atk = att.activeAttack;
  if (!atk) return;
  const atkEnd = atk.seq[atk.seq.length - 1];
  const defLocked = def.stage === 'LOCKED' && def.activeAttack !== null;

  // 1. Perfect Parry: defender is LOCKED on exact same committed screen-space order
  if (defLocked && def.activeAttack.seqStr === atk.seqStr) {
    const defAtk = def.activeAttack;
    const mutual = defAtk.phase === 'strike' && Math.abs(def.lockTimer) <= MUTUAL_WINDOW_SEC;
    const defRefund = defAtk.stamSpent * 0.5;
    const attRefund = atk.stamSpent * 0.5;
    const rec = Math.max(atk.stats.recovery, defAtk.stats.recovery);

    const defBeforeRefund = def.stam;
    def.stam = Math.min(cfg.maxStam, def.stam + defRefund);

    let attBeforeRefund = att.stam;
    if (mutual) {
      attBeforeRefund = att.stam;
      att.stam = Math.min(cfg.maxStam, att.stam + attRefund);
    }

    if (mutual || def.isPlayer) {
      state.player.perfParries += 1;
    }

    const trackedFighter = def.isPlayer ? def : (mutual ? state.player : def);
    const trackedBefore = trackedFighter === def ? defBeforeRefund : attBeforeRefund;
    const trackedRefund = trackedFighter === def ? defRefund : attRefund;
    state.lastRefundInfo = {
      who: mutual ? 'BOTH' : (def.isPlayer ? 'YOU' : 'RIVAL'),
      seqStr: atk.seqStr,
      beforeRefund: trackedBefore,
      refund: trackedRefund,
      afterRefund: trackedFighter.stam,
      mutual
    };

    enterRecovery(def, rec, cfg);
    enterRecovery(att, rec, cfg);

    emitEvent?.({
      type: 'perfectParry',
      attacker: att,
      defender: def,
      seqStr: atk.seqStr,
      mutual,
      refund: defRefund,
      defBeforeRefund,
      defAfterRefund: def.stam,
      attRefund: mutual ? attRefund : 0,
      recovery: rec
    });
    return;
  }

  // 2. Decomposed damage math:
  //    finalDamage = max(0, 2q + lateralMod(3/5 only) + depthMod(2:+1/+1, 4:-1/-1) + parryMod)
  const lMod = lateralMod(atk.stance, def.stance);
  const dAtk = depthAtkMod(atk.stance);
  const dDef = depthDefMod(def.stance);
  const pMod = (def.swordGuard !== null && def.swordGuard === atkEnd) ? -1 : 0;
  const finalDmg = Math.max(0, atk.stats.baseDamage + lMod + dAtk + dDef + pMod);

  const tags = [];
  if (lMod === 1) { tags.push('TRACK +1'); att.tracks += 1; }
  else if (lMod === -1) { tags.push('EVADE -1'); def.evades += 1; }
  if (dAtk === 1) tags.push('FRONT +1');
  else if (dAtk === -1) tags.push('BACK -1');
  if (dDef === 1) tags.push('OPEN +1');
  else if (dDef === -1) tags.push('WALL -1');
  if (pMod === -1) { tags.push('PARRY -1'); def.parries += 1; }

  if (finalDmg > 0) {
    def.hp = Math.max(0, def.hp - finalDmg);
    def.hitFlash = 0.24;
  }

  emitEvent?.({
    type: finalDmg > 0 ? 'hit' : 'blocked',
    attacker: att,
    defender: def,
    damage: finalDmg,
    q: atk.stats.q,
    lMod,
    dMod: dAtk + dDef,
    pMod,
    tags
  });

  // 3. Shared speed / 2 recovery; routine hits do NOT cancel defender's LOCKED swing
  const rec = atk.stats.recovery;
  enterRecovery(att, rec, cfg);

  if (def.stage === 'LOCKED') {
    def.pendingSharedRec = Math.max(def.pendingSharedRec, rec);
  } else {
    const nextRec = Math.max(def.recoverTimer, rec);
    def.stage = 'RECOVERING';
    def.recoverTimer = nextRec;
    def.recoverDur = Math.max(def.recoverDur, nextRec);
    if (def.heldSeg === null && !isDrawAnimating(def)) {
      cancelToLower(def, cfg);
    }
  }

  if (def.hp <= 0 && !state.matchOver) {
    state.matchOver = true;
    state.winner = att.isPlayer ? 'player' : 'opponent';
    emitEvent?.({
      type: 'matchEnd',
      winner: state.winner,
      stats: {
        perfParries: state.player.perfParries,
        parries: state.player.parries,
        evades: state.player.evades,
        tracks: state.player.tracks
      }
    });
  }
}

function finishRecovery(state, f, cfg, emitEvent) {
  const carryShared = f.pendingSharedRec;
  f.pendingSharedRec = 0;

  if (carryShared > 0) {
    f.recoverTimer = carryShared;
    f.recoverDur = carryShared;
    return;
  }

  f.stage = 'IDLE';
  f.recoverTimer = 0;
  f.recoverDur = 0;

  if (f.queuedAttack) {
    const qa = f.queuedAttack;
    f.queuedAttack = null;
    commitBuffer(state, f, qa.seq, cfg, emitEvent, { fromQueue: true });
    return;
  }

  if (f.isPlayer && (f.heldSeg !== null || f.buffer.length > 0)) {
    f.stage = 'DRAWING';
  } else if (f.heldSeg === null && f.swordGuard !== null && !isDrawAnimating(f)) {
    cancelToLower(f, cfg);
  }

  // Resume desired held stance (e.g., returning to '1' if left thumb lifted during lock)
  if (f.isPlayer && f.leftHeldSeg && f.leftHeldSeg !== f.stance && !f.moveTrans) {
    requestMove(f, f.leftHeldSeg, cfg);
  }
}

function tickMoveTransition(f, cfg, dtMs, emitEvent) {
  const mt = f.moveTrans;
  if (!mt) return;

  mt.elapsedMs += dtMs;
  const midpoint = mt.durMs * cfg.transitionSplit;
  if (!mt.flipped && mt.elapsedMs >= midpoint) {
    mt.flipped = true;
    f.stance = mt.to;
    f.moveFlipCue = 0.22;
    emitEvent?.({ type: 'moveFlip', fighter: f, from: mt.from, to: mt.to });
  }

  if (mt.elapsedMs >= mt.durMs) {
    f.stance = mt.to;
    f.moveTrans = null;
    if (f.stage !== 'LOCKED' && f.queuedAttack === null && f.moveQueue.length > 0) {
      const nextSt = f.moveQueue.shift();
      if (nextSt && nextSt !== f.stance) {
        startMoveStep(f, f.stance, nextSt, cfg);
      }
    }
  }
}

function tickDrawTransition(f, cfg, dtMs, emitEvent) {
  const dt = f.drawTrans;
  if (!dt) return;

  dt.elapsedMs += dtMs;
  const midpoint = dt.durMs * cfg.transitionSplit;
  if (!dt.flipped && dt.elapsedMs >= midpoint) {
    dt.flipped = true;
    f.swordGuard = dt.to;
    f.drawFlipCue = 0.16;
    emitEvent?.({ type: 'drawFlip', fighter: f, from: dt.from, to: dt.to, kind: dt.kind });
  }

  if (dt.elapsedMs >= dt.durMs) {
    f.swordGuard = dt.to;
    f.drawTrans = null;
    if (f.drawQueue.length > 0) {
      const nextItem = f.drawQueue.shift();
      if (nextItem.to !== f.swordGuard) {
        startDrawStep(f, f.swordGuard, nextItem.to, cfg, nextItem.kind);
      }
    }
  }
}

export function stepCombat(state, cfg, dt, emitEvent) {
  const dtMs = dt * 1000;
  const fighters = [state.player, state.opponent];

  for (const f of fighters) {
    f.stam = Math.min(cfg.maxStam, f.stam + cfg.stamRegen * dt);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
    if (f.moveFlipCue > 0) f.moveFlipCue = Math.max(0, f.moveFlipCue - dt);
    if (f.drawFlipCue > 0) f.drawFlipCue = Math.max(0, f.drawFlipCue - dt);

    // Advance universal 400ms / 200ms steppers
    tickMoveTransition(f, cfg, dtMs, emitEvent);
    tickDrawTransition(f, cfg, dtMs, emitEvent);

    if (f.stage === 'LOCKED' && f.activeAttack) {
      advanceAttackPhase(state, f, cfg, emitEvent);
      if (f.activeAttack.phase === 'strike') {
        f.lockTimer -= dt;
      }
    } else if (f.stage === 'RECOVERING') {
      f.recoverTimer -= dt;
      if (f.recoverTimer <= 0) {
        finishRecovery(state, f, cfg, emitEvent);
      }
    } else if (
      f.stage === 'IDLE' &&
      !isPostureLocked(f) &&
      f.isPlayer &&
      !f.moveTrans &&
      f.moveQueue.length === 0
    ) {
      if (f.leftHeldSeg && f.leftHeldSeg !== f.stance) {
        requestMove(f, f.leftHeldSeg, cfg);
      }
    }
  }

  // Resolve strike connections ordered by earliest arrival
  const ready = fighters
    .filter(
      f =>
        f.stage === 'LOCKED' &&
        f.activeAttack !== null &&
        f.activeAttack.phase === 'strike' &&
        f.lockTimer <= 0
    )
    .sort((a, b) => a.lockTimer - b.lockTimer);

  for (const att of ready) {
    if (att.stage !== 'LOCKED' || !att.activeAttack || att.activeAttack.phase !== 'strike') continue;
    const def = att.isPlayer ? state.opponent : state.player;
    resolveConnection(state, att, def, cfg, emitEvent);
  }

  // Smoothly slew per-fighter orbit torque toward target before integrating orbitAngle
  stepFighterTorque(state.player, cfg, dt);
  stepFighterTorque(state.opponent, cfg, dt);
  updateOrbit(state, cfg, dt);
}
