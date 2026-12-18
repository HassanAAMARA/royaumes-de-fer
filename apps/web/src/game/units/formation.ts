import { FIGURE_SCALE, getFormation, type UnitType } from "@realms/shared";

export type { Slot } from "@realms/shared";
export { FIGURE_SCALE, getFormation };

/** Emplacements locaux (z = avant) des soldats ; les premiers rangs disparaissent en dernier. */
export function formationRadius(unit: UnitType) {
  return Math.max(...getFormation(unit).map(([x, z]) => Math.hypot(x, z))) + 1.2 * FIGURE_SCALE;
}

/** Cadence de marche (rad/s) : pas des fantassins, galop des montures. */
export const GAIT_FREQUENCY: Record<UnitType, number> = { infantry: 8.5, archer: 8.5, cavalry: 12 };
