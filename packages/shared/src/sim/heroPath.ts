import { insideCastleWalls, heroWalkable } from "./heroMotion";
import { MinHeap, type Point } from "../terrain/navigation";
import { treeNear } from "../terrain/trees";

/** Pas de la grille fine de contournement (le tronc le plus fin fait ~2,5 m avec la marge du corps). */
const CELL = 0.75;
/** Marge autour des obstacles : plus que la demi-diagonale d'une case, pour qu'un segment entre deux cases libres reste libre. */
const INFLATE = 0.6;
/** Le contournement vise au plus ce point en avant : les forêts denses se traversent par étapes. */
const LOOKAHEAD = 45;
/** Espace de recherche autour du segment départ → but. */
const MARGIN = 20;
const MAX_EXPANSIONS = 40_000;
/** Si le but est dans un tronc, on vise la case libre la plus proche dans ce rayon (en cases). */
const GOAL_SEARCH_CELLS = 8;

/** Rayon autour du départ où la marge de sécurité est ignorée. */
const START_CLEAR = 2;

const UNKNOWN = 0;
const FREE = 1;
const BLOCKED = 2;

/**
 * Trajet fin autour des troncs entre `from` et `to` (A* sur des cases de 0,75 m, puis lissage).
 * Le trajet grossier de la grille de navigation ignore les sapins : le Seigneur s'en sert pour contourner
 * ce qui lui barre la route. Renvoie les points à suivre (sans `from`), ou null si aucun passage n'existe
 * à proximité. Les soldats, qui bougent, ne sont pas pris en compte ici : `steerHero` les évite au pas à pas.
 */
export function findHeroDetour(from: Point, to: Point, frozen: boolean): Point[] | null {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 1e-3) return null;
  const goalPoint: Point = length > LOOKAHEAD ? [from[0] + ((to[0] - from[0]) / length) * LOOKAHEAD, from[1] + ((to[1] - from[1]) / length) * LOOKAHEAD] : to;

  const minX = Math.min(from[0], goalPoint[0]) - MARGIN;
  const minZ = Math.min(from[1], goalPoint[1]) - MARGIN;
  const cols = Math.ceil((Math.max(from[0], goalPoint[0]) + MARGIN - minX) / CELL) + 1;
  const rows = Math.ceil((Math.max(from[1], goalPoint[1]) + MARGIN - minZ) / CELL) + 1;
  const known = new Uint8Array(cols * rows);
  const toX = (c: number) => minX + c * CELL;
  const toZ = (r: number) => minZ + r * CELL;
  const colOf = (x: number) => Math.round((x - minX) / CELL);
  const rowOf = (z: number) => Math.round((z - minZ) / CELL);

  const start = rowOf(from[1]) * cols + colOf(from[0]);
  const isFree = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
    const index = r * cols + c;
    if (index === start) return true;
    let state = known[index];
    if (state === UNKNOWN) {
      const x = toX(c);
      const z = toZ(r);
      // Près du départ, pas de marge : le Seigneur peut être collé à un tronc et doit pouvoir s'en écarter.
      const margin = Math.hypot(x - from[0], z - from[1]) < START_CLEAR ? 0 : INFLATE;
      state = !heroWalkable(x, z, frozen, margin) || insideCastleWalls(x, z, margin) || treeNear(x, z, margin) ? BLOCKED : FREE;
      known[index] = state;
    }
    return state === FREE;
  };

  // But : la case libre la plus proche du point visé (il peut tomber dans un tronc).
  let goal = -1;
  const gc = colOf(goalPoint[0]);
  const gr = rowOf(goalPoint[1]);
  for (let ring = 0; ring <= GOAL_SEARCH_CELLS && goal < 0; ring++) {
    let bestDistance = Infinity;
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring || !isFree(gc + dc, gr + dr)) continue;
        const d = dr * dr + dc * dc;
        if (d < bestDistance) {
          bestDistance = d;
          goal = (gr + dr) * cols + gc + dc;
        }
      }
    }
  }
  if (goal < 0) return null;
  if (goal === start) return null;

  const goalCol = goal % cols;
  const goalRow = (goal - goalCol) / cols;
  const heuristic = (c: number, r: number) => {
    const dx = Math.abs(c - goalCol);
    const dz = Math.abs(r - goalRow);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  const g = new Float32Array(cols * rows).fill(Infinity);
  const parent = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const heap = new MinHeap();
  const startCol = start % cols;
  const startRow = (start - startCol) / cols;
  g[start] = 0;
  heap.push(start, heuristic(startCol, startRow));

  let expansions = 0;
  while (heap.size > 0 && expansions++ < MAX_EXPANSIONS) {
    const current = heap.pop();
    if (current === goal) break;
    if (closed[current]) continue;
    closed[current] = 1;
    const col = current % cols;
    const row = (current - col) / cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const c = col + dc;
        const r = row + dr;
        if (!isFree(c, r)) continue;
        if (dr !== 0 && dc !== 0 && (!isFree(col + dc, row) || !isFree(col, row + dr))) continue;
        const next = r * cols + c;
        const cost = g[current] + (dr !== 0 && dc !== 0 ? Math.SQRT2 : 1);
        if (cost < g[next]) {
          g[next] = cost;
          parent[next] = current;
          heap.push(next, cost + heuristic(c, r));
        }
      }
    }
  }
  if (parent[goal] === -1) return null;

  const cells: Point[] = [];
  for (let node = goal; node !== start && node !== -1; node = parent[node]) {
    const c = node % cols;
    cells.push([toX(c), toZ((node - c) / cols)]);
  }
  cells.reverse();

  // Lissage : on saute aux points les plus lointains encore visibles en ligne droite.
  const lineFree = (a: Point, b: Point) => {
    const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(distance / (CELL * 0.5)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!isFree(colOf(a[0] + (b[0] - a[0]) * t), rowOf(a[1] + (b[1] - a[1]) * t))) return false;
    }
    return true;
  };
  const path: Point[] = [];
  let anchor: Point = from;
  let i = 0;
  while (i < cells.length) {
    let furthest = i;
    for (let j = cells.length - 1; j > i; j--) {
      if (lineFree(anchor, cells[j])) {
        furthest = j;
        break;
      }
    }
    path.push(cells[furthest]);
    anchor = cells[furthest];
    i = furthest + 1;
  }
  return path;
}
