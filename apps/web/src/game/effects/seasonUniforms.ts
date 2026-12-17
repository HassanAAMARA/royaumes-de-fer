import * as THREE from "three";

/**
 * État visuel des saisons partagé entre les shaders et les composants 3D.
 * Mis à jour à chaque frame par <SeasonCycle />, lu sans re-render React.
 */
export const seasonUniforms = {
  /** 0 = été, 1 = cœur de l'hiver (valeur lissée). */
  uWinter: { value: 0 },
  uSnowColor: { value: new THREE.Color("#d6dbe0") },
  /** Teinte de la saison appliquée au ciel et au brouillard d'horizon (doré, ambré, bleuté). */
  uSkyTint: { value: new THREE.Color(1, 1, 1) },
};
