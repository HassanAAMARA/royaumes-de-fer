/** Bascules de diagnostic des performances graphiques (`/play?fx=noao,nosky`), lues une fois au chargement. */
export const fxFlags = typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("fx") ?? "");

export const fxEnabled = (feature: string) => !fxFlags.includes(`no${feature}`) && !fxFlags.includes("off");
