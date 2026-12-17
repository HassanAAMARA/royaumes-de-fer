"use client";

import { getSeasonState } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { selectGameTime, useWorldStore } from "@/stores/worldStore";
import { skyHorizon } from "../scene/Sky";
import { lerp } from "../utils/math";
import { seasonUniforms } from "./seasonUniforms";

export const SUMMER_FOG = new THREE.Color("#252a36");
const WINTER_FOG = new THREE.Color("#4a5260");
const SUMMER_FOG_DENSITY = 0.0017;
const WINTER_FOG_DENSITY = 0.0034;
/** Vitesse de convergence vers l'intensité cible (évite les à-coups du tick à 4 Hz). */
const SMOOTHING = 1.5;
/** Teinte du ciel par saison : doré l'été, ambre l'automne, bleuté l'hiver. */
const SKY_TINTS = {
  summer: new THREE.Color(1.1, 1.0, 0.84),
  autumn: new THREE.Color(1.16, 0.96, 0.76),
  winter: new THREE.Color(0.86, 0.97, 1.14),
};

export function SeasonCycle() {
  useFrame((state, delta) => {
    const { winterIntensity: target, season } = getSeasonState(selectGameTime(useWorldStore.getState()));
    const winter = seasonUniforms.uWinter;
    seasonUniforms.uSkyTint.value.lerp(SKY_TINTS[season], Math.min(1, delta * 0.8));
    winter.value += (target - winter.value) * Math.min(1, delta * SMOOTHING);

    const { fog, background } = state.scene;
    if (fog instanceof THREE.FogExp2) {
      fog.density = lerp(SUMMER_FOG_DENSITY, WINTER_FOG_DENSITY, winter.value);
      // Le brouillard prend la teinte de l'horizon du ciel : le relief lointain s'y fond.
      const [summerFog, winterFog] = skyHorizon.ready ? [skyHorizon.summer, skyHorizon.winter] : [SUMMER_FOG, WINTER_FOG];
      fog.color.lerpColors(summerFog, winterFog, winter.value).multiply(seasonUniforms.uSkyTint.value);
      if (background instanceof THREE.Color) background.copy(fog.color);
    }
  });

  return null;
}
