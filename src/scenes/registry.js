// Arena registry (Three.js r128 global THREE.*, zero side effects on import)
import { ARENA_META as PANTHEON_META, createArena as createPantheon } from './pantheon.js';
import { ARENA_META as VISTA_META, createArena as createVista } from './vista.js';

export const ARENAS = [
  {
    id: PANTHEON_META.id,
    label: PANTHEON_META.label,
    create: createPantheon,
    pending: false
  },
  {
    id: VISTA_META.id,
    label: VISTA_META.label,
    create: createVista,
    pending: false
  }
];

export function listArenas() {
  return ARENAS.slice();
}

export function getArenaEntry(id) {
  const match = ARENAS.find(a => a.id === id && typeof a.create === 'function');
  if (match) return match;
  const fallback = ARENAS.find(a => typeof a.create === 'function');
  if (id && id !== fallback?.id) {
    console.warn(`[DVEL] Arena "${id}" is not loaded yet; falling back to "${fallback?.id}".`);
  }
  return fallback || null;
}
