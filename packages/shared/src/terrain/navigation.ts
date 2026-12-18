import { getWorldTerrain, WORLD_SIZE } from "./heightmap";

export type Point = [x: number, z: number];

const CELL = 4;
const COLS = WORLD_SIZE / CELL;
const LAND = 1;
const RIVER = 2;
const MAX_EXPANSIONS = 40_000;
const SEARCH_RADIUS_CELLS = 6;

/**
 * Grille de navigation grossière (cellules de 4 m) : terre ferme, rivière ou mer.
 * Les rivières ne sont praticables que gelées.
 */
export class NavGrid {
  private readonly cells = new Uint8Array(COLS * COLS);

  constructor() {
    const terrain = getWorldTerrain();
    for (let row = 0; row < COLS; row++) {
      for (let col = 0; col < COLS; col++) {
        const [x, z] = this.center(col, row);
        this.cells[row * COLS + col] = !terrain.isWater(x, z) ? LAND : terrain.isRiver(x, z) ? RIVER : 0;
      }
    }
  }

  isPassable(x: number, z: number, riversFrozen: boolean) {
    const terrain = getWorldTerrain();
    if (!terrain.isWater(x, z)) return Math.abs(x) < WORLD_SIZE / 2 && Math.abs(z) < WORLD_SIZE / 2;
    return riversFrozen && terrain.isRiver(x, z);
  }

  /** Point praticable le plus proche (dans un rayon limité), ou null. */
  nearestPassable(x: number, z: number, riversFrozen: boolean): Point | null {
    if (this.isPassable(x, z, riversFrozen)) return [x, z];
    const [col, row] = this.cellOf(x, z);
    for (let r = 1; r <= SEARCH_RADIUS_CELLS; r++) {
      let best: Point | null = null;
      let bestDistance = Infinity;
      for (let dr = -r; dr <= r; dr++) {
        for (let dc = -r; dc <= r; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== r) continue;
          const c = col + dc;
          const rr = row + dr;
          if (!this.cellPassable(c, rr, riversFrozen)) continue;
          const [cx, cz] = this.center(c, rr);
          const d = Math.hypot(cx - x, cz - z);
          if (d < bestDistance) {
            bestDistance = d;
            best = [cx, cz];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Ligne droite praticable de bout en bout (échantillonnage tous les 1,5 m). */
  hasLineOfPassage(a: Point, b: Point, riversFrozen: boolean) {
    const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(distance / 1.5));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.isPassable(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, riversFrozen)) return false;
    }
    return true;
  }

  /**
   * Chemin de `from` à `to` contournant l'eau (A* 8-connexe puis lissage).
   * Renvoie les points de passage, `to` inclus, ou null si inaccessible.
   */
  findPath(from: Point, to: Point, riversFrozen: boolean): Point[] | null {
    if (this.hasLineOfPassage(from, to, riversFrozen)) return [to];

    const [sc, sr] = this.cellOf(from[0], from[1]);
    const [gc, gr] = this.cellOf(to[0], to[1]);
    const start = sr * COLS + sc;
    const goal = gr * COLS + gc;
    if (!this.cellPassable(gc, gr, riversFrozen)) return null;

    const g = new Float32Array(COLS * COLS).fill(Infinity);
    const parent = new Int32Array(COLS * COLS).fill(-1);
    const closed = new Uint8Array(COLS * COLS);
    const heap = new MinHeap();
    g[start] = 0;
    heap.push(start, this.heuristic(sc, sr, gc, gr));

    let expansions = 0;
    while (heap.size > 0 && expansions++ < MAX_EXPANSIONS) {
      const current = heap.pop();
      if (current === goal) break;
      if (closed[current]) continue;
      closed[current] = 1;
      const col = current % COLS;
      const row = (current - col) / COLS;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const c = col + dc;
          const r = row + dr;
          if (!this.cellPassable(c, r, riversFrozen)) continue;
          // Pas de coupe en diagonale entre deux cellules d'eau.
          if (dr !== 0 && dc !== 0 && (!this.cellPassable(col + dc, row, riversFrozen) || !this.cellPassable(col, row + dr, riversFrozen))) {
            continue;
          }
          const next = r * COLS + c;
          const cost = g[current] + (dr !== 0 && dc !== 0 ? Math.SQRT2 : 1);
          if (cost < g[next]) {
            g[next] = cost;
            parent[next] = current;
            heap.push(next, cost + this.heuristic(c, r, gc, gr));
          }
        }
      }
    }
    if (parent[goal] === -1 && goal !== start) return null;

    const cells: Point[] = [];
    for (let node = goal; node !== start && node !== -1; node = parent[node]) {
      cells.push(this.center(node % COLS, Math.floor(node / COLS)));
    }
    if (cells.length === 0) return [to];
    cells.reverse();
    cells[cells.length - 1] = to;
    return this.smooth(from, cells, riversFrozen);
  }

  /** Tire la ficelle : on saute aux points de passage visibles les plus lointains. */
  private smooth(from: Point, cells: Point[], riversFrozen: boolean): Point[] {
    const path: Point[] = [];
    let anchor = from;
    let i = 0;
    while (i < cells.length) {
      let furthest = i;
      for (let j = cells.length - 1; j > i; j--) {
        if (this.hasLineOfPassage(anchor, cells[j], riversFrozen)) {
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

  private cellPassable(col: number, row: number, riversFrozen: boolean) {
    if (col < 0 || row < 0 || col >= COLS || row >= COLS) return false;
    const cell = this.cells[row * COLS + col];
    return cell === LAND || (riversFrozen && cell === RIVER);
  }

  private cellOf(x: number, z: number): [number, number] {
    const clampCell = (v: number) => Math.min(COLS - 1, Math.max(0, Math.floor((v + WORLD_SIZE / 2) / CELL)));
    return [clampCell(x), clampCell(z)];
  }

  private center(col: number, row: number): Point {
    return [col * CELL - WORLD_SIZE / 2 + CELL / 2, row * CELL - WORLD_SIZE / 2 + CELL / 2];
  }

  private heuristic(c: number, r: number, gc: number, gr: number) {
    const dx = Math.abs(c - gc);
    const dz = Math.abs(r - gr);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  }
}

export class MinHeap {
  private nodes: number[] = [];
  private priorities: number[] = [];

  get size() {
    return this.nodes.length;
  }

  push(node: number, priority: number) {
    this.nodes.push(node);
    this.priorities.push(priority);
    let i = this.nodes.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.priorities[p] <= this.priorities[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.nodes[0];
    const lastNode = this.nodes.pop()!;
    const lastPriority = this.priorities.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPriority;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.nodes.length && this.priorities[l] < this.priorities[m]) m = l;
        if (r < this.nodes.length && this.priorities[r] < this.priorities[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    [this.nodes[a], this.nodes[b]] = [this.nodes[b], this.nodes[a]];
    [this.priorities[a], this.priorities[b]] = [this.priorities[b], this.priorities[a]];
  }
}

let grid: NavGrid | null = null;

export function getNavGrid(): NavGrid {
  grid ??= new NavGrid();
  return grid;
}
