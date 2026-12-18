"use client";

import { getNavGrid, mulberry32, WORLD_SIZE } from "@realms/shared";
import { useLoader } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { seasonUniforms } from "../effects/seasonUniforms";
import { terrain } from "./heightmap";
import { getTreeTextures } from "./treeTextures";

/*
 * Forêts de sapins instanciées (modèles CC0 Quaternius), placées d'après la carte de forêts
 * partagée avec le serveur : c'est à leur orée que se dressent les campements des Héritiers en exil.
 */

const PINE_URLS = ["/models/trees/pine-0.glb", "/models/trees/pine-1.glb", "/models/trees/pine-2.glb"];
const TREE_SPACING = 4.6;
const noRaycast = () => {};

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];

/**
 * Ombre au pied : la base des arbres s'assombrit (ombre portée du couvert, terre), leur cime s'éclaircit
 * un peu. Atténuée l'hiver, où la neige éclaire le sous-bois. `height` : hauteur du modèle.
 */
function injectTreeShade(shader: Shader, height: number) {
  shader.uniforms.uWinter = seasonUniforms.uWinter;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vTreeY;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTreeY = position.y;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uWinter;\nvarying float vTreeY;")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
float treeBase = smoothstep(0.0, ${height.toFixed(2)} * 0.5, vTreeY);
float treeCrown = smoothstep(${height.toFixed(2)} * 0.55, ${height.toFixed(2)}, vTreeY);
diffuseColor.rgb *= mix(mix(0.38, 0.7, uWinter), 1.0, treeBase) * mix(1.0, 1.14, treeCrown);`,
    );
}

function injectTreeSnow(shader: Shader, height: number) {
  shader.uniforms.uSnowColor = seasonUniforms.uSnowColor;
  injectTreeShade(shader, height);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vTreeSnow;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTreeSnow = smoothstep(0.25, 0.8, normal.y);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform vec3 uSnowColor;\nvarying float vTreeSnow;")
    .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, vTreeSnow * uWinter * 0.9);");
}

/**
 * Détail procédural sans maillage ni lumière : l'écorce (sillons) ou les aiguilles (touffes) sont lues dans
 * une petite texture de niveaux de gris, projetée en cylindre autour de l'axe de l'arbre (coordonnées d'objet,
 * donc identiques d'une instance à l'autre mais à l'échelle de chacune). La même valeur module la couleur et
 * sert de hauteur pour un bump à base de dérivées d'écran (aucun échantillonnage de plus), estompé avec la distance.
 */
function injectTreeDetail(shader: Shader, kind: "bark" | "needles") {
  const bark = kind === "bark";
  const textures = getTreeTextures();
  shader.uniforms.uTreeMap = { value: bark ? textures.bark : textures.needles };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vTreeP;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTreeP = position;");
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      /* glsl */ `#include <common>
uniform sampler2D uTreeMap;
varying vec3 vTreeP;
float treeH;
float treeTex(vec3 p, float turns, float sy) {
  float a = atan(p.x, p.z) * 0.15915494;
  float b = fract(a);
  vec2 uvA = vec2(a * turns, p.y * sy);
  vec2 uvB = vec2(b * turns, p.y * sy);
  vec2 gxA = dFdx(uvA); vec2 gyA = dFdy(uvA);
  vec2 gxB = dFdx(uvB); vec2 gyB = dFdy(uvB);
  bool useA = fwidth(a) <= fwidth(b);
  return textureGrad(uTreeMap, useA ? uvA : uvB, useA ? gxA : gxB, useA ? gyA : gyB).r;
}`,
    )
    .replace(
      "#include <color_fragment>",
      bark
        ? /* glsl */ `#include <color_fragment>
treeH = treeTex(vTreeP, 2.0, 0.42);
diffuseColor.rgb *= mix(0.26, 1.2, treeH);`
        : /* glsl */ `#include <color_fragment>
treeH = treeTex(vTreeP, 9.0, 0.7) * 0.7 + treeTex(vTreeP, 2.0, 0.15) * 0.3;
diffuseColor.rgb *= mix(0.4, 1.3, treeH);`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      /* glsl */ `#include <normal_fragment_maps>
{
  float treeBumpFade = 1.0 - smoothstep(28.0, 70.0, length(vViewPosition));
  vec2 treeDh = vec2(dFdx(treeH), dFdy(treeH)) * ${bark ? "0.05" : "0.025"} * treeBumpFade;
  vec3 treeSx = dFdx(-vViewPosition);
  vec3 treeSy = dFdy(-vViewPosition);
  vec3 treeR1 = cross(treeSy, normal);
  vec3 treeR2 = cross(normal, treeSx);
  float treeDet = dot(treeSx, treeR1) * faceDirection;
  normal = normalize(abs(treeDet) * normal - sign(treeDet) * (treeDh.x * treeR1 + treeDh.y * treeR2));
}`,
    );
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
      // Le tronc ne porte pas de neige, mais s'assombrit lui aussi au pied.
      baked.computeBoundingBox();
      const height = Math.max(1, baked.boundingBox?.max.y ?? 1);
      const snowy = source.name !== "Wood";
      material.onBeforeCompile = (shader) => {
        if (snowy) injectTreeSnow(shader, height);
        else injectTreeShade(shader, height);
        injectTreeDetail(shader, snowy ? "needles" : "bark");
      };
      material.customProgramCacheKey = () => `${snowy ? "pine-snow-needles" : "pine-trunk-bark"}-${height.toFixed(2)}`;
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

const tint = new THREE.Color();

/** Variation de teinte propre à chaque arbre (déterministe, d'après sa position) : plus de forêt clonée. */
function treeTint(matrix: THREE.Matrix4, out: THREE.Color) {
  const x = matrix.elements[12];
  const z = matrix.elements[14];
  const hash = (k: number) => {
    const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
    return v - Math.floor(v);
  };
  const light = 0.74 + hash(1) * 0.4;
  // Légère dérive vers le jaune-vert ou le bleu-vert selon l'arbre.
  const drift = hash(2) - 0.5;
  return out.setRGB(light * (1 + drift * 0.16), light * (1 + hash(3) * 0.06), light * (1 - drift * 0.14));
}

function PinePatch({ gltf, matrices }: { gltf: GLTF; matrices: THREE.Matrix4[] }) {
  const parts = useMemo(() => pineParts(gltf), [gltf]);
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);

  useLayoutEffect(() => {
    for (const mesh of meshes.current) {
      if (!mesh) continue;
      matrices.forEach((matrix, index) => {
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, treeTint(matrix, tint));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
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
