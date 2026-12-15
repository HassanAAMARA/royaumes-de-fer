import { PLATEAU_RADIUS, SEAT_IDS, SEATS, type SeatId } from "@realms/shared";

export { SEA_LEVEL, WORLD_SEED, WORLD_SIZE } from "@realms/shared";

export const TERRAIN_SEGMENTS = 320;

export interface CastleSite {
  id: SeatId;
  name: string;
  x: number;
  z: number;
  /** Rayon du plateau aplani sous le château. */
  plateauRadius: number;
}

/** Les sièges sont définis dans @realms/shared : le serveur y place les ralliements. */
export const CASTLE_SITES: CastleSite[] = SEAT_IDS.map((id) => ({ ...SEATS[id], id, plateauRadius: PLATEAU_RADIUS }));

export function getCastleSite(seatId: SeatId): CastleSite {
  return CASTLE_SITES.find((site) => site.id === seatId) ?? CASTLE_SITES[0];
}
