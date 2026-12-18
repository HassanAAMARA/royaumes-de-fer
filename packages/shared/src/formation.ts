import { UNITS, type UnitType } from "./units";

export type Slot = [x: number, z: number];

/** Carré serré de fantassins. */
function block(count: number, cols: number, spacing: number): Slot[] {
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return [(col - (cols - 1) / 2) * spacing, ((rows - 1) / 2 - row) * spacing];
  });
}

/** Lignes en quinconce, plus lâches, pour les archers. */
function staggered(count: number, cols: number, spacing: number): Slot[] {
  return block(count, cols, spacing).map(([x, z], i) => {
    const row = Math.floor(i / cols);
    return [x + (row % 2 ? spacing / 2 : 0), z];
  });
}

/** Coin de cavalerie, pointe vers l'avant. */
function wedge(count: number, spacing: number): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; slots.length < count; row++) {
    const width = row + 1;
    for (let c = 0; c < width && slots.length < count; c++) {
      slots.push([(c - (width - 1) / 2) * spacing * 0.8, -row * spacing]);
    }
  }
  const depth = slots[slots.length - 1][1];
  return slots.map(([x, z]) => [x, z - depth / 2]);
}

/**
 * Figurines modélisées en mètres : un fantassin mesure ~2 m face aux courtines de 8 m.
 * Le léger grossissement garde les silhouettes lisibles en vue stratégique.
 */
export const FIGURE_SCALE = 1.15;

const FORMATIONS: Record<UnitType, Slot[]> = {
  infantry: block(UNITS.infantry.size, 6, 1.25 * FIGURE_SCALE),
  archer: staggered(UNITS.archer.size, 6, 1.5 * FIGURE_SCALE),
  cavalry: wedge(UNITS.cavalry.size, 2.9 * FIGURE_SCALE),
};

/** Emplacements locaux (z = avant) des soldats ; les premiers rangs disparaissent en dernier. */
export function getFormation(unit: UnitType): Slot[] {
  return FORMATIONS[unit];
}

/** Rayon du corps qui arrête le Seigneur : il s'arrête contre le soldat, assez près pour frapper. */
const SOLDIER_RADIUS: Record<UnitType, number> = { infantry: 0.72, archer: 0.66, cavalry: 1.15 };

export interface SoldierDisc {
  x: number;
  z: number;
  radius: number;
}

/** Disques des soldats encore en vie, dans le même repère que les figurines (cap du régiment). */
export function soldierDiscs(
  armies: Iterable<{ x: number; z: number; heading: number; unit: UnitType; count: number; ownerId?: string }>,
  ignoreOwnerId?: string,
): SoldierDisc[] {
  const discs: SoldierDisc[] = [];
  for (const army of armies) {
    if (ignoreOwnerId && army.ownerId === ignoreOwnerId) continue;
    const slots = FORMATIONS[army.unit];
    if (!slots) continue;
    const count = Math.min(slots.length, Math.ceil(army.count));
    if (count <= 0) continue;
    const cos = Math.cos(army.heading);
    const sin = Math.sin(army.heading);
    const radius = SOLDIER_RADIUS[army.unit];
    for (let i = 0; i < count; i++) {
      const [ox, oz] = slots[i];
      discs.push({ x: army.x + ox * cos + oz * sin, z: army.z - ox * sin + oz * cos, radius });
    }
  }
  return discs;
}
