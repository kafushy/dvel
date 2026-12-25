// @dvel file=src/ai.js rev=0.7.0 contract=ai-v0.7 requires=config-v0.7,combat-v0.5
// Sparring AI using the exact same 400ms movement & 200ms raise/draw/lower steppers as the player

import { AI_POOLS, STANCE_ORDER, calcStats, cost } from './config.js';
import { cancelToLower, commitBuffer, enqueueDraw, isDrawAnimating, requestMove } from './combat.js';

export const MODULE_META = Object.freeze({
  file: 'src/ai.js',
  rev: '0.7.0',
  contract: 'ai-v0.7'
});

export function createAI() {
  return {
    idx: 0,
    stanceIdx: 0,
    phase: 'hold', // 'hold' | 'drawWait'
    timer: 1.0,
    plan: []
  };
}

export function resetAI(ai, initialDelay = 1.0) {
  ai.idx = 0;
  ai.stanceIdx = 0;
  ai.phase = 'hold';
  ai.timer = initialDelay;
  ai.plan = [];
}

export function updateAI(ai, state, cfg, dt, emitEvent) {
  if (state.matchOver || cfg.aiMode === 'paused') return;

  const opp = state.opponent;
  if (opp.stage === 'LOCKED' || opp.stage === 'RECOVERING') {
    // Guard against interrupted drawWait so a stale plan is never committed after recovery
    if (ai.phase === 'drawWait') {
      ai.phase = 'hold';
      ai.plan = [];
      ai.timer = Math.max(ai.timer, 0.35);
    }
    return;
  }

  if (ai.phase === 'drawWait') {
    // If stage left DRAWING (e.g. interrupted before next tick), abandon stale plan cleanly
    if (opp.stage !== 'DRAWING') {
      ai.phase = 'hold';
      ai.plan = [];
      ai.timer = 0.35;
      return;
    }

    // Wait until every queued 200ms raise/draw step finishes (AI uses identical draw timing)
    if (!isDrawAnimating(opp)) {
      commitBuffer(state, opp, ai.plan, cfg, emitEvent);
      ai.phase = 'hold';
      ai.plan = [];

      if (cfg.aiMode === 'parryDrill54123' || cfg.aiMode === 'horizCheck') {
        requestMove(opp, '1', cfg);
        ai.timer = 1.35;
      } else {
        ai.stanceIdx = (ai.stanceIdx + 1) % STANCE_ORDER.length;
        requestMove(opp, STANCE_ORDER[ai.stanceIdx], cfg);
        ai.timer = cfg.aiMode === 'stanceParade' ? 1.55 : 1.05;
      }
    }
    return;
  }

  ai.timer -= dt;
  if (ai.timer > 0) return;

  const pool = AI_POOLS[cfg.aiMode] || AI_POOLS.cycle13;
  const seqStr = pool[ai.idx % pool.length];
  const stats = calcStats(seqStr.length);

  if (opp.stam < stats.staminaCost) {
    ai.timer = 0.35;
    return;
  }

  ai.idx += 1;
  ai.plan = seqStr.split('');
  opp.buffer = ai.plan.slice();
  opp.stage = 'DRAWING';

  // Ensure opponent lowers first or queues cleanly through the exact 200ms FIFO stepper
  cancelToLower(opp, cfg);
  for (const seg of ai.plan) {
    enqueueDraw(opp, seg, cfg, { maxQueued: cfg.maxQ + 4 });
  }
  ai.phase = 'drawWait';
}

// Force an exact literal sequence through the 200ms FIFO stepper (ensures AI stamina covers full move)
export function forceOpponentSequence(state, seqStr, stance, cfg, emitEvent) {
  const opp = state.opponent;
  const seq = seqStr.split('');
  const needed = cost(seq.length);
  if (opp.stam < needed) {
    opp.stam = Math.min(cfg.maxStam, needed);
  }
  opp.moveTrans = null;
  opp.moveQueue = [];
  opp.stance = stance;
  opp.leftHeldSeg = stance;
  opp.drawTrans = null;
  opp.drawQueue = [];
  opp.swordGuard = null;
  opp.queuedAttack = null;
  opp.recoverTimer = 0;
  opp.recoverDur = 0;
  opp.pendingSharedRec = 0;
  opp.stage = 'DRAWING';
  opp.buffer = seq.slice();

  for (const seg of seq) {
    enqueueDraw(opp, seg, cfg, { maxQueued: cfg.maxQ + 4 });
  }
  return commitBuffer(state, opp, seq, cfg, emitEvent);
}
