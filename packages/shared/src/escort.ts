/** Mission d'un régiment : garder le château (par défaut) ou suivre le Seigneur. */
export const ARMY_ROLES = ["garrison", "escort"] as const;
export type ArmyRole = (typeof ARMY_ROLES)[number];

export const ARMY_ROLE_LABELS: Record<ArmyRole, string> = {
  garrison: "Garde du château",
  escort: "Suite du Seigneur",
};

/** Le Seigneur n'emmène que 4 régiments : les autres restent en garnison. */
export const MAX_ESCORT_ARMIES = 4;
/** « Appeler la suite » (touche G) ne recrute que les régiments à moins de cette distance du Seigneur. */
export const ESCORT_CALL_RADIUS = 90;

/**
 * Emplacements de la suite autour du Seigneur : [décalage latéral, recul derrière lui], en unités monde.
 * Deux rangs derrière lui, assez écartés pour que deux régiments ne se chevauchent pas.
 */
export const ESCORT_SLOTS: readonly (readonly [lateral: number, back: number])[] = [
  [-11, 15],
  [11, 15],
  [-11, 31],
  [11, 31],
  // Cinquième régiment (Cor de Guerre) : au centre, derrière le second rang.
  [0, 46],
];
/** Le régiment ne se remet en route que si son emplacement s'est éloigné de plus que cela. */
export const ESCORT_REPATH_DISTANCE = 5;
/** Au repos, un régiment plus éloigné que cela de son emplacement le rejoint. */
export const ESCORT_REST_DISTANCE = 4;
/** Délai minimal entre deux recalculs de trajet d'un même régiment (temps de jeu). */
export const ESCORT_REPATH_INTERVAL_MS = 800;
/** Au-delà de cette distance de son emplacement, la suite presse le pas pour ne pas se laisser distancer. */
export const ESCORT_CATCHUP_DISTANCE = 18;
export const ESCORT_CATCHUP_SPEED = 1.4;
/** La suite reste sur la cible du Seigneur quelques secondes après le dernier coup (évite les va-et-vient). */
export const ESCORT_FOCUS_GRACE_MS = 3_000;

/** Une garnison intercepte les ennemis qui s'approchent à moins de cette distance de son château. */
export const GARRISON_ENGAGE_RADIUS = 85;
/** Un ennemi qui marche n'est une menace que s'il se dirige vers les murs : sa destination est à moins de cette part du rayon. */
export const GARRISON_APPROACH_RATIO = 0.6;
/** Elle abandonne la poursuite d'un ennemi qui s'éloigne au-delà de cette distance du château. */
export const GARRISON_LEASH_RADIUS = 105;
