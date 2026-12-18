import { SEAT_IDS } from "../houses";
import { MAP_PLAYABLE_RADIUS, SEATS } from "../map";
import { getNavGrid } from "../terrain/navigation";
import { forestBlocks } from "../terrain/trees";
import type { SoldierDisc } from "../formation";

/** Pas maximal entre deux tests de praticabilité : une rivière étroite ne peut pas être sautée. */
const SUBSTEP = 0.75;
/** Emprise des remparts (repère local du château, châtelet vers +Z) : 16 pas de demi-côté, tours d'angle comprises. */
const CASTLE_WALL_HALF = 16;
const CASTLE_FOOTPRINT_HALF = 18.6;
const CASTLE_TOWER_REACH = 4.4;

export interface SteerResult {
  x: number;
  z: number;
  moved: boolean;
}

/** Vrai si (x, z) touche les murailles ou les tours d'un château (`margin` élargit l'emprise). */
export function insideCastleWalls(x: number, z: number, margin = 0) {
  return SEAT_IDS.some((id) => {
    const seat = SEATS[id];
    const dx = x - seat.x;
    const dz = z - seat.z;
    if (Math.abs(dx) > 30 || Math.abs(dz) > 30) return false;
    // Même orientation que le rendu : le châtelet fait face au centre de la carte.
    const facing = Math.atan2(-seat.x, -seat.z);
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    const lx = Math.abs(dx * cos - dz * sin);
    const lz = Math.abs(dx * sin + dz * cos);
    const half = CASTLE_FOOTPRINT_HALF + margin;
    if (lx < half && lz < half) return true;
    return Math.hypot(lx - CASTLE_WALL_HALF, lz - CASTLE_WALL_HALF) < CASTLE_TOWER_REACH + margin;
  });
}

/** Terre (ou glace) hors des remparts, dans la zone jouable : ni arbres ni soldats, voir `steerHero`. */
export function heroWalkable(x: number, z: number, frozen: boolean, margin = 0) {
  if (Math.hypot(x, z) > MAP_PLAYABLE_RADIUS - margin || !getNavGrid().isPassable(x, z, frozen)) return false;
  return !insideCastleWalls(x, z, margin);
}

const walkable = (x: number, z: number, frozen: boolean) => heroWalkable(x, z, frozen);

/** Vrai si le pas entre dans un soldat. Déjà au contact, le Seigneur peut s'en écarter. */
function soldierBlocks(x: number, z: number, fromX: number, fromZ: number, discs: readonly SoldierDisc[]) {
  for (let i = 0; i < discs.length; i++) {
    const disc = discs[i];
    const dx = x - disc.x;
    const dz = z - disc.z;
    const reach = disc.radius * disc.radius;
    if (dx * dx + dz * dz >= reach) continue;
    const ox = fromX - disc.x;
    const oz = fromZ - disc.z;
    if (ox * ox + oz * oz < reach && dx * dx + dz * dz >= ox * ox + oz * oz - 1e-6) continue;
    return true;
  }
  return false;
}

/**
 * Déplacement direct (vue incarnée) le long de (dx, dz) normalisé, sur `distance` unités.
 * Au contact de l'eau, d'un tronc ou d'un soldat, le Seigneur glisse le long de l'obstacle.
 * Partagé par la simulation et la prédiction côté client : mêmes règles, mêmes résultats.
 */
export function steerHero(
  x: number,
  z: number,
  dx: number,
  dz: number,
  distance: number,
  frozen: boolean,
  discs: readonly SoldierDisc[] = [],
): SteerResult {
  const free = (nx: number, nz: number, fromX: number, fromZ: number) =>
    walkable(nx, nz, frozen) && !forestBlocks(nx, nz, fromX, fromZ) && !soldierBlocks(nx, nz, fromX, fromZ, discs);
  let moved = false;
  let remaining = distance;
  while (remaining > 1e-6) {
    const step = Math.min(SUBSTEP, remaining);
    remaining -= step;
    const nx = x + dx * step;
    const nz = z + dz * step;
    if (free(nx, nz, x, z)) {
      x = nx;
      z = nz;
      moved = true;
    } else if (Math.abs(dx) > 0.2 && free(nx, z, x, z)) {
      x = nx;
      moved = true;
    } else if (Math.abs(dz) > 0.2 && free(x, nz, x, z)) {
      z = nz;
      moved = true;
    } else {
      break;
    }
  }
  return { x, z, moved };
}
