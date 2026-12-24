// Fighter model registry (Three.js r128 global THREE.*, zero side effects on import)
import { MODEL_META as KNIGHT_META, createFighterModel as createKnight } from './knight.js';
import { MODEL_META as SAMURAI_META, createFighterModel as createSamurai } from './samurai.js';

export const MODELS = [
  {
    id: KNIGHT_META.id,
    label: KNIGHT_META.label,
    create: createKnight,
    pending: false
  },
  {
    id: SAMURAI_META.id,
    label: SAMURAI_META.label,
    create: createSamurai,
    pending: false
  }
];

export function listModels() {
  return MODELS.slice();
}

export function getModelEntry(id) {
  const match = MODELS.find(m => m.id === id && typeof m.create === 'function');
  if (match) return match;
  const fallback = MODELS.find(m => typeof m.create === 'function');
  if (id && id !== fallback?.id) {
    console.warn(`[DVEL] Model "${id}" is not loaded yet; falling back to "${fallback?.id}".`);
  }
  return fallback || null;
}
