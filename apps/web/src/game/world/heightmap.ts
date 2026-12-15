import { getWorldTerrain } from "@realms/shared";

export type { TerrainSampler } from "@realms/shared";

/** Relief partagé avec le serveur : mer, rivières et forêts sont identiques des deux côtés. */
export const terrain = getWorldTerrain();
