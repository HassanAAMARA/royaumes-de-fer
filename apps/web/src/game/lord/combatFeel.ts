import type { HeroPose, WorldEvent } from "@realms/shared";

/* ------------------------- Sensations d'impact du combat d'action ------------------------- */

export type CombatEvent = Extract<WorldEvent, { type: "heroStrike" | "heroParry" }>;

const listeners = new Set<(event: CombatEvent) => void>();

/** Frappes et parades reçues du serveur : effets, chiffres de dégâts, réactions des régiments. */
export function onCombatEvent(listener: (event: CombatEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitCombatEvent(event: CombatEvent) {
  for (const listener of listeners) listener(event);
}

/** Pendant le micro-arrêt, les animations tournent presque au ralenti (pas tout à fait figées : l'œil le lit mieux). */
const HITSTOP_SCALE = 0.04;
let hitstopUntil = 0;

export function hitstop(ms: number) {
  hitstopUntil = Math.max(hitstopUntil, performance.now() + ms);
}

/** Facteur de vitesse des animations des Seigneurs (micro-arrêt d'impact). */
export function animationScale(now = performance.now()) {
  return now < hitstopUntil ? HITSTOP_SCALE : 1;
}

const shake = { until: 0, durationMs: 1, strength: 0 };

/** Secousse de la caméra incarnée : `strength` en mètres, amortie sur `ms`. */
export function shakeCamera(strength: number, ms: number) {
  const now = performance.now();
  const remaining = now < shake.until ? shake.strength * ((shake.until - now) / shake.durationMs) : 0;
  if (strength < remaining) return;
  Object.assign(shake, { until: now + ms, durationMs: ms, strength });
}

/** Décalage de la caméra à cet instant (bruit de sinus décorrélés, amorti au carré). */
export function cameraShakeOffset(out: { x: number; y: number; z: number }, now = performance.now()) {
  if (now >= shake.until) {
    out.x = out.y = out.z = 0;
    return out;
  }
  const fade = (shake.until - now) / shake.durationMs;
  const amplitude = shake.strength * fade * fade;
  const t = now / 1000;
  out.x = amplitude * Math.sin(t * 71 + 1.3) * Math.cos(t * 23);
  out.y = amplitude * Math.sin(t * 83 + 0.4) * 0.8;
  out.z = amplitude * Math.cos(t * 67 + 2.1) * Math.sin(t * 29);
  return out;
}

/** Recharges vues par le joueur (performance.now) et dernier manque d'endurance, pour l'interface. */
export const combatUi = { dodgeReadyAt: 0, dashReadyAt: 0, executeReadyAt: 0, staminaWarnAt: 0 };

/**
 * Posture jouée par notre Seigneur dès l'ordre du joueur, sans attendre l'aller-retour serveur.
 * Le modèle l'enchaîne aussitôt ; l'écho synchronisé de la même posture est ensuite ignoré.
 */
export const localPose = { pose: "" as HeroPose, seq: 0, at: 0, durationMs: 0 };

export function playLocalPose(pose: HeroPose, durationMs: number) {
  localPose.pose = pose;
  localPose.seq++;
  localPose.at = performance.now();
  localPose.durationMs = durationMs;
}
