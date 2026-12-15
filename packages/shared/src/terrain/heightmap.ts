import { createNoise2D } from "simplex-noise";
import { SEAT_IDS } from "../houses";
import { SEATS } from "../map";
import { lerp, mulberry32, smoothstep } from "./math";

export const WORLD_SEED = 1337;
/** Côté de la carte en unités monde (1 unité ≈ 1 mètre). */
export const WORLD_SIZE = 480;
export const SEA_LEVEL = 0;
/** Rayon du plateau aplani sous chaque château. */
export const PLATEAU_RADIUS = 30;
/** En dessous de cette altitude, le sol est sous l'eau. */
export const WATER_LINE = SEA_LEVEL + 0.25;

export interface RiverDefinition {
  id: string;
  name: string;
  /** De la source à l'embouchure. */
  points: readonly [number, number][];
  halfWidth: number;
}

export const RIVERS: readonly RiverDefinition[] = [
  { id: "sombre-eau", name: "la Sombre-Eau", halfWidth: 5, points: [[25, -60], [45, -95], [60, -130], [85, -165], [110, -200], [125, -225]] },
  { id: "verdoyante", name: "la Verdoyante", halfWidth: 5, points: [[-20, 40], [0, 75], [30, 110], [55, 150], [75, 195], [85, 225]] },
  { id: "grise", name: "la Grise", halfWidth: 5, points: [[-70, -40], [-100, -55], [-130, -75], [-165, -95], [-200, -110], [-225, -118]] },
];

const RIVER_BED = SEA_LEVEL - 1.8;
const RIVER_BANK = 4;
const RIVER_MOUTH_RADIUS = 165;

interface Plateau {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface TerrainSampler {
  heightAt(x: number, z: number): number;
  /** Bruit basse fréquence [-1, 1] pour varier la végétation. */
  moistureAt(x: number, z: number): number;
  /** 0 au sud, 1 à l'extrême nord : pilote la limite des neiges. */
  northFactor(z: number): number;
  /** Densité de forêt [0, 1]. */
  forestAt(x: number, z: number): number;
  /** Eau de rivière (gèle en hiver), par opposition à la mer. */
  isRiver(x: number, z: number): boolean;
  isWater(x: number, z: number): boolean;
  plateaus: readonly Plateau[];
}

/** Distance au tracé et position relative (0 = source, 1 = embouchure). */
function riverDistance(river: RiverDefinition, x: number, z: number) {
  const pts = river.points;
  let best = Infinity;
  let along = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) {
      best = d;
      along = (i + t) / (pts.length - 1);
    }
  }
  return { distance: best, along };
}

export function createTerrainSampler(seed: number, sites: readonly { x: number; z: number }[]): TerrainSampler {
  const rng = mulberry32(seed);
  const noise = createNoise2D(rng);
  const moistureNoise = createNoise2D(rng);
  const forestNoise = createNoise2D(rng);
  const half = WORLD_SIZE / 2;

  const fbm = (x: number, z: number, octaves: number) => {
    let amplitude = 0.5;
    let frequency = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amplitude * noise(x * frequency, z * frequency);
      norm += amplitude;
      amplitude *= 0.5;
      frequency *= 2;
    }
    return sum / norm;
  };

  const landHeight = (x: number, z: number) => {
    const nx = x / WORLD_SIZE;
    const nz = z / WORLD_SIZE;

    const continental = fbm(nx * 2.2, nz * 2.2, 5);
    const ridge = 1 - Math.abs(fbm(nx * 3 + 10, nz * 3 - 7, 4));
    // Chaînes de montagnes localisées : le reste de la carte reste en plaines jouables.
    const rangeMask = smoothstep(0.05, 0.45, fbm(nx * 1.4 + 40, nz * 1.4 + 40, 3));
    const mountains = ridge * ridge * rangeMask;

    // Masque d'île : les bords de la carte plongent sous la mer.
    const d = Math.hypot(x, z) / half;
    const island = 1 - smoothstep(0.62, 0.98, d);

    const land = (continental * 0.5 + 0.5) * 16 + mountains * 38;
    return land * island - (1 - island) * 14 - 4;
  };

  /** 1 au fond du lit, 0 hors de la rivière ; le lit s'élargit de la source vers l'embouchure. */
  const riverCarve = (x: number, z: number) => {
    let carve = 0;
    for (const river of RIVERS) {
      const { distance, along } = riverDistance(river, x, z);
      const width = river.halfWidth * lerp(0.55, 1.2, along);
      const springFade = smoothstep(0, 0.08, along) * 0.6 + 0.4;
      carve = Math.max(carve, (1 - smoothstep(width, width + RIVER_BANK, distance)) * springFade);
    }
    return carve;
  };

  const rawHeight = (x: number, z: number) => {
    const h = landHeight(x, z);
    const carve = riverCarve(x, z);
    return carve > 0 ? lerp(h, Math.min(h, RIVER_BED), carve) : h;
  };

  const plateaus: Plateau[] = sites.map((site) => ({
    x: site.x,
    z: site.z,
    radius: PLATEAU_RADIUS,
    height: Math.max(landHeight(site.x, site.z), SEA_LEVEL + 6),
  }));

  const heightAt = (x: number, z: number) => {
    let h = rawHeight(x, z);
    for (const p of plateaus) {
      const t = smoothstep(p.radius, p.radius * 2, Math.hypot(x - p.x, z - p.z));
      h = lerp(p.height, h, t);
    }
    return h;
  };

  const isWater = (x: number, z: number) => heightAt(x, z) < WATER_LINE;

  // Le lit d'une rivière à l'intérieur de l'île ; au-delà, son eau se confond avec la mer.
  const isRiver = (x: number, z: number) => Math.hypot(x, z) < RIVER_MOUTH_RADIUS && riverCarve(x, z) > 0.3 && isWater(x, z);

  const forestAt = (x: number, z: number) => {
    const n = forestNoise(x / 60, z / 60) * 0.7 + forestNoise(x / 17 + 31, z / 17) * 0.3;
    let density = smoothstep(0.05, 0.35, n);
    if (density <= 0) return 0;
    const h = heightAt(x, z);
    density *= smoothstep(1.2, 2.5, h) * (1 - smoothstep(16, 22, h));
    for (const p of plateaus) density *= smoothstep(p.radius * 1.5, p.radius * 2.2, Math.hypot(x - p.x, z - p.z));
    return density > 0 && riverCarve(x, z) > 0 ? 0 : density;
  };

  return {
    heightAt,
    moistureAt: (x, z) => moistureNoise(x / 90, z / 90),
    northFactor: (z) => Math.min(1, Math.max(0, -z / half)),
    forestAt,
    isRiver,
    isWater,
    plateaus,
  };
}

let sampler: TerrainSampler | null = null;

/** Relief unique du monde, identique sur le serveur et chez tous les clients. */
export function getWorldTerrain(): TerrainSampler {
  sampler ??= createTerrainSampler(
    WORLD_SEED,
    SEAT_IDS.map((id) => SEATS[id]),
  );
  return sampler;
}
