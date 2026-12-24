// Sparring AI routines including Horizontal Check and 54123 Parry Drill
import { AI_POOLS, STANCE_ORDER, calcStats, cost } from './config.js';
import { commitBuffer } from './combat.js';

export function createAI() {
  return {
    idx: 0,
    stanceIdx: 0,
    phase: 'hold', // 'hold' | 'draw'
    timer: 1.0,
    plan: [],
    drawIdx: 0
  };
}

export function resetAI(ai, initialDelay = 1.0) {
  ai.idx = 0;
  ai.stanceIdx = 0;
  ai.phase = 'hold';
  ai.timer = initialDelay;
  ai.plan = [];
  ai.drawIdx = 0;
}

export function updateAI(ai, state, cfg, dt, emitEvent) {
  if (state.matchOver || cfg.aiMode === 'paused') return;

  const opp = state.opponent;
  if (opp.stage === 'LOCKED' || opp.stage === 'RECOVERING') return;

  ai.timer -= dt;
  if (ai.timer > 0) return;

  if (ai.phase === 'hold') {
    const pool = AI_POOLS[cfg.aiMode] || AI_POOLS.cycle13;
    const seqStr = pool[ai.idx % pool.length];
    const stats = calcStats(seqStr.length);

    if (opp.stam < stats.staminaCost) {
      ai.timer = 0.4;
      return;
    }

    ai.idx += 1;
    ai.plan = seqStr.split('');
    ai.drawIdx = 0;
    opp.buffer = [];
    opp.stage = 'DRAWING';
    ai.phase = 'draw';
    ai.timer = 0.08;
    return;
  }

  // Drawing step-by-step telegraph before locking
  if (ai.drawIdx < ai.plan.length) {
    const seg = ai.plan[ai.drawIdx];
    ai.drawIdx += 1;
    opp.buffer.push(seg);
    opp.swordGuard = seg;
    opp.decayTimer = cfg.decaySec;

    if (cfg.aiMode === 'parryDrill54123' || cfg.aiMode === 'horizCheck') {
      ai.timer = 0.46;
    } else {
      ai.timer = 0.38;
    }
    return;
  }

  // Commit literal planned sequence
  commitBuffer(state, opp, ai.plan, cfg, emitEvent, { stanceOverride: opp.stance });
  ai.phase = 'hold';

  if (cfg.aiMode === 'parryDrill54123') {
    opp.desiredStance = '1';
    ai.timer = 1.55;
  } else if (cfg.aiMode === 'horizCheck') {
    opp.desiredStance = '1';
    ai.timer = 1.55;
  } else {
    ai.stanceIdx = (ai.stanceIdx + 1) % STANCE_ORDER.length;
    opp.desiredStance = STANCE_ORDER[ai.stanceIdx];
    ai.timer = cfg.aiMode === 'stanceParade' ? 1.85 : 1.3;
  }
}

// Force an exact literal sequence (ensures opponent stamina covers the full move)
export function forceOpponentSequence(state, seqStr, stance, cfg, emitEvent) {
  const opp = state.opponent;
  const seq = seqStr.split('');
  const needed = cost(seq.length);
  if (opp.stam < needed) {
    opp.stam = Math.min(cfg.maxStam, needed);
  }
  opp.desiredStance = stance;
  opp.stance = stance;
  opp.queuedAttack = null;
  opp.recoverTimer = 0;
  opp.recoverDur = 0;
  opp.pendingSharedRec = 0;
  return commitBuffer(state, opp, seq, cfg, emitEvent, { stanceOverride: stance });
}
