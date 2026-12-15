export const RESOURCE_IDS = ["gold", "food", "steel", "influence"] as const;
export type ResourceId = (typeof RESOURCE_IDS)[number];
export type ResourceAmounts = Record<ResourceId, number>;

export interface ResourceDefinition {
  id: ResourceId;
  label: string;
  /** Complément du nom avec élision : « d'Or », « de Vivres ». */
  ofLabel: string;
  description: string;
  color: string;
}

export const RESOURCES: Record<ResourceId, ResourceDefinition> = {
  gold: { id: "gold", label: "Or", ofLabel: "d'Or", description: "Solde des troupes et construction.", color: "#e3b341" },
  food: { id: "food", label: "Vivres", ofLabel: "de Vivres", description: "Nourrit le peuple et les armées.", color: "#9bbf5a" },
  steel: { id: "steel", label: "Acier", ofLabel: "d'Acier", description: "Armes, armures et fortifications.", color: "#9fb3c8" },
  influence: { id: "influence", label: "Influence", ofLabel: "d'Influence", description: "Diplomatie, alliances et intrigues.", color: "#b07ad6" },
};

/** Durée d'un tick d'économie (temps de jeu). Le serveur Colyseus utilisera la même cadence. */
export const TICK_MS = 1000;
export const TICKS_PER_MINUTE = 60_000 / TICK_MS;

export const BASE_PRODUCTION_PER_TICK: ResourceAmounts = {
  gold: 2,
  food: 3,
  steel: 1,
  influence: 0.25,
};

export const STARTING_RESOURCES: ResourceAmounts = {
  gold: 500,
  food: 400,
  steel: 150,
  influence: 20,
};
