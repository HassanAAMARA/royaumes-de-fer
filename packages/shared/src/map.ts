import type { SeatId } from "./houses";

export interface SeatDefinition {
  id: SeatId;
  /** Nom du château. */
  name: string;
  x: number;
  z: number;
}

/** Châteaux de la carte (coordonnées monde, centre de l'île en 0,0). */
export const SEATS: Record<SeatId, SeatDefinition> = {
  north: { id: "north", name: "Corbelune", x: -40, z: -120 },
  crown: { id: "crown", name: "Port-Aurore", x: 30, z: 15 },
  south: { id: "south", name: "Verdemarche", x: -95, z: 115 },
  east: { id: "east", name: "Brisemer", x: 135, z: -35 },
  west: { id: "west", name: "Cendrefort", x: -145, z: -5 },
};

/** Rayon praticable par les armées (au-delà : la mer). */
export const MAP_PLAYABLE_RADIUS = 185;

export function clampToMap(x: number, z: number): [number, number] {
  const d = Math.hypot(x, z);
  if (d <= MAP_PLAYABLE_RADIUS) return [x, z];
  const k = MAP_PLAYABLE_RADIUS / d;
  return [x * k, z * k];
}

/** Direction unitaire du château vers le centre de la carte (axe du châtelet d'entrée). */
export function seatFacing(seatId: SeatId): [number, number] {
  const { x, z } = SEATS[seatId];
  const d = Math.hypot(x, z) || 1;
  return [-x / d, -z / d];
}

/** Point de rassemblement n° `index` devant le château. */
export function rallyPoint(seatId: SeatId, index: number): [number, number] {
  const seat = SEATS[seatId];
  const [fx, fz] = seatFacing(seatId);
  const lateral = ((index % 5) - 2) * 12;
  const depth = 46 + Math.floor(index / 5) * 13;
  return clampToMap(seat.x + fx * depth + fz * lateral, seat.z + fz * depth - fx * lateral);
}
