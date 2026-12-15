"use client";

import { getNavGrid, mulberry32, WORLD_SIZE } from "@realms/shared";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seasonUniforms } from "../effects/seasonUniforms";
import { terrain } from "./heightmap";

/*
 * Forêts de conifères instanciées, placées d'après la carte de forêts partagée avec le serveur :
 * c'est à leur orée que se dressent les campements des Héritiers en exil.
 */

const TREE_SPACING = 3.4;
const noRaycast = () => {};

function coloredPart(geometry: THREE.BufferGeometry, y: number, color: string) {
  const g = geometry.toNonIndexed().translate(0, y, 0);
  g.deleteAttribute("uv");
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.dispose();
  return g;
}

function buildConifer() {
  const geometry = mergeGeometries([
    coloredPart(new THREE.CylinderGeometry(0.18, 0.28, 2, 6), 1, "#4a3424"),
    coloredPart(new THREE.ConeGeometry(2.0, 3.4, 8), 2.9, "#1f3a22"),
    coloredPart(new THREE.ConeGeometry(1.6, 3.0, 8), 4.6, "#24442a"),
    coloredPart(new THREE.ConeGeometry(1.1, 2.6, 8), 6.2, "#2b4f30"),
  ]);
  if (!geometry) throw new Error("Fusion de géométries impossible");
  return geometry;
}

function buildTreeMatrices() {
  const rng = mulberry32(4242);
  const nav = getNavGrid();
  const half = WORLD_SIZE / 2;
  const dummy = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [];
  for (let x = -half; x < half; x += TREE_SPACING) {
    for (let z = -half; z < half; z += TREE_SPACING) {
      const px = x + (rng() - 0.5) * TREE_SPACING * 0.9;
      const pz = z + (rng() - 0.5) * TREE_SPACING * 0.9;
      const density = terrain.forestAt(px, pz);
      if (density <= 0 || rng() > density * 0.85 || !nav.isPassable(px, pz, false)) continue;
      dummy.position.set(px, terrain.heightAt(px, pz) - 0.2, pz);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.setScalar(0.75 + rng() * 0.6);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
  }
  return matrices;
}

function injectTreeSnow(shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) {
  shader.uniforms.uWinter = seasonUniforms.uWinter;
  shader.uniforms.uSnowColor = seasonUniforms.uSnowColor;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vTreeSnow;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTreeSnow = smoothstep(0.2, 0.75, normal.y) * step(2.2, position.y);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uWinter;\nuniform vec3 uSnowColor;\nvarying float vTreeSnow;")
    .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, vTreeSnow * uWinter * 0.85);");
}

export function Forests() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => buildConifer(), []);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    m.onBeforeCompile = injectTreeSnow;
    m.customProgramCacheKey = () => "tree-snow";
    return m;
  }, []);
  const matrices = useMemo(() => buildTreeMatrices(), []);

  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    matrices.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [matrices]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  if (matrices.length === 0) return null;
  return <instancedMesh ref={mesh} args={[geometry, material, matrices.length]} castShadow receiveShadow raycast={noRaycast} />;
}
