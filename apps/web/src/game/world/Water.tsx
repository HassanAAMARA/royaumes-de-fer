"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { SEA_LEVEL, WORLD_SIZE } from "../config/world";
import { seasonUniforms } from "../effects/seasonUniforms";
import { lerp, smoothstep } from "../utils/math";

const OPEN_WATER = new THREE.Color("#1b2a33");
const ICE = new THREE.Color("#6f8494");

export function Water() {
  const material = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(() => {
    const m = material.current;
    if (!m) return;
    // La glace ne prend qu'au cœur de l'hiver.
    const frozen = smoothstep(0.7, 1, seasonUniforms.uWinter.value);
    m.color.lerpColors(OPEN_WATER, ICE, frozen);
    m.roughness = lerp(0.18, 0.55, frozen);
  });

  return (
    <mesh rotation-x={-Math.PI / 2} position-y={SEA_LEVEL} receiveShadow>
      <planeGeometry args={[WORLD_SIZE * 3, WORLD_SIZE * 3]} />
      <meshStandardMaterial
        ref={material}
        color={OPEN_WATER}
        roughness={0.18}
        metalness={0.35}
        // Le ciel du crépuscule s'y reflète sans la blanchir.
        envMapIntensity={0.35}
        transparent
        opacity={0.88}
      />
    </mesh>
  );
}
