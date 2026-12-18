import { mulberry32 } from "./math";
import { getWorldTerrain, WORLD_SIZE } from "./heightmap";
import { getNavGrid } from "./navigation";

/** Même pas que le placement visuel des sapins. */
const TREE_SPACING = 4.6;
const CELL = 8;
/**
 * Demi-largeur du bois (pine-0, pine-1, pine-2), pas du cône d'aiguilles.
 * Le feuillage bas fait ~4 m : le prendre pour obstacle ferme les passages
 * entre des sapins plantés tous les 4,6 m. Le Seigneur s'arrête au tronc.
 */
const TRUNK_RADIUS = [1.05, 1.05, 1.9];
/** Marge pour que le corps, et non seulement son centre, reste hors de l'écorce. */
const BODY_MARGIN = 0.4;
/** Le tronc le plus large, à l'échelle max, reste sous 3 m : la case voisine suffit. */
const SEARCH = 1;

export interface ForestTree {
  x: number;
  z: number;
  scale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  variant: number;
  /** Distance minimale entre l'axe du sapin et le centre du Seigneur, pour rester hors du tronc. */
  radius: number;
}

let forest: ForestTree[] | null = null;
let buckets: Map<number, ForestTree[]> | null = null;

/**
 * Sapins du monde, une seule fois. Le tirage est celui du rendu : collision et maillages
 * tombent sur les mêmes troncs.
 */
export function listForestTrees(): ForestTree[] {
  if (forest) return forest;
  const rng = mulberry32(4242);
  const terrain = getWorldTerrain();
  const nav = getNavGrid();
  const half = WORLD_SIZE / 2;
  const trees: ForestTree[] = [];
  for (let x = -half; x < half; x += TREE_SPACING) {
    for (let z = -half; z < half; z += TREE_SPACING) {
      const px = x + (rng() - 0.5) * TREE_SPACING * 0.9;
      const pz = z + (rng() - 0.5) * TREE_SPACING * 0.9;
      const density = terrain.forestAt(px, pz);
      if (density <= 0 || rng() > density * 0.85 || !nav.isPassable(px, pz, false)) continue;
      const rotX = (rng() - 0.5) * 0.08;
      const rotY = rng() * Math.PI * 2;
      const rotZ = (rng() - 0.5) * 0.08;
      const scale = 0.85 + rng() * 0.5;
      const variant = Math.abs((Math.floor(px) * 3) ^ (Math.floor(pz) * 7)) % 3;
      trees.push({ x: px, z: pz, scale, rotX, rotY, rotZ, variant, radius: TRUNK_RADIUS[variant] * scale + BODY_MARGIN });
    }
  }
  forest = trees;
  buckets = new Map();
  for (const tree of trees) {
    const key = Math.floor(tree.x / CELL) * 73856093 + Math.floor(tree.z / CELL) * 19349663;
    const list = buckets.get(key);
    if (list) list.push(tree);
    else buckets.set(key, [tree]);
  }
  return trees;
}

/** Vrai si (x, z) est à moins de `margin` d'un tronc (planification de trajet : pas de notion de point de départ). */
export function treeNear(x: number, z: number, margin: number) {
  const trees = listForestTrees();
  if (trees.length === 0 || !buckets) return false;
  const ix = Math.floor(x / CELL);
  const iz = Math.floor(z / CELL);
  for (let dz = -SEARCH; dz <= SEARCH; dz++) {
    for (let dx = -SEARCH; dx <= SEARCH; dx++) {
      const list = buckets.get((ix + dx) * 73856093 + (iz + dz) * 19349663);
      if (!list) continue;
      for (const tree of list) {
        const reach = tree.radius + margin;
        const ox = x - tree.x;
        const oz = z - tree.z;
        if (ox * ox + oz * oz < reach * reach) return true;
      }
    }
  }
  return false;
}

/** Vrai si (x, z) entre dans un tronc. Un Seigneur déjà dedans peut s'en éloigner. */
export function forestBlocks(x: number, z: number, fromX: number, fromZ: number) {
  const trees = listForestTrees();
  if (trees.length === 0 || !buckets) return false;
  const ix = Math.floor(x / CELL);
  const iz = Math.floor(z / CELL);
  for (let dz = -SEARCH; dz <= SEARCH; dz++) {
    for (let dx = -SEARCH; dx <= SEARCH; dx++) {
      const list = buckets.get((ix + dx) * 73856093 + (iz + dz) * 19349663);
      if (!list) continue;
      for (const tree of list) {
        const dx = x - tree.x;
        const dz = z - tree.z;
        const reach = tree.radius * tree.radius;
        if (dx * dx + dz * dz >= reach) continue;
        const ox = fromX - tree.x;
        const oz = fromZ - tree.z;
        if (ox * ox + oz * oz < reach && dx * dx + dz * dz >= ox * ox + oz * oz - 1e-6) continue;
        return true;
      }
    }
  }
  return false;
}
