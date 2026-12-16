"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { WORLD_SIZE } from "../config/world";
import { seasonUniforms } from "../effects/seasonUniforms";
import { heroControl } from "../lord/heroControl";
import { lerp } from "../utils/math";
import { SUN_OFFSET } from "./sun";

const SHADOW_EXTENT = WORLD_SIZE * 0.55;
const CLOSE_SHADOW_EXTENT = 45;
const EMBODIED_SKY_BOOST = 1.6;

const SUN = { summer: new THREE.Color("#ffd6a8"), winter: new THREE.Color("#b9cdf2") };
const SKY = { summer: new THREE.Color("#7d8fb3"), winter: new THREE.Color("#9aa9c2") };

/** Soleil bas et chaud de fin de journée + ciel froid ; tous deux se refroidissent en hiver. */
export function Lighting() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);

  useFrame((_, delta) => {
    const winter = seasonUniforms.uWinter.value;
    const light = sun.current;
    if (light) {
      light.color.lerpColors(SUN.summer, SUN.winter, winter);
      light.intensity = lerp(3, 1.8, winter);

      // Vue Incarnée : la carte d'ombres se resserre autour du Seigneur (détails nets en gros plan).
      const close = heroControl.ready;
      const extent = close ? CLOSE_SHADOW_EXTENT : SHADOW_EXTENT;
      const shadowCamera = light.shadow.camera;
      if (shadowCamera.right !== extent) {
        Object.assign(shadowCamera, { left: -extent, right: extent, top: extent, bottom: -extent });
        shadowCamera.updateProjectionMatrix();
      }
      const cx = close ? Math.round(heroControl.x * 2) / 2 : 0;
      const cz = close ? Math.round(heroControl.z * 2) / 2 : 0;
      light.position.set(cx + SUN_OFFSET[0], SUN_OFFSET[1], cz + SUN_OFFSET[2]);
      light.target.position.set(cx, 0, cz);
      light.target.updateMatrixWorld();
    }
    if (sky.current) {
      sky.current.color.lerpColors(SKY.summer, SKY.winter, winter);
      // Au sol, les faces à contre-jour dominent l'image : le ciel les débouche davantage.
      // La carte d'environnement du ciel fournit déjà une part de l'ambiance (voir <Sky />).
      const goal = lerp(0.55, 0.6, winter) * (heroControl.ready ? EMBODIED_SKY_BOOST : 1);
      sky.current.intensity += (goal - sky.current.intensity) * Math.min(1, delta * 3);
    }
  });

  return (
    <>
      <hemisphereLight ref={sky} args={["#7d8fb3", "#2e281c", 1]} />
      <directionalLight
        ref={sun}
        position={SUN_OFFSET}
        color="#ffd6a8"
        intensity={3}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={10}
        shadow-camera-far={600}
        shadow-bias={-0.0004}
        shadow-normalBias={0.12}
      />
    </>
  );
}
