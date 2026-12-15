"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { WORLD_SIZE } from "../config/world";
import { seasonUniforms } from "../effects/seasonUniforms";
import { lerp } from "../utils/math";

const SHADOW_EXTENT = WORLD_SIZE * 0.55;

const SUN = { summer: new THREE.Color("#ffd6a8"), winter: new THREE.Color("#b9cdf2") };
const SKY = { summer: new THREE.Color("#7d8fb3"), winter: new THREE.Color("#9aa9c2") };

/** Soleil bas et chaud de fin de journée + ciel froid ; tous deux se refroidissent en hiver. */
export function Lighting() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);

  useFrame(() => {
    const winter = seasonUniforms.uWinter.value;
    if (sun.current) {
      sun.current.color.lerpColors(SUN.summer, SUN.winter, winter);
      sun.current.intensity = lerp(3, 1.8, winter);
    }
    if (sky.current) {
      sky.current.color.lerpColors(SKY.summer, SKY.winter, winter);
      sky.current.intensity = lerp(1, 0.9, winter);
    }
  });

  return (
    <>
      <hemisphereLight ref={sky} args={["#7d8fb3", "#2e281c", 1]} />
      <directionalLight
        ref={sun}
        position={[-160, 140, 90]}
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
