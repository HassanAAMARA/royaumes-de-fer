/**
 * Renvoie `next` en réutilisant les sous-objets de `prev` identiques en valeur.
 * Les sélecteurs Zustand gardent ainsi des références stables entre deux patchs
 * (une Maison ou une armée immobile ne déclenche aucun rendu).
 */
export function structuralShare<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (typeof prev !== "object" || typeof next !== "object" || prev === null || next === null) return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;

  const prevRecord = prev as Record<string, unknown>;
  const nextRecord = next as Record<string, unknown>;
  const prevKeys = Object.keys(prevRecord);
  const nextKeys = Object.keys(nextRecord);
  let same = prevKeys.length === nextKeys.length;

  const result: Record<string, unknown> = Array.isArray(next) ? ([] as unknown as Record<string, unknown>) : {};
  for (const key of nextKeys) {
    const shared = structuralShare(prevRecord[key], nextRecord[key]);
    result[key] = shared;
    if (shared !== prevRecord[key]) same = false;
  }
  return same ? prev : (result as T);
}
