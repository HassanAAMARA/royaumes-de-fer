import type { LordProfile } from "./lord";
import { RESOURCES, type ResourceId } from "./resources";
import { UNITS, type UnitType } from "./units";

export const SIGIL_IDS = ["moon", "sun", "tree", "tower", "sword", "crown", "star"] as const;
export type SigilId = (typeof SIGIL_IDS)[number];

/** Identifiants des sièges (châteaux) de la carte. */
export const SEAT_IDS = ["north", "crown", "south", "east", "west"] as const;
export type SeatId = (typeof SEAT_IDS)[number];

export type HouseBonus =
  | { kind: "production"; resource: ResourceId; percent: number }
  /** Réduction (en %) du coût de recrutement d'un type d'unité. */
  | { kind: "unitCost"; unit: UnitType; percent: number }
  /** Part (en %) du malus hivernal sur les Vivres qui est annulée. */
  | { kind: "winterResilience"; percent: number };

export interface House {
  id: string;
  name: string;
  motto: string;
  primaryColor: string;
  secondaryColor: string;
  sigil: SigilId;
  bonus: HouseBonus;
  seatId: SeatId;
  isCustom: boolean;
  /** Seigneur incarné par le joueur : nom et traits de caractère. */
  lord: LordProfile;
}

export type Heraldry = Pick<House, "primaryColor" | "secondaryColor" | "sigil">;

export const PRESET_HOUSES: readonly House[] = [
  {
    id: "corbelune",
    name: "Corbelune",
    motto: "La nuit nous appartient",
    primaryColor: "#1f2a44",
    secondaryColor: "#c9ccd1",
    sigil: "moon",
    bonus: { kind: "production", resource: "steel", percent: 15 },
    seatId: "north",
    isCustom: false,
    lord: { name: "Lord Corvin", traits: ["strategist", "ruthless"] },
  },
  {
    id: "port-aurore",
    name: "Port-Aurore",
    motto: "L'aube se lève pour nous",
    primaryColor: "#7a1c1c",
    secondaryColor: "#d8a93a",
    sigil: "sun",
    bonus: { kind: "production", resource: "influence", percent: 20 },
    seatId: "crown",
    isCustom: false,
    lord: { name: "Lord Aldric", traits: ["charismatic", "steward"] },
  },
  {
    id: "verdemarche",
    name: "Verdemarche",
    motto: "Nos racines tiennent le royaume",
    primaryColor: "#2f5d32",
    secondaryColor: "#e2d3a4",
    sigil: "tree",
    bonus: { kind: "unitCost", unit: "cavalry", percent: 20 },
    seatId: "south",
    isCustom: false,
    lord: { name: "Dame Sylvaine", traits: ["steward", "strategist"] },
  },
  {
    id: "brisemer",
    name: "Brisemer",
    motto: "Le sel et l'acier",
    primaryColor: "#1d4f5c",
    secondaryColor: "#d9d4c5",
    sigil: "star",
    bonus: { kind: "production", resource: "gold", percent: 15 },
    seatId: "east",
    isCustom: false,
    lord: { name: "Lord Maël", traits: ["charismatic", "ruthless"] },
  },
  {
    id: "cendrefort",
    name: "Cendrefort",
    motto: "Nous tenons",
    primaryColor: "#2b2b2b",
    secondaryColor: "#c25a2a",
    sigil: "sword",
    bonus: { kind: "winterResilience", percent: 50 },
    seatId: "west",
    isCustom: false,
    lord: { name: "Lord Varek", traits: ["ruthless", "steward"] },
  },
];

/** Bonus proposés lors de la création d'une Maison personnalisée. */
export const BONUS_OPTIONS: readonly HouseBonus[] = [
  { kind: "production", resource: "steel", percent: 15 },
  { kind: "production", resource: "gold", percent: 15 },
  { kind: "production", resource: "food", percent: 20 },
  { kind: "production", resource: "influence", percent: 20 },
  { kind: "unitCost", unit: "cavalry", percent: 20 },
  { kind: "winterResilience", percent: 50 },
];

export function describeBonus(bonus: HouseBonus): string {
  switch (bonus.kind) {
    case "production":
      return `+${bonus.percent} % de production ${RESOURCES[bonus.resource].ofLabel}`;
    case "unitCost":
      return `-${bonus.percent} % sur le coût de la ${UNITS[bonus.unit].label}`;
    case "winterResilience":
      return `Malus hivernal sur les Vivres réduit de ${bonus.percent} %`;
  }
}

export function getPresetHouseForSeat(seatId: SeatId): House {
  const house = PRESET_HOUSES.find((h) => h.seatId === seatId);
  if (!house) throw new Error(`Aucune Maison pour le siège ${seatId}`);
  return house;
}
