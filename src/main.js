// @dvel file=src/main.js rev=0.7.0 contract=main-v0.7 requires=config@0.7.0,audio@0.7.0,combat@0.7.0,ai@0.7.0,input@0.7.0,scene@0.7.0,ui@0.7.0
// Entry point: connects engine modules, verifies EXPECTED_MODULES manifest on boot, and runs the duel loop

import { EXPECTED_MODULES, MODULE_META as CONFIG_META, createConfig } from './config.js';
import { MODULE_META as AUDIO_META, SoundFX } from './audio.js';
import { MODULE_META as COMBAT_META, createMatchState, stepCombat } from './combat.js';
import { MODULE_META as AI_META, createAI, forceOpponentSequence, resetAI, updateAI } from './ai.js';
import { MODULE_META as INPUT_META, createInputController } from './input.js';
import { MODULE_META as SCENE_META, createSceneController } from './scene.js';
import { MODULE_META as UI_META, createUIController } from './ui.js';

export const MODULE_META = Object.freeze({
  file: 'src/main.js',
  rev: '0.7.0',
  contract: 'main-v0.7'
});

function verifyEngineModules() {
  const loaded = {
    config: CONFIG_META,
    audio: AUDIO_META,
    combat: COMBAT_META,
    ai: AI_META,
    input: INPUT_META,
    scene: SCENE_META,
    ui: UI_META,
    main: MODULE_META
  };

  const keys = Object.keys(EXPECTED_MODULES);
  const mismatches = [];

  for (const key of keys) {
    const exp = EXPECTED_MODULES[key];
    const got = loaded[key];
    if (!got || got.file !== exp.file || got.rev !== exp.rev || got.contract !== exp.contract) {
      mismatches.push({ key, expected: exp, actual: got || null });
    }
  }

  if (mismatches.length > 0) {
    console.warn('[DVEL] Engine module version/contract mismatch detected:', mismatches);
  }

  return {
    ok: mismatches.length === 0,
    checked: keys.length - mismatches.length,
    total: keys.length,
    mismatches
  };
}

function boot() {
  const cfg = createConfig();
  const sfx = new SoundFX(() => cfg.sfxOn);
  let state = createMatchState(cfg);
  const ai = createAI();
  let hitstop = 0;

  let sceneCtrl = null;
  let inputCtrl = null;

  const ui = createUIController({
    onReset: resetDuel,
    onToggleSfx(next) {
      cfg.sfxOn = typeof next === 'boolean' ? next : !cfg.sfxOn;
      ui.setSfxActive(cfg.sfxOn);
      if (cfg.sfxOn) sfx.unlock();
    },
    onToggleTel(next) {
      cfg.showTel = typeof next === 'boolean' ? next : !cfg.showTel;
      ui.setTelVisible(cfg.showTel);
    },
    onTogglePopups(next) {
      cfg.showPopups = typeof next === 'boolean' ? next : !cfg.showPopups;
      ui.setPopupsEnabled(cfg.showPopups);
    },
    onArenaChange(id) {
      if (sceneCtrl?.setArena(id)) {
        cfg.defaultArena = id;
      }
    },
    onPlayerModelChange(id) {
      if (sceneCtrl?.setFighterModel('player', id)) {
        cfg.defaultPlayerModel = id;
        sceneCtrl.setPlayerOpacity(cfg.playerOpacity);
      }
    },
    onOppModelChange(id) {
      if (sceneCtrl?.setFighterModel('opponent', id)) {
        cfg.defaultOppModel = id;
      }
    },
    onAiMode(mode) {
      cfg.aiMode = mode;
      resetAI(ai, 0.35);
    },
    onToggleArcs(on) { cfg.showArcs = on; },
    onToggleText(on) { cfg.showText = on; },
    onToggleJuice(on) { cfg.juiceOn = on; },
    onMoveStepMs(ms) { cfg.moveStepMs = ms; },
    onDrawStepMs(ms) { cfg.drawStepMs = ms; },
    onOrbitSpeed(deg) { cfg.orbitSpeedDeg = deg; },
    onTorqueRampMs(ms) { cfg.torqueRampMs = ms; },
    onDecaySec(sec) { cfg.decaySec = sec; },
    onStamRegen(rate) { cfg.stamRegen = rate; },
    onPlayerOpacity(op) {
      cfg.playerOpacity = op;
      sceneCtrl?.setPlayerOpacity(op);
    },
    onForceSequence(seqStr, stance) {
      if (state.matchOver) resetDuel();
      sfx.unlock();
      forceOpponentSequence(state, seqStr, stance, cfg, emitEvent);
    },
    onSetPlayerStam(val) {
      state.player.stam = Math.max(0, Math.min(cfg.maxStam, val));
      ui.flashStamBar();
      ui.floatPop(`P STAM → ${state.player.stam.toFixed(1)}`, '#7dd3fc', 15, 52);
    },
    onRefillStam() {
      state.player.stam = cfg.maxStam;
      state.opponent.stam = cfg.maxStam;
      ui.flashStamRefund();
      ui.floatPop('STAMINA FULL', '#6ee7b7', 15, 52);
    }
  });

  const modReport = verifyEngineModules();
  ui.setModuleStatus(modReport);

  if (typeof THREE === 'undefined') {
    ui.showFallback('Three.js r128 failed to load from the CDN. Check your connection and reload.');
    return;
  }

  try {
    sceneCtrl = createSceneController(document.getElementById('sceneCanvas'), cfg);
  } catch (_) {
    ui.showFallback('WebGL could not be initialized on this browser or device.');
    return;
  }

  function emitEvent(ev) {
    switch (ev.type) {
      case 'userGesture':
        sfx.unlock();
        break;
      case 'segTick':
        sfx.tick();
        break;
      case 'moveFlip':
        if (ev.fighter?.isPlayer) sfx.moveStep?.();
        break;
      case 'drawFlip':
        if (ev.fighter?.isPlayer) sfx.drawStep?.(ev.kind);
        break;
      case 'phaseChange':
        break;
      case 'discard':
        sfx.discard();
        break;
      case 'postureLocked':
        sfx.buzz();
        ui.floatPop('POSTURE LOCKED', '#ff9b52', 15, 58);
        break;
      case 'bufferDecay':
        ui.floatPop('BUFFER CLEARED', '#94a3b8', 13, 59);
        break;
      case 'queued':
        sfx.tick();
        ui.floatPop(`QUEUED ${ev.seqStr}`, '#f5cc7a', 14, 58);
        break;
      case 'cancelLowStam':
        sfx.buzz();
        ui.flashPadErr('LOW STAMINA · CANCEL');
        ui.flashStamBar();
        break;
      case 'commit':
        if (ev.fighter.isPlayer) {
          sfx.whoosh(ev.seq.length);
          if (ev.droppedPrefix.length > 0) {
            ui.floatPop(`TAIL ${ev.seqStr} (CUT ${ev.droppedPrefix.join('')})`, '#7dd3fc', 14, 56);
          }
        }
        break;
      case 'perfectParry':
        sfx.perfectParryChime();
        if (cfg.juiceOn) {
          hitstop = 0.115;
          sceneCtrl.addImpulse(0.18, 4.5);
        }
        sceneCtrl.spawnClashBurst(0xf5cc7a, 30, 2.7);
        sceneCtrl.spawnClashBurst(0x4cc9f0, 18, 2.0);
        if (ev.mutual || ev.defender?.isPlayer || ev.attacker?.isPlayer) {
          ui.flashStamRefund();
        }
        ui.floatPop(
          ev.mutual
            ? `MUTUAL PARRY · +${ev.refund.toFixed(1)}⚡`
            : `PERFECT PARRY · +${ev.refund.toFixed(1)}⚡`,
          '#f5cc7a',
          21,
          34
        );
        break;
      case 'hit': {
        sfx.thud(ev.q);
        if (cfg.juiceOn) {
          hitstop = Math.max(hitstop, 0.045);
          sceneCtrl.addImpulse(ev.q >= 4 ? 0.14 : 0.06, ev.q >= 4 ? 3.0 : 0);
        }
        sceneCtrl.spawnHitBurst(ev.defender.isPlayer, 0xe63946, 16 + ev.q * 3, 1.6);
        const tagStr = ev.tags.length ? ` · ${ev.tags.join(' ')}` : '';
        const stanceDelta = (ev.lMod || 0) + (ev.dMod || 0);
        ui.floatPop(
          `-${ev.damage}${tagStr}`,
          stanceDelta > 0 ? '#ff9b52' : '#ff6b57',
          21 + Math.min(5, ev.q),
          ev.defender.isPlayer ? 47 : 31
        );
        break;
      }
      case 'blocked': {
        sfx.clang();
        if (cfg.juiceOn) hitstop = Math.max(hitstop, 0.07);
        sceneCtrl.spawnClashBurst(0xf5cc7a, 14, 1.4);
        const tagStr = ev.tags.length ? ` · ${ev.tags.join(' ')}` : '';
        ui.floatPop(`-0${tagStr}`, '#4cc9f0', 20, ev.defender.isPlayer ? 47 : 31);
        break;
      }
      case 'matchEnd':
        sfx.gong();
        ui.showMatchEnd(ev.winner === 'player', ev.stats);
        break;
      default:
        break;
    }
  }

  function resetDuel() {
    state = createMatchState(cfg);
    resetAI(ai, 1.0);
    hitstop = 0;
    inputCtrl?.reset();
    sceneCtrl?.resetVfx();
    ui.hideMatchEnd();
  }

  inputCtrl = createInputController({
    padLeftEl: document.getElementById('padLeft'),
    padRightEl: document.getElementById('padRight'),
    getState: () => state,
    getCfg: () => cfg,
    emitEvent
  });

  ui.syncControls(cfg);
  ui.setStageSelectors(cfg.defaultArena, cfg.defaultPlayerModel, cfg.defaultOppModel);

  let prevMs = performance.now();
  function animate(nowMs) {
    requestAnimationFrame(animate);
    const dt = Math.min(Math.max((nowMs - prevMs) / 1000, 0.001), 0.05);
    prevMs = nowMs;
    const nowSec = nowMs / 1000;

    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
    } else if (!state.matchOver) {
      inputCtrl.tickInputDecay(dt);
      stepCombat(state, cfg, dt, emitEvent);
      updateAI(ai, state, cfg, dt, emitEvent);
    }

    sceneCtrl.render(state, cfg, dt, nowSec);
    ui.sync(state, cfg, inputCtrl.getSnapshot(), sceneCtrl.getTelemetry(), nowMs);
  }

  requestAnimationFrame(animate);
}

boot();
