"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mulberry32, smoothstep } from "../utils/math";
import { seasonUniforms } from "./seasonUniforms";

const COUNT = 6000;
const AREA = 260;
const HEIGHT = 140;

function createFlakeTexture() {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.8)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** Flocons autour du point visé par la caméra, visibles quand l'hiver s'installe. */
export function Snowfall() {
  const points = useRef<THREE.Points>(null);
  const material = useRef<THREE.PointsMaterial>(null);

  const { geometry, speeds } = useMemo(() => {
    const rng = mulberry32(99);
    const positions = new Float32Array(COUNT * 3);
    const fallSpeeds = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (rng() - 0.5) * AREA;
      positions[i * 3 + 1] = rng() * HEIGHT;
      positions[i * 3 + 2] = (rng() - 0.5) * AREA;
      fallSpeeds[i] = 5 + rng() * 6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return { geometry: g, speeds: fallSpeeds };
  }, []);
  const flake = useMemo(() => createFlakeTexture(), []);

  useEffect(
    () => () => {
      geometry.dispose();
      flake.dispose();
    },
    [geometry, flake],
  );

  useFrame((state, delta) => {
    const p = points.current;
    const m = material.current;
    if (!p || !m) return;

    const strength = smoothstep(0.45, 0.85, seasonUniforms.uWinter.value);
    p.visible = strength > 0.01;
    if (!p.visible) return;
    m.opacity = strength * 0.9;

    const target = (state.controls as unknown as { target?: THREE.Vector3 } | null)?.target;
    if (target) p.position.set(target.x, target.y - 10, target.z);

    const positions = p.geometry.attributes.position as THREE.BufferAttribute;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.1);
    for (let i = 0; i < COUNT; i++) {
      let y = positions.getY(i) - speeds[i] * dt;
      if (y < 0) y += HEIGHT;
      let x = positions.getX(i) + Math.sin(t * 0.7 + i) * dt * 1.5 + dt * 2;
      if (x > AREA / 2) x -= AREA;
      positions.setXY(i, x, y);
    }
    positions.needsUpdate = true;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} visible={false}>
      <pointsMaterial
        ref={material}
        map={flake}
        color="#f2f6ff"
        size={0.9}
        sizeAttenuation
        transparent
        opacity={0}
        depthWrite={false}
      />
    </points>
  );
}
