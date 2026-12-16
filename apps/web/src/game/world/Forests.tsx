"use client";

import { getNavGrid, mulberry32, WORLD_SIZE } from "@realms/shared";
import { useLoader } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { seasonUniforms } from "../effects/seasonUniforms";
import { terrain } from "./heightmap";

/*
 * Forêts de sapins instanciées (modèles CC0 Quaternius), placées d'après la carte de forêts
 * partagée avec le serveur : c'est à leur orée que se dressent les campements des Héritiers en exil.
 */

const PINE_URLS = ["/models/trees/pine-0.glb", "/models/trees/pine-1.glb", "/models/trees/pine-2.glb"];
const TREE_SPACING = 4.6;
const noRaycast = () => {};

function injectTreeSnow(shader: Parameters<THREE.Material["onBeforeCompile"]>[0]) {
  shader.uniforms.uWinter = seasonUniforms.uWinter;
  shader.uniforms.uSnowColor = seasonUniforms.uSnowColor;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vTreeSnow;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTreeSnow = smoothstep(0.25, 0.8, normal.y);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uWinter;\nuniform vec3 uSnowColor;\nvarying float vTreeSnow;")
    .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, vTreeSnow * uWinter * 0.9);");
}

function sliceGeometry(geometry: THREE.BufferGeometry, start: number, count: number) {
  const source = geometry.getIndex();
  if (!source) return geometry.clone();
  const sliced = new THREE.BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) sliced.setAttribute(name, geometry.getAttribute(name));
  sliced.setIndex(new THREE.BufferAttribute(source.array.slice(start, start + count), 1));
  return sliced;
}

interface PinePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Un sapin : tronc et feuillage séparés, la neige ne se pose que sur les aiguilles. */
function pineParts(gltf: GLTF): PinePart[] {
  const parts: PinePart[] = [];
  gltf.scene.updateWorldMatrix(true, true);
  gltf.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const baked = mesh.geometry.clone();
    baked.applyMatrix4(mesh.matrixWorld);
    const groups = baked.groups.length > 1 ? baked.groups : [{ start: 0, count: baked.getIndex()?.count ?? Infinity, materialIndex: 0 }];
    groups.forEach((group, index) => {
      const source = materials[group.materialIndex ?? index] ?? materials[0];
      const material = source.clone();
      if (source.name !== "Wood") {
        material.onBeforeCompile = injectTreeSnow;
        material.customProgramCacheKey = () => "pine-snow";
      }
      const geometry = baked.groups.length > 1 ? sliceGeometry(baked, group.start, group.count) : baked;
      parts.push({ geometry, material });
    });
  });
  return parts;
}

function buildTreeMatrices() {
  const rng = mulberry32(4242);
  const nav = getNavGrid();
  const half = WORLD_SIZE / 2;
  const dummy = new THREE.Object3D();
  const groups: THREE.Matrix4[][] = [[], [], []];
  for (let x = -half; x < half; x += TREE_SPACING) {
    for (let z = -half; z < half; z += TREE_SPACING) {
      const px = x + (rng() - 0.5) * TREE_SPACING * 0.9;
      const pz = z + (rng() - 0.5) * TREE_SPACING * 0.9;
      const density = terrain.forestAt(px, pz);
      if (density <= 0 || rng() > density * 0.85 || !nav.isPassable(px, pz, false)) continue;
      dummy.position.set(px, terrain.heightAt(px, pz) - 0.15, pz);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.setScalar(0.85 + rng() * 0.5);
      dummy.updateMatrix();
      const variant = Math.abs((Math.floor(px) * 3) ^ (Math.floor(pz) * 7)) % groups.length;
      groups[variant].push(dummy.matrix.clone());
    }
  }
  return groups;
}

function PinePatch({ gltf, matrices }: { gltf: GLTF; matrices: THREE.Matrix4[] }) {
  const parts = useMemo(() => pineParts(gltf), [gltf]);
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);

  useLayoutEffect(() => {
    for (const mesh of meshes.current) {
      if (!mesh) continue;
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [matrices, parts]);

  useEffect(
    () => () => {
      for (const part of parts) part.material.dispose();
    },
    [parts],
  );

  if (matrices.length === 0) return null;
  return parts.map((part, index) => (
    <instancedMesh
      key={index}
      ref={(mesh) => {
        meshes.current[index] = mesh;
      }}
      args={[part.geometry, part.material, matrices.length]}
      castShadow
      receiveShadow
      raycast={noRaycast}
    />
  ));
}

export function Forests() {
  const gltfs = useLoader(GLTFLoader, PINE_URLS);
  const groups = useMemo(() => buildTreeMatrices(), []);
  return (
    <>
      {gltfs.map((gltf, index) => (
        <PinePatch key={PINE_URLS[index]} gltf={gltf} matrices={groups[index]} />
      ))}
    </>
  );
}
