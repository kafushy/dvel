// Pure headless combat rules engine (zero DOM / Three.js dependencies)
import {
  MUTUAL_WINDOW_SEC,
  STANCE_LAT_X,
  calcStats,
  splitAffordableTail,
  stanceMod
} from './config.js';

const DEG2RAD = Math.PI / 180;

export function createFighter(isPlayer, cfg) {
  return {
    isPlayer,
    hp: cfg.maxHp,
    stam: cfg.maxStam,
    desiredStance: '1',
    stance: '1',
    stage: 'IDLE', // IDLE | DRAWING | LOCKED | RECOVERING
    swordGuard: null, // null when lowered / untouched (no idle parry on 1)
    heldGuard: null,  // currently pressed wedge segment while thumb is down
    buffer: [],       // rolling 1..5 segment string array
    decayTimer: 0,    // reset-on-input inactivity countdown (seconds)
    activeAttack: null, // { seq, seqStr, stance, stats, stamBefore, stamSpent }
    queuedAttack: null, // { seq, seqStr } evaluated at end of RECOVERING
    lockTimer: 0,
    recoverTimer: 0,
    recoverDur: 0,
    pendingSharedRec: 0,
    hitFlash: 0,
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

// Entering LOCKED immediately zeroes that fighter's orbit torque contribution
export function getFighterTorqueX(f) {
  if (f.stage === 'LOCKED') return 0;
  return STANCE_LAT_X[f.stance] ?? 0;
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

// Evaluate affordable tail at commit time (also called when queued attack fires)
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

  if (q === 0) {
    // Insufficient stamina (< 3): cancel cleanly, 0 stamina spent, sword lowers to null
    f.buffer = [];
    f.decayTimer = 0;
    if (f.stage !== 'LOCKED') {
      f.swordGuard = f.heldGuard !== null ? f.heldGuard : null;
      if (f.stage === 'DRAWING' && f.heldGuard === null) f.stage = 'IDLE';
    }
    emitEvent?.({ type: 'cancelLowStam', fighter: f, rawBuffer: raw.join('') });
    return false;
  }

  const stats = calcStats(q);
  const stamBefore = f.stam;
  const stanceForAttack = options.stanceOverride ?? f.stance;

  f.stam = Math.max(0, f.stam - spent);
  f.stance = stanceForAttack;
  f.activeAttack = {
    seq: tail.slice(),
    seqStr: tail.join(''),
    stance: stanceForAttack,
    stats,
    stamBefore,
    stamSpent: spent
  };
  f.stage = 'LOCKED';
  f.swordGuard = tail[tail.length - 1];
  f.lockTimer = stats.speed;
  f.buffer = [];
  f.decayTimer = 0;

  // Refresh torque snapshot immediately on entering LOCKED
  state.xP = getFighterTorqueX(state.player);
  state.xE = getFighterTorqueX(state.opponent);
  state.orbitDeltaX = state.xP - state.xE;
  state.orbitOmegaDeg = cfg.orbitSpeedDeg * state.orbitDeltaX;
  state.orbitOmegaRad = state.orbitOmegaDeg * DEG2RAD;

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

// Store raw buffer during RECOVERING; affordable tail is evaluated when recovery ends
export function queueBuffer(f, bufferArr, emitEvent) {
  if (!bufferArr || bufferArr.length === 0) return false;
  f.queuedAttack = {
    seq: bufferArr.slice(),
    seqStr: bufferArr.join('')
  };
  f.buffer = [];
  f.decayTimer = 0;
  emitEvent?.({ type: 'queued', fighter: f, seqStr: f.queuedAttack.seqStr });
  return true;
}

function enterRecovery(f, duration) {
  f.activeAttack = null;
  f.stage = 'RECOVERING';
  f.recoverTimer = duration;
  f.recoverDur = duration;
  f.pendingSharedRec = 0;
  f.swordGuard = f.heldGuard !== null ? f.heldGuard : null;
}

export function resolveConnection(state, att, def, cfg, emitEvent) {
  const atk = att.activeAttack;
  if (!atk) return;
  const atkEnd = atk.seq[atk.seq.length - 1];
  const defLocked = def.stage === 'LOCKED' && def.activeAttack !== null;

  // 1. Perfect Parry: defender is LOCKED on exact same committed screen-space order
  if (defLocked && def.activeAttack.seqStr === atk.seqStr) {
    const mutual = Math.abs(def.lockTimer) <= MUTUAL_WINDOW_SEC;
    const defAtk = def.activeAttack;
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

    if (mutual) {
      state.player.perfParries += 1;
    } else if (def.isPlayer) {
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

    enterRecovery(def, rec);
    enterRecovery(att, rec);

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

  // 2. Standard 5x5 posture matrix + active -1 Parry (never on idle null guard)
  const sMod = stanceMod(atk.stance, def.stance);
  const pMod = (def.swordGuard !== null && def.swordGuard === atkEnd) ? -1 : 0;
  const finalDmg = Math.max(0, atk.stats.baseDamage + sMod + pMod);

  const tags = [];
  if (sMod === 1) {
    tags.push('TRACK +1');
    att.tracks += 1;
  } else if (sMod === -1) {
    tags.push('EVADE -1');
    def.evades += 1;
  }
  if (pMod === -1) {
    tags.push('PARRY -1');
    def.parries += 1;
  }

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
    sMod,
    pMod,
    tags
  });

  // 3. Shared speed / 2 recovery; routine hits do NOT cancel defender's LOCKED swing
  const rec = atk.stats.recovery;
  enterRecovery(att, rec);

  if (def.stage === 'LOCKED') {
    def.pendingSharedRec = Math.max(def.pendingSharedRec, rec);
  } else {
    const nextRec = Math.max(def.recoverTimer, rec);
    def.stage = 'RECOVERING';
    def.recoverTimer = nextRec;
    def.recoverDur = Math.max(def.recoverDur, nextRec);
    def.swordGuard = def.heldGuard !== null ? def.heldGuard : null;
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
    commitBuffer(state, f, qa.seq, cfg, emitEvent, { stanceOverride: f.stance, fromQueue: true });
    return;
  }

  if (f.isPlayer && (f.heldGuard !== null || f.buffer.length > 0)) {
    f.stage = 'DRAWING';
    f.swordGuard = f.heldGuard !== null ? f.heldGuard : f.buffer[f.buffer.length - 1];
  } else {
    f.swordGuard = null;
  }
}

export function stepCombat(state, cfg, dt, emitEvent) {
  const fighters = [state.player, state.opponent];

  for (const f of fighters) {
    f.stam = Math.min(cfg.maxStam, f.stam + cfg.stamRegen * dt);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
    if (!isPostureLocked(f)) {
      f.stance = f.desiredStance;
    }
    if (f.stage === 'LOCKED') {
      f.lockTimer -= dt;
    } else if (f.stage === 'RECOVERING') {
      f.recoverTimer -= dt;
      if (f.recoverTimer <= 0) {
        finishRecovery(state, f, cfg, emitEvent);
      }
    }
  }

  // Resolve connections ordered by earliest arrival so mutual swings resolve cleanly
  const ready = fighters
    .filter(f => f.stage === 'LOCKED' && f.activeAttack !== null && f.lockTimer <= 0)
    .sort((a, b) => a.lockTimer - b.lockTimer);

  for (const att of ready) {
    if (att.stage !== 'LOCKED' || !att.activeAttack) continue;
    const def = att.isPlayer ? state.opponent : state.player;
    resolveConnection(state, att, def, cfg, emitEvent);
  }

  updateOrbit(state, cfg, dt);
}
