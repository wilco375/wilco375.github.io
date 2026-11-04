// Minimal pub/sub for cross-module signals.
const handlers = new Map();

export function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name).add(fn);
  return () => handlers.get(name).delete(fn);
}

export function emit(name, payload) {
  for (const fn of [...(handlers.get(name) || [])]) {
    try { fn(payload); } catch (e) { console.error(`[events] ${name}`, e); }
  }
}
