/**
 * Scénarios dynamiques : événements de carte, Vendetta (Ennemi Juré) et bonus du duel devant les portes.
 * Règles pures et constantes ; la logique vit dans `WorldSim`.
 */

/* ------------------------- Événements de carte ------------------------- */

export type MapEventKind = "caravan" | "treasure";

export interface MapEventSpec {
  label: string;
  /** Phrase d'annonce (après le nom de l'événement). */
  blurb: string;
  gold: number;
  food: number;
  steel: number;
}

export const MAP_EVENT_KINDS: readonly MapEventKind[] = ["caravan", "treasure"];

export const MAP_EVENTS: Record<MapEventKind, MapEventSpec> = {
  caravan: { label: "Caravane Royale", blurb: "une caravane chargée d'or et de vivres traverse le royaume", gold: 450, food: 250, steel: 60 },
  treasure: { label: "Trésor Contesté", blurb: "un trésor de guerre abandonné attend son maître", gold: 300, food: 60, steel: 200 },
};

export const isMapEventKind = (value: unknown): value is MapEventKind => value === "caravan" || value === "treasure";

/** Un événement apparaît toutes les 4 minutes de jeu (le premier à 4 min). */
export const MAP_EVENT_INTERVAL_MS = 240_000;
/** Sans preneur, l'événement s'évanouit : toujours moins que l'intervalle, il n'y en a jamais deux à la fois. */
export const MAP_EVENT_LIFETIME_MS = 180_000;
/** Durée pendant laquelle il faut tenir la zone, sans rival hostile à l'intérieur. */
export const MAP_EVENT_HOLD_MS = 15_000;
export const MAP_EVENT_RADIUS = 16;
/** Les événements naissent dans cette distance du centre de la carte, et à bonne distance des châteaux. */
export const MAP_EVENT_SPAWN_RADIUS = 150;
export const MAP_EVENT_CASTLE_CLEARANCE = 55;
/** Une Maison IA (la plus proche, avec de quoi se passer d'un régiment) envoie un régiment à la zone. */
export const MAP_EVENT_AI_MAX_DISTANCE = 150;

/* ------------------------------ Vendetta ------------------------------ */

/** Récompense immédiate de la vengeance accomplie. */
export const VENDETTA_BONUS_GOLD = 250;
export const VENDETTA_BONUS_INFLUENCE = 30;

export type VendettaCause = "hero" | "castle";
export type VendettaHow = "duel" | "castle" | "defeat";

/* ------------------------ Duel devant les portes ------------------------ */

/** Le duel compte s'il se termine à cette distance d'un château du vaincu. */
export const SIEGE_DUEL_RADIUS = 120;
/** Part des PV max du château perdue par la garnison dont le Seigneur vient d'être vaincu. */
export const SIEGE_DUEL_CASTLE_LOSS = 0.3;
/** Délai avant qu'un même château subisse de nouveau ce malus. */
export const SIEGE_DUEL_COOLDOWN_MS = 90_000;
