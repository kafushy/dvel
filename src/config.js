// @dvel file=src/config.js rev=0.7.0 contract=config-v0.7 requires=none
// Tuning constants, wheel-graph adjacency, transition timing, decomposed stance math, and engine module manifest

export const MODULE_META = Object.freeze({
  file: 'src/config.js',
  rev: '0.7.0',
  contract: 'config-v0.7'
});

// Runtime verification manifest covering ONLY the 8 engine JS modules
export const EXPECTED_MODULES = Object.freeze({
  config: Object.freeze({ file: 'src/config.js', rev: '0.7.0', contract: 'config-v0.7' }),
  audio:  Object.freeze({ file: 'src/audio.js',  rev: '0.7.0', contract: 'audio-v0.7' }),
  combat: Object.freeze({ file: 'src/combat.js', rev: '0.7.0', contract: 'combat-v0.5' }),
  ai:     Object.freeze({ file: 'src/ai.js',     rev: '0.7.0', contract: 'ai-v0.7' }),
  input:  Object.freeze({ file: 'src/input.js',  rev: '0.7.0', contract: 'input-v0.7' }),
  scene:  Object.freeze({ file: 'src/scene.js',  rev: '0.7.0', contract: 'scene-v0.7' }),
  ui:     Object.freeze({ file: 'src/ui.js',     rev: '0.7.0', contract: 'ui-v0.7' }),
  main:   Object.freeze({ file: 'src/main.js',   rev: '0.7.0', contract: 'main-v0.7' })
});

export const DEFAULT_CFG = Object.freeze({
  maxHp: 20,
  maxStam: 20,
  maxQ: 5,
  stamRegen: 1.0,
  decaySec: 1.0,
  moveStepMs: 400,       // Universal stance step: 200ms current + 200ms goal
  drawStepMs: 200,       // Universal sword raise/draw/lower step: 100ms current + 100ms goal
  transitionSplit: 0.5,  // Logical midpoint flip ratio
  orbitSpeedDeg: 20,     // k = 20°/s slow, 40°/s fast (|deltaX| = 2)
  torqueRampMs: 400,     // Smooth orbit torque slew: 1.0 torque change in 400ms (2.5 units/s)
  playerOpacity: 0.42,
  defaultArena: 'pantheon',
  defaultPlayerModel: 'knight',
  defaultOppModel: 'knight',
  aiMode: 'cycle13',
  showArcs: true,
  showText: false,
  showPopups: false,
  showTel: false,
  juiceOn: true,
  sfxOn: true
});

export function createConfig(overrides = {}) {
  return { ...DEFAULT_CFG, ...overrides };
}

export const INNER_S = 0.34;
export const INTERP_STEPS = 16;
export const MUTUAL_WINDOW_SEC = 0.08;

// Wheel-graph adjacency (direct opposite jumps 24, 42, 35, 53 are impossible in sword paths)
export const ADJ = Object.freeze({
  '1': Object.freeze(['2', '3', '4', '5']),
  '2': Object.freeze(['1', '3', '5']),
  '3': Object.freeze(['1', '2', '4']),
  '4': Object.freeze(['1', '3', '5']),
  '5': Object.freeze(['1', '2', '4'])
});

export function isAdjacent(a, b) {
  return Boolean(ADJ[a] && ADJ[a].includes(b));
}

export const OPP_SEG = Object.freeze({
  '2': '4',
  '4': '2',
  '3': '5',
  '5': '3'
});

export function isOpposite(a, b) {
  return Boolean(a && b && OPP_SEG[a] === b);
}

export const ROW_Y = Object.freeze({
  '4': -1,
  '3': 0,
  '1': 0,
  '5': 0,
  '2': 1
});

// Screen-space lateral orbit torque coordinates (3 = -1 left, 1/2/4 = 0, 5 = +1 right)
export const STANCE_LAT_X = Object.freeze({
  '3': -1,
  '1': 0,
  '2': 0,
  '4': 0,
  '5': 1
});

export const STANCE_ORDER = Object.freeze(['1', '2', '3', '4', '5']);

// Canonical combat math: cost(q) = 1 + 2 * q
export function cost(q) {
  return 1 + 2 * q;
}

export function calcStats(q) {
  const speed = 0.5 + q / 4;
  return {
    q,
    baseDamage: 2 * q,
    speed,
    recovery: speed / 2,
    staminaCost: cost(q)
  };
}

// Affordable tail split: discards oldest prefix digits until cost(tail.length) <= stamina
export function splitAffordableTail(buffer, stamina) {
  if (!buffer || buffer.length === 0) {
    return { prefix: [], tail: [], cost: 0, q: 0 };
  }
  const copy = buffer.slice();
  const prefix = [];
  while (copy.length > 0 && cost(copy.length) > stamina) {
    prefix.push(copy.shift());
  }
  const q = copy.length;
  return {
    prefix,
    tail: copy,
    cost: q > 0 ? cost(q) : 0,
    q
  };
}

// Decomposed 5x5 Stance Modifiers:
// 1. Lateral Tracking/Evasion: ONLY 3 and 5 (1 vs 1 = 0)
export function lateralMod(attSt, defSt) {
  if ((attSt === '3' && defSt === '3') || (attSt === '5' && defSt === '5')) return 1;
  if ((attSt === '3' && defSt === '5') || (attSt === '5' && defSt === '3')) return -1;
  return 0;
}

// 2. Depth Stance Archetypes: 2 = Glass Cannon (+1 dealt / +1 received), 4 = Stone Wall (-1 dealt / -1 received)
export function depthAtkMod(attSt) {
  if (attSt === '2') return 1;
  if (attSt === '4') return -1;
  return 0;
}

export function depthDefMod(defSt) {
  if (defSt === '2') return 1;
  if (defSt === '4') return -1;
  return 0;
}

export function depthMod(attSt, defSt) {
  return depthAtkMod(attSt) + depthDefMod(defSt);
}

// Combined 5x5 modifier (attSt, defSt)
export function stanceMod(attSt, defSt) {
  return lateralMod(attSt, defSt) + depthMod(attSt, defSt);
}

// Naming-only motif taxonomy (no gameplay modifiers)
export function tagMotifs(stance, seq) {
  const tags = [];
  const q = seq ? seq.length : 0;
  if (q === 0) return tags;

  if (q === 1) tags.push('stab');
  else if (q === 2) tags.push('cut');
  else tags.push('slash');

  if (q >= 2) {
    const fy = ROW_Y[seq[0]];
    const ly = ROW_Y[seq[q - 1]];
    if (ly > fy) tags.push('rising');
    else if (ly < fy) tags.push('falling');
  }

  const has1 = seq.includes('1');
  const has2 = seq.includes('2');
  const has4 = seq.includes('4');
  const has3 = seq.includes('3');
  const has5 = seq.includes('5');

  if (has2 && !has4) tags.push('high');
  if (has4 && !has2) tags.push('low');

  if (q >= 2) {
    const allH = seq.every(s => s === '3' || s === '1' || s === '5');
    const allV = seq.every(s => s === '2' || s === '1' || s === '4');
    if (allH || allV) tags.push('straight');
  }

  if (has1) tags.push('mid');
  if (has2) tags.push('up');
  if (has4) tags.push('down');
  if (has3 || has5) tags.push('side');
  if (has3 && has5) tags.push('cross');

  if (stance === '2') tags.push('front');
  if (stance === '4') tags.push('back');
  if (seq.includes(stance)) tags.push('plus');
  if (OPP_SEG[stance] && seq.includes(OPP_SEG[stance])) tags.push('minus');
  if (new Set(seq).size < seq.length) tags.push('mult');

  return tags;
}

// All sparring pools strictly obey wheel-graph adjacency
export const AI_POOLS = Object.freeze({
  horizCheck: Object.freeze(['3', '5', '315', '513']),
  parryDrill54123: Object.freeze(['54123']),
  cycle13: Object.freeze([
    '1', '2', '3', '4', '5',
    '12', '31', '32', '43', '54', '25',
    '315', '513', '412', '214', '325', '543'
  ]),
  full15: Object.freeze([
    '3', '14', '315', '4125', '31541',
    '54123', '32145', '43125', '25134', '12543'
  ]),
  stanceParade: Object.freeze(['1', '2', '32', '43', '54'])
});
