import { productionMultiplier } from "./castles";
import { UNREST_PRODUCTION_MALUS } from "./council";
import { OATHBREAKER_RECRUIT_SURCHARGE } from "./diplomacy";
import type { House } from "./houses";
import { hasTrait, STEWARD_PRODUCTION_BONUS } from "./lord";
import { BASE_PRODUCTION_PER_TICK, RESOURCE_IDS, RESOURCES, type ResourceAmounts } from "./resources";
import { WINTER_FOOD_MALUS, type Season } from "./seasons";
import { UNITS, type UnitType } from "./units";

/** Malus effectif sur les Vivres pour cette Maison (0.4 = -40 %). */
export function getWinterFoodMalus(house: House | null): number {
  const resilience = house?.bonus.kind === "winterResilience" ? house.bonus.percent / 100 : 0;
  return WINTER_FOOD_MALUS * (1 - resilience);
}

export interface ProductionOptions {
  /** Tension née d'une décision du Conseil Restreint. */
  unrest?: boolean;
}

/** Production par tick ; chaque château tenu au-delà du premier l'augmente, l'exil la réduit. */
export function getProductionPerTick(
  house: House | null,
  season: Season,
  castleCount = 1,
  { unrest = false }: ProductionOptions = {},
): ResourceAmounts {
  const production = { ...BASE_PRODUCTION_PER_TICK };
  const multiplier = productionMultiplier(castleCount) * (unrest ? 1 - UNREST_PRODUCTION_MALUS : 1);
  for (const id of RESOURCE_IDS) production[id] *= multiplier;

  if (house?.bonus.kind === "production") {
    production[house.bonus.resource] *= 1 + house.bonus.percent / 100;
  }
  if (hasTrait(house, "steward")) {
    production.food *= 1 + STEWARD_PRODUCTION_BONUS;
    production.gold *= 1 + STEWARD_PRODUCTION_BONUS;
  }
  if (season === "winter") {
    production.food *= 1 - getWinterFoodMalus(house);
  }
  return production;
}

/** Vivres consommés par tick ; un régiment entamé coûte au prorata de ses survivants. */
export function getUpkeepPerTick(armies: Iterable<{ unit: UnitType; count: number }>): number {
  let upkeep = 0;
  for (const army of armies) {
    const def = UNITS[army.unit];
    upkeep += def.upkeepPerTick * (army.count / def.size);
  }
  return upkeep;
}

export function addResources(a: ResourceAmounts, b: ResourceAmounts, times = 1): ResourceAmounts {
  const out = { ...a };
  for (const id of RESOURCE_IDS) out[id] += b[id] * times;
  return out;
}

export interface UnitCostOptions {
  oathbreaker?: boolean;
}

export function getUnitCost(
  unit: UnitType,
  house: House | null,
  { oathbreaker = false }: UnitCostOptions = {},
): Partial<ResourceAmounts> {
  let factor = 1;
  if (house?.bonus.kind === "unitCost" && house.bonus.unit === unit) factor *= 1 - house.bonus.percent / 100;
  if (oathbreaker) factor *= 1 + OATHBREAKER_RECRUIT_SURCHARGE;

  const cost: Partial<ResourceAmounts> = {};
  for (const id of RESOURCE_IDS) {
    const value = UNITS[unit].cost[id];
    if (value !== undefined) cost[id] = Math.ceil(value * factor);
  }
  return cost;
}

/** Libellé de la première ressource manquante, ou null si le coût est couvert. */
export function findMissingResource(resources: ResourceAmounts, cost: Partial<ResourceAmounts>): string | null {
  for (const id of RESOURCE_IDS) {
    const needed = cost[id] ?? 0;
    if (resources[id] < needed) return `${Math.ceil(needed - resources[id])} ${RESOURCES[id].label}`;
  }
  return null;
}

export function subtractCost(resources: ResourceAmounts, cost: Partial<ResourceAmounts>): ResourceAmounts {
  const out = { ...resources };
  for (const id of RESOURCE_IDS) out[id] -= cost[id] ?? 0;
  return out;
}
