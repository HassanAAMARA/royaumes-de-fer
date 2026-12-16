import * as THREE from "three";

/** Position du soleil par rapport au point visé : bas sur l'horizon, au nord-ouest. */
export const SUN_OFFSET: [number, number, number] = [-160, 140, 90];
/** Direction vers le soleil (le ciel photographique est tourné pour s'y aligner). */
export const SUN_DIRECTION = new THREE.Vector3(...SUN_OFFSET).normalize();
