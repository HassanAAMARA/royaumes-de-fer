/**
 * Fin de partie : améliorations du château (Remparts, Forge, Renforts), phase d'Assaut Final et reliques du Seigneur.
 * Règles pures et constantes ; la logique vit dans `WorldSim`.
 */
import { CASTLE_DEFENSE_PER_TICK, CASTLE_MAX_HP, CASTLE_REGEN_PER_TICK } from "./castles";
import { MAX_ESCORT_ARMIES } from "./escort";
import type { ResourceAmounts } from "./resources";
import { UNITS, type UnitType } from "./units";

/* ------------------------- Améliorations du château ------------------------- */

export const UPGRADE_IDS = ["walls", "forge", "barracks"] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
export type UpgradeLevels = Record<UpgradeId, number>;

export const UPGRADE_MAX_LEVEL = 3;
export const NO_UPGRADES: UpgradeLevels = { walls: 0, forge: 0, barracks: 0 };

export interface UpgradeSpec {
  label: string;
  /** Effet d'un niveau, affiché tel quel. */
  effect: string;
  /** Coût du niveau 1, 2 puis 3. */
  costs: readonly Partial<ResourceAmounts>[];
}

/** Chaque niveau de Remparts : +25 % de PV, +3 PV réparés par tick, riposte de la garnison +50 %. */
export const WALLS_HP_BONUS = 0.25;
export const WALLS_REGEN_BONUS = 3;
export const WALLS_DEFENSE_BONUS = 0.5;
/** Chaque niveau de Forge : +10 % d'attaque pour tous les régiments de la Maison. */
export const FORGE_ATTACK_BONUS = 0.1;
/** Chaque niveau de Renforts : −15 % sur le prix des renforts. */
export const BARRACKS_DISCOUNT = 0.15;

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  walls: {
    label: "Remparts",
    effect: "+25 % PV des châteaux, réparations plus rapides, garnison plus meurtrière",
    costs: [
      { gold: 300, steel: 100 },
      { gold: 600, steel: 200 },
      { gold: 1000, steel: 350 },
    ],
  },
  forge: {
    label: "Forge",
    effect: "+10 % d'attaque pour tous vos régiments",
    costs: [
      { gold: 400, steel: 100 },
      { gold: 800, steel: 200 },
      { gold: 1200, steel: 350 },
    ],
  },
  barracks: {
    label: "Renforts",
    effect: "−15 % sur le prix des renforts (bouton du régiment sélectionné)",
    costs: [
      { gold: 250, steel: 50 },
      { gold: 500, steel: 100 },
      { gold: 800, steel: 180 },
    ],
  },
};

export const isUpgradeId = (value: unknown): value is UpgradeId => UPGRADE_IDS.includes(value as UpgradeId);

/** Coût du prochain niveau, null si l'amélioration est au maximum. */
export function upgradeCost(id: UpgradeId, level: number): Partial<ResourceAmounts> | null {
  return level >= UPGRADE_MAX_LEVEL ? null : UPGRADES[id].costs[level];
}

export function castleMaxHp(wallsLevel: number) {
  return CASTLE_MAX_HP * (1 + WALLS_HP_BONUS * wallsLevel);
}

export function castleRegenPerTick(wallsLevel: number) {
  return CASTLE_REGEN_PER_TICK + WALLS_REGEN_BONUS * wallsLevel;
}

export function castleDefensePerTick(wallsLevel: number) {
  return CASTLE_DEFENSE_PER_TICK * (1 + WALLS_DEFENSE_BONUS * wallsLevel);
}

/** Renforts immédiats : un régiment entamé est complété, plus cher qu'une levée (prix de l'urgence). */
export const REINFORCE_COST_FACTOR = 4;

/** Or et Vivres pour compléter `count` soldats sur `size` ; vide si le régiment est déjà complet. */
export function reinforceCost(unit: UnitType, count: number, barracksLevel: number): Partial<ResourceAmounts> {
  const def = UNITS[unit];
  const missing = Math.max(0, def.size - count) / def.size;
  if (missing < 1e-3) return {};
  const factor = missing * REINFORCE_COST_FACTOR * (1 - BARRACKS_DISCOUNT * barracksLevel);
  return { gold: Math.ceil((def.cost.gold ?? 0) * factor), food: Math.ceil((def.cost.food ?? 0) * factor) };
}

/* ------------------------------ Assaut Final ------------------------------ */

/** À 25 min de jeu, la guerre de tranchées cesse : sièges plus durs, entretien doublé, vagues IA sans plafond. */
export const SUDDEN_DEATH_MS = 25 * 60_000;
/** Le compte à rebours s'affiche dans les 5 dernières minutes. */
export const SUDDEN_DEATH_WARNING_MS = 5 * 60_000;
export const SUDDEN_DEATH_SIEGE_BONUS = 0.5;
export const SUDDEN_DEATH_UPKEEP_FACTOR = 2;
/** Les offensives IA reviennent plus vite pendant l'Assaut Final. */
export const SUDDEN_DEATH_AI_COOLDOWN_MS = 60_000;

export const isSuddenDeath = (gameTimeMs: number) => gameTimeMs >= SUDDEN_DEATH_MS;

export function upkeepMultiplier(gameTimeMs: number) {
  return isSuddenDeath(gameTimeMs) ? SUDDEN_DEATH_UPKEEP_FACTOR : 1;
}

/* ------------------------------ Reliques ------------------------------ */

export const RELIC_IDS = ["blackIronBlade", "warHorn", "northCloak"] as const;
export type RelicId = (typeof RELIC_IDS)[number];
export type RelicSource = "treasure" | "duel";

export interface RelicSpec {
  label: string;
  effect: string;
}

export const RELICS: Record<RelicId, RelicSpec> = {
  blackIronBlade: { label: "Lame de Fer-Noir", effect: "+15 % de dégâts sur les trois coups du combo" },
  warHorn: { label: "Cor de Guerre", effect: "+1 régiment dans la suite du Seigneur" },
  northCloak: { label: "Cape du Nord", effect: "−20 % de dégâts reçus par le Seigneur" },
};

export const BLACK_IRON_COMBO_BONUS = 0.15;
export const NORTH_CLOAK_DAMAGE_REDUCTION = 0.2;

export const isRelicId = (value: unknown): value is RelicId => RELIC_IDS.includes(value as RelicId);

export function hasRelic(lord: { relics: readonly string[] } | null | undefined, relic: RelicId) {
  return lord?.relics.includes(relic) ?? false;
}

/** Taille maximale de la suite du Seigneur (le Cor de Guerre ajoute une place). */
export function maxEscortArmies(lord: { relics: readonly string[] } | null | undefined) {
  return MAX_ESCORT_ARMIES + (hasRelic(lord, "warHorn") ? 1 : 0);
}
