"use client";

import { getSeasonState } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { selectGameTime, useWorldStore } from "@/stores/worldStore";
import { lerp } from "../utils/math";
import { seasonUniforms } from "./seasonUniforms";

export const SUMMER_FOG = new THREE.Color("#252a36");
const WINTER_FOG = new THREE.Color("#4a5260");
const SUMMER_FOG_DENSITY = 0.0026;
const WINTER_FOG_DENSITY = 0.005;
/** Vitesse de convergence vers l'intensité cible (évite les à-coups du tick à 4 Hz). */
const SMOOTHING = 1.5;

export function SeasonCycle() {
  useFrame((state, delta) => {
    const target = getSeasonState(selectGameTime(useWorldStore.getState())).winterIntensity;
    const winter = seasonUniforms.uWinter;
    winter.value += (target - winter.value) * Math.min(1, delta * SMOOTHING);

    const { fog, background } = state.scene;
    if (fog instanceof THREE.FogExp2) {
      fog.density = lerp(SUMMER_FOG_DENSITY, WINTER_FOG_DENSITY, winter.value);
      fog.color.lerpColors(SUMMER_FOG, WINTER_FOG, winter.value);
      if (background instanceof THREE.Color) background.copy(fog.color);
    }
  });

  return null;
}
