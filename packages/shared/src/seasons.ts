export const SEASONS = ["summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_LABELS: Record<Season, string> = {
  summer: "Été",
  autumn: "Automne",
  winter: "Hiver",
};

/** Durées en temps de jeu. Un cycle complet (une « année ») dure 10 minutes. */
export const SEASON_DURATION_MS: Record<Season, number> = {
  summer: 240_000,
  autumn: 180_000,
  winter: 180_000,
};

export const YEAR_DURATION_MS = SEASONS.reduce((total, s) => total + SEASON_DURATION_MS[s], 0);

/** Fraction de la production de Vivres perdue pendant l'Hiver. */
export const WINTER_FOOD_MALUS = 0.4;

/** À partir de cette progression de l'Automne, le HUD avertit de l'arrivée de l'Hiver. */
export const WINTER_WARNING_AUTUMN_PROGRESS = 0.4;

/** Intensité hivernale à partir de laquelle les rivières gèlent et deviennent franchissables. */
export const RIVER_FREEZE_INTENSITY = 0.75;

export function riversFrozen(gameTimeMs: number) {
  return getSeasonState(gameTimeMs).winterIntensity >= RIVER_FREEZE_INTENSITY;
}

export interface SeasonState {
  season: Season;
  /** Progression dans la saison courante, de 0 à 1. */
  progress: number;
  remainingMs: number;
  /** Année en cours, à partir de 1. */
  year: number;
  /** 0 = plein été, 1 = cœur de l'hiver. Pilote neige, brouillard et lumière. */
  winterIntensity: number;
  winterImminent: boolean;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export function getSeasonState(gameTimeMs: number): SeasonState {
  const time = Math.max(0, gameTimeMs);
  const year = Math.floor(time / YEAR_DURATION_MS) + 1;
  let offset = time % YEAR_DURATION_MS;

  let season: Season = "summer";
  for (const s of SEASONS) {
    if (offset < SEASON_DURATION_MS[s]) {
      season = s;
      break;
    }
    offset -= SEASON_DURATION_MS[s];
  }

  const duration = SEASON_DURATION_MS[season];
  const progress = offset / duration;

  let winterIntensity: number;
  switch (season) {
    case "summer":
      // Dégel au début de l'été, sauf la toute première année (pas d'hiver précédent).
      winterIntensity = year === 1 ? 0 : 1 - smoothstep(0, 0.25, progress);
      break;
    case "autumn":
      winterIntensity = smoothstep(0.2, 1, progress) * 0.55;
      break;
    case "winter":
      winterIntensity = 0.55 + 0.45 * smoothstep(0, 0.3, progress);
      break;
  }

  return {
    season,
    progress,
    remainingMs: duration - offset,
    year,
    winterIntensity,
    winterImminent: season === "autumn" && progress >= WINTER_WARNING_AUTUMN_PROGRESS,
  };
}
