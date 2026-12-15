import { UNITS, type UnitType } from "@realms/shared";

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

export function formationRadius(unit: UnitType) {
  return Math.max(...FORMATIONS[unit].map(([x, z]) => Math.hypot(x, z))) + 1.2 * FIGURE_SCALE;
}

/** Cadence de marche (rad/s) : pas des fantassins, galop des montures. */
export const GAIT_FREQUENCY: Record<UnitType, number> = { infantry: 8.5, archer: 8.5, cavalry: 12 };
