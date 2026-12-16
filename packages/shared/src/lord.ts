import { PACT_INFLUENCE_COST } from "./diplomacy";

export const LORD_TRAIT_IDS = ["strategist", "ruthless", "charismatic", "steward"] as const;
export type LordTraitId = (typeof LORD_TRAIT_IDS)[number];

/** Nombre exact de traits de caractère d'un Seigneur. */
export const LORD_TRAIT_COUNT = 2;
export const LORD_NAME_MIN = 2;
export const LORD_NAME_MAX = 24;

export interface LordTraitDefinition {
  id: LordTraitId;
  label: string;
  /** Effet chiffré, affiché tel quel dans l'interface. */
  effect: string;
  flavor: string;
}

export const LORD_TRAITS: Record<LordTraitId, LordTraitDefinition> = {
  strategist: {
    id: "strategist",
    label: "Fin Stratège",
    effect: "+15 % vitesse de déplacement des régiments",
    flavor: "Il connaît chaque gué et chaque col du royaume.",
  },
  ruthless: {
    id: "ruthless",
    label: "Impitoyable",
    effect: "+20 % dégâts lors des sièges de châteaux",
    flavor: "Aucune muraille ne l'a jamais fait reculer.",
  },
  charismatic: {
    id: "charismatic",
    label: "Charismatique",
    effect: "-30 % coût en Influence pour proposer un Pacte de Sang",
    flavor: "Les seigneurs rivaux boivent ses paroles.",
  },
  steward: {
    id: "steward",
    label: "Intendant",
    effect: "+15 % production de Vivres et d'Or",
    flavor: "Ses greniers ne sont jamais vides.",
  },
};

export const STRATEGIST_SPEED_BONUS = 0.15;
export const RUTHLESS_SIEGE_BONUS = 0.2;
export const CHARISMATIC_PACT_DISCOUNT = 0.3;
export const STEWARD_PRODUCTION_BONUS = 0.15;

/** Identité du Seigneur incarné par le joueur, stockée dans sa Maison. */
export interface LordProfile {
  name: string;
  traits: LordTraitId[];
}

type WithLord = { lord?: LordProfile } | null | undefined;

export function hasTrait(house: WithLord, trait: LordTraitId): boolean {
  return house?.lord?.traits?.includes(trait) ?? false;
}

export function armySpeedMultiplier(house: WithLord) {
  return hasTrait(house, "strategist") ? 1 + STRATEGIST_SPEED_BONUS : 1;
}

export function siegeDamageMultiplier(house: WithLord) {
  return hasTrait(house, "ruthless") ? 1 + RUTHLESS_SIEGE_BONUS : 1;
}

export function pactInfluenceCost(house: WithLord) {
  return hasTrait(house, "charismatic") ? Math.round(PACT_INFLUENCE_COST * (1 - CHARISMATIC_PACT_DISCOUNT)) : PACT_INFLUENCE_COST;
}

/* ------------------------------ Avatar du Seigneur ------------------------------ */

/** Vitesse de marche du Seigneur à pied (unités monde par seconde de jeu). */
export const HERO_SPEED = 8;
export const HERO_MAX_HP = 60;
/** Divise les dégâts reçus : armure de plates et garde rapprochée. */
export const HERO_DEFENSE = 2.5;
export const HERO_RANGE = 5;
/** Soldats ennemis abattus par tick (avant la défense de la cible). */
export const HERO_DAMAGE_PER_TICK = 1.2;
/** Points de vie de rempart sapés par tick quand le Seigneur mène l'assaut (un régiment d'infanterie en sape 10,5). */
export const HERO_SIEGE_DAMAGE_PER_TICK = 3.5;
export const HERO_REGEN_PER_TICK = 0.6;
/** Délai avant que l'Héritier ne reprenne l'épée (temps de jeu). */
export const HERO_RESPAWN_MS = 20_000;
/** Sans nouvelle consigne de déplacement direct, le Seigneur s'arrête (perte de connexion…). */
export const HERO_STEER_TIMEOUT_MS = 1_500;

export const LORD_AURA_RADIUS = 28;
export const LORD_AURA_ATTACK_BONUS = 0.1;

export const heroTargetId = (lordId: string) => `hero:${lordId}`;

const ROMAN: [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

function toRoman(value: number) {
  let n = Math.max(1, Math.min(39, Math.floor(value)));
  let out = "";
  for (const [step, glyph] of ROMAN) {
    while (n >= step) {
      out += glyph;
      n -= step;
    }
  }
  return out;
}

/** Le premier Seigneur porte son nom ; ses héritiers y ajoutent un numéro de règne. */
export function heroDisplayName(lordName: string, generation: number) {
  return generation <= 1 ? lordName : `${lordName} ${toRoman(generation)}`;
}
