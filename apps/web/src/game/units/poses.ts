import {
  DODGE_DURATION_MS,
  GUARD_BREAK_STUN_MS,
  HIT_REACT_MS,
  type HeroPose,
  PARRY_POSE_MS,
  PARRY_STUN_MS,
  STRIKE_KINDS,
  STRIKES,
  type StrikeKind,
} from "@realms/shared";

/** Charge éclair vue chez un autre joueur : la durée exacte de sa ruée n'est pas synchronisée. */
const REMOTE_DASH_MS = 600;

export const isStrike = (pose: HeroPose): pose is StrikeKind => STRIKE_KINDS.includes(pose as StrikeKind);

/** Durée d'affichage d'une posture reçue du serveur (« guard » dure tant que la garde est levée). */
export function poseDuration(pose: HeroPose): number {
  if (pose === "dash") return REMOTE_DASH_MS;
  if (isStrike(pose)) return STRIKES[pose].durationMs;
  switch (pose) {
    case "dodge":
      return DODGE_DURATION_MS + 120;
    case "parry":
      return PARRY_POSE_MS;
    case "hit":
      return HIT_REACT_MS;
    case "stagger":
      return GUARD_BREAK_STUN_MS;
    case "stun":
      return PARRY_STUN_MS;
    default:
      return 0;
  }
}

/** Postures d'une même famille : l'écho serveur d'une frappe déjà jouée localement ne la rejoue pas. */
export function samePoseFamily(a: HeroPose, b: HeroPose) {
  return a === b || (isStrike(a) && isStrike(b));
}

/**
 * Éclat de l'armure quand le Seigneur est frappé : rouge sous un coup franc, acier bleuté en garde,
 * blanc éclatant pour une parade parfaite.
 */
export const HIT_FLASH = {
  hit: { r: 1.6, g: 0.25, b: 0.15 },
  blocked: { r: 0.6, g: 0.75, b: 1.1 },
  parry: { r: 2.2, g: 2.1, b: 1.8 },
};
export const HIT_FLASH_MS = 170;
