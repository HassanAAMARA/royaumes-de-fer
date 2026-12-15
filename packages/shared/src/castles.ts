import { UNITS, type UnitType } from "./units";

/** Points de vie d'un château (garnison + remparts). */
export const CASTLE_MAX_HP = 1200;
/** Emprise des remparts et des tours d'angle depuis le centre du château. */
export const CASTLE_RADIUS = 21;
/** Réparations par tick lorsqu'aucun ennemi n'assiège le château. */
export const CASTLE_REGEN_PER_TICK = 4;
/** Dégâts aux remparts par tick = effectif × siège × SIEGE_RATE. */
export const SIEGE_RATE = 0.35;
/** Soldats abattus par tick par la garnison, sur chaque régiment assiégeant (château intact). */
export const CASTLE_DEFENSE_PER_TICK = 0.2;
/** Un château conquis repart avec cette fraction de ses points de vie. */
export const CAPTURE_HP_RATIO = 0.35;
/** Chaque château au-delà du premier ajoute cette part de la production de base. */
export const CONQUEST_PRODUCTION_BONUS = 0.5;
/** Production d'un héritier en exil, sans château. */
export const EXILE_PRODUCTION_FACTOR = 0.5;
/** Part des ressources conservée par l'héritier quand son seigneur tombe. */
export const HEIR_RESOURCE_RATIO = 0.5;

export const castleTargetId = (castleId: string) => `castle:${castleId}`;

/** Distance (au centre du château) à partir de laquelle un régiment peut saper les remparts. */
export function siegeRange(unit: UnitType) {
  return CASTLE_RADIUS + UNITS[unit].range;
}

export function productionMultiplier(castleCount: number) {
  return castleCount <= 0 ? EXILE_PRODUCTION_FACTOR : 1 + CONQUEST_PRODUCTION_BONUS * (castleCount - 1);
}
