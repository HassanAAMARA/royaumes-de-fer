import type { ResourceAmounts } from "./resources";

export const UNIT_TYPES = ["infantry", "archer", "cavalry"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export interface UnitDefinition {
  id: UnitType;
  label: string;
  /** Coût de recrutement d'un régiment complet. */
  cost: Partial<ResourceAmounts>;
  /** Nombre de soldats d'un régiment complet. */
  size: number;
  /** Puissance offensive par soldat. */
  attack: number;
  defense: number;
  /** Vitesse en unités monde par seconde de jeu. */
  speed: number;
  /** Portée d'engagement en unités monde. */
  range: number;
  /** Vivres consommés par tick pour un régiment complet. */
  upkeepPerTick: number;
  /** Efficacité contre les remparts (1 = infanterie). */
  siege: number;
}

export const UNITS: Record<UnitType, UnitDefinition> = {
  infantry: {
    id: "infantry",
    label: "Infanterie",
    cost: { gold: 20, food: 15, steel: 5 },
    size: 30,
    attack: 1,
    defense: 1.3,
    speed: 6,
    range: 8,
    upkeepPerTick: 0.2,
    siege: 1,
  },
  archer: {
    id: "archer",
    label: "Archers",
    cost: { gold: 25, food: 10, steel: 3 },
    size: 24,
    attack: 1.3,
    defense: 0.7,
    speed: 6,
    range: 22,
    upkeepPerTick: 1 / 6,
    siege: 0.6,
  },
  cavalry: {
    id: "cavalry",
    label: "Cavalerie",
    cost: { gold: 60, food: 30, steel: 15 },
    size: 12,
    attack: 3,
    defense: 1.6,
    speed: 11,
    range: 8,
    upkeepPerTick: 0.3,
    siege: 0.5,
  },
};

export const MAX_ARMIES_PER_LORD = 10;
