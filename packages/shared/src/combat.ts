/* ------------------------- Combat d'action du Seigneur (vue incarnée) ------------------------- */

/** Ordres de combat envoyés par le joueur en vue incarnée. */
export const HERO_ACTIONS = ["light", "heavy", "execute", "dodge", "guard", "guardEnd", "dash"] as const;
export type HeroActionId = (typeof HERO_ACTIONS)[number];

/** Frappes résolues par la simulation (light1-3 : combo ; brute et smash : coups du Warrok). */
export const STRIKE_KINDS = ["light1", "light2", "light3", "heavy", "execute", "dash", "brute", "smash"] as const;
export type StrikeKind = (typeof STRIKE_KINDS)[number];

/**
 * Posture affichée de l'avatar (synchronisée) : frappe en cours, esquive, garde, parade réussie,
 * coup encaissé ou étourdissement. "" = libre.
 */
export type HeroPose = StrikeKind | "dodge" | "guard" | "parry" | "hit" | "stagger" | "stun" | "";

export interface StrikeSpec {
  /** Délai entre l'ordre et l'impact (armé du coup). */
  windupMs: number;
  /** Durée totale du mouvement : aucune autre frappe avant la fin (sauf enchaînement du combo). */
  durationMs: number;
  /** Portée depuis le Seigneur jusqu'au bord de la cible. */
  range: number;
  /** Demi-angle du cône frappé, en radians (π = tout autour). */
  halfAngle: number;
  /** Soldats abattus par régiment touché, avant leur défense. */
  soldiers: number;
  /** Points de vie retirés à un Seigneur touché. */
  heroDamage: number;
  /** Recul infligé aux cibles (unités monde). */
  knockback: number;
  staminaCost: number;
  /** Ignore la défense des régiments et brise la garde d'un Seigneur. */
  breaksGuard: boolean;
  crit: boolean;
}

export const STRIKES: Record<StrikeKind, StrikeSpec> = {
  light1: { windupMs: 140, durationMs: 420, range: 4.2, halfAngle: 1.1, soldiers: 1.1, heroDamage: 4, knockback: 0.6, staminaCost: 0, breaksGuard: false, crit: false },
  light2: { windupMs: 110, durationMs: 360, range: 4.2, halfAngle: 1.1, soldiers: 1.1, heroDamage: 4, knockback: 0.6, staminaCost: 0, breaksGuard: false, crit: false },
  light3: { windupMs: 200, durationMs: 560, range: 4.8, halfAngle: 0.7, soldiers: 1.65, heroDamage: 6, knockback: 2.5, staminaCost: 0, breaksGuard: false, crit: true },
  heavy: { windupMs: 480, durationMs: 950, range: 6.5, halfAngle: 1.05, soldiers: 3, heroDamage: 10, knockback: 3, staminaCost: 30, breaksGuard: true, crit: true },
  execute: { windupMs: 340, durationMs: 800, range: 3.5, halfAngle: Math.PI, soldiers: 0, heroDamage: 0, knockback: 2, staminaCost: 0, breaksGuard: true, crit: true },
  dash: { windupMs: 0, durationMs: 300, range: 4.5, halfAngle: Math.PI, soldiers: 1.6, heroDamage: 5, knockback: 2.2, staminaCost: 20, breaksGuard: false, crit: false },
  brute: { windupMs: 550, durationMs: 1100, range: 4.6, halfAngle: 1, soldiers: 1.5, heroDamage: 6, knockback: 1.5, staminaCost: 0, breaksGuard: false, crit: false },
  smash: { windupMs: 950, durationMs: 1600, range: 5.5, halfAngle: 1.2, soldiers: 2.5, heroDamage: 11, knockback: 3, staminaCost: 0, breaksGuard: true, crit: false },
};

/** Après une frappe légère, délai pour enchaîner la suivante du combo. */
export const COMBO_WINDOW_MS = 700;
/** Une frappe légère peut interrompre la fin de la précédente (passé l'impact) pour enchaîner. */
export const COMBO_CANCEL_RATIO = 0.6;
/** Bonus de la frappe finale du combo (+50 %). */
export const COMBO_FINISHER_BONUS = 1.5;

export const STAMINA_MAX = 100;
export const STAMINA_REGEN_PER_S = 32;
/** Délai sans effort avant que l'endurance ne remonte. */
export const STAMINA_REGEN_DELAY_MS = 700;

export const DODGE_COST = 25;
export const DODGE_COOLDOWN_MS = 2_500;
export const DODGE_DISTANCE = 7;
export const DODGE_DURATION_MS = 260;
export const DODGE_INVULNERABLE_MS = 380;

export const DASH_COOLDOWN_MS = 4_000;
export const DASH_MAX_DISTANCE = 22;
export const DASH_SPEED = 34;
/** Le Seigneur s'arrête à cette distance du centre de sa cible (bord d'un régiment). */
export const DASH_STOP_SHORT = 2.5;

/** Une frappe reçue dans cette fenêtre après la mise en garde est une parade parfaite. */
export const PERFECT_PARRY_MS = 400;
export const GUARD_DAMAGE_REDUCTION = 0.7;
export const GUARD_BLOCK_STAMINA = 10;
export const GUARD_SPEED_FACTOR = 0.45;
export const PARRY_STUN_MS = 1_500;
export const GUARD_BREAK_STUN_MS = 700;

/** Pendant une frappe, le Seigneur ralentit (ancrage au sol). */
export const STRIKE_SPEED_FACTOR = 0.35;
/** Le coup automatique passif ne reprend qu'après ce délai sans action de combat. */
export const PASSIVE_ATTACK_DELAY_MS = 1_500;

export const EXECUTE_THRESHOLD = 0.25;
export const EXECUTE_RANGE = 12;
export const EXECUTE_HEAL_RATIO = 0.15;
export const EXECUTE_COOLDOWN_MS = 5_000;
export const EXECUTE_INSPIRE_RADIUS = 30;
export const EXECUTE_INSPIRE_MS = 10_000;
export const EXECUTE_INSPIRE_BONUS = 0.2;

/** Rayon de frappe d'un régiment vu par une lame (bord de la formation). */
export const ARMY_STRIKE_RADIUS = 3.2;
export const HERO_STRIKE_RADIUS = 0.8;

/** Durées des postures affichées sans frappe (réaction, parade). */
export const HIT_REACT_MS = 450;
export const PARRY_POSE_MS = 600;

/** Déplacement scripté : esquive, charge éclair ou bond de l'exécution. */
export interface DashPlan {
  dx: number;
  dz: number;
  distance: number;
  durationMs: number;
}

/** Ruée vers (tx, tz), arrêtée `stopShort` avant la cible et plafonnée à `maxDistance`. */
export function planDash(x: number, z: number, tx: number, tz: number, stopShort: number, maxDistance: number, speed: number): DashPlan | null {
  const ddx = tx - x;
  const ddz = tz - z;
  const length = Math.hypot(ddx, ddz);
  if (length < 1e-3) return null;
  const distance = Math.min(maxDistance, Math.max(0, length - stopShort));
  return { dx: ddx / length, dz: ddz / length, distance, durationMs: (distance / speed) * 1000 };
}

/** La cible (centre tx, tz, rayon) est-elle dans le cône frappé depuis (x, z) orienté `heading` ? */
export function inStrikeCone(x: number, z: number, heading: number, tx: number, tz: number, radius: number, spec: Pick<StrikeSpec, "range" | "halfAngle">): boolean {
  const dx = tx - x;
  const dz = tz - z;
  const distance = Math.hypot(dx, dz);
  if (distance - radius > spec.range) return false;
  if (spec.halfAngle >= Math.PI || distance <= radius) return true;
  const angle = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - heading), Math.cos(Math.atan2(dx, dz) - heading)));
  // Une cible large déborde dans le cône même si son centre en sort un peu.
  return angle <= spec.halfAngle + Math.atan2(radius, distance);
}

/** Frappe légère suivante : la troisième (estocade) seulement après deux coups réussis. */
export function nextComboStep(previous: number, landed: boolean, withinWindow: boolean): 1 | 2 | 3 {
  if (!withinWindow || !landed || previous >= 3) return 1;
  return (previous + 1) as 2 | 3;
}
