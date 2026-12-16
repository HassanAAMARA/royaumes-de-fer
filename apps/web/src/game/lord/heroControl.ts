/**
 * État mutable de la Vue Incarnée, partagé hors de React (lu et écrit dans useFrame) :
 * position prédite du Seigneur, orientation de la caméra et touches enfoncées.
 */
export const heroControl = {
  /** La position prédite est initialisée (Vue Incarnée active). */
  ready: false,
  x: 0,
  z: 0,
  heading: 0,
  /** Le joueur dirige activement son Seigneur (touches enfoncées). */
  steering: false,
  /** Orientation horizontale de la caméra (radians, même convention que `heading`). */
  yaw: 0,
  /** Inclinaison de la caméra au-dessus de l'horizon (radians). */
  pitch: 0.28,
  distance: 8.5,
  keys: new Set<string>(),
  /** Ruée prédite (esquive, charge éclair, bond) : prioritaire sur le clavier jusqu'à `until` (performance.now). */
  dash: null as { dx: number; dz: number; speed: number; until: number; face: boolean } | null,
  /** Garde levée (clic droit ou C) : le Seigneur avance au ralenti. */
  guarding: false,
  /** Frappe en cours jusqu'à cette date : le Seigneur ralentit et garde la direction du coup. */
  strikeUntil: 0,
  /** Dernière position connue en quittant la Vue Incarnée : la Vue Stratégique s'y recentre. */
  returnTo: null as { x: number; z: number; yaw: number } | null,
};

export const FORWARD_KEYS = ["KeyW", "ArrowUp"];
export const BACK_KEYS = ["KeyS", "ArrowDown"];
export const LEFT_KEYS = ["KeyA", "ArrowLeft"];
export const RIGHT_KEYS = ["KeyD", "ArrowRight"];
/** Codes physiques : Z Q S D sur un clavier AZERTY, W A S D sur un QWERTY. */
export const MOVEMENT_KEYS = new Set([...FORWARD_KEYS, ...BACK_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS]);
