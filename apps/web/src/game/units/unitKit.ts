import type { UnitType } from "@realms/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/*
 * Figurines procédurales en mètres réels (un homme ≈ 1,8 m), face à +Z, pieds en y = 0.
 * Chaque type est découpé en trois géométries fusionnées : couleur principale de la Maison,
 * couleur secondaire, et pièces neutres (métal, cuir, bois, robe du cheval) en couleurs de sommets.
 *
 * Les jambes portent un attribut `aLimb` (sens du balancement, pivot y, pivot z) : le vertex
 * shader les fait pivoter pour la marche et le galop, sans casser l'instanciation GPU.
 */

const NEUTRAL = {
  metal: new THREE.Color("#a3aab3"),
  darkMetal: new THREE.Color("#4a4f55"),
  leather: new THREE.Color("#4a3423"),
  darkLeather: new THREE.Color("#2e2118"),
  wood: new THREE.Color("#6b4a2b"),
  skin: new THREE.Color("#c99a78"),
  horse: new THREE.Color("#4a3222"),
  mane: new THREE.Color("#1e1510"),
  hoof: new THREE.Color("#1a1a1a"),
  string: new THREE.Color("#e8e0c8"),
  fletching: new THREE.Color("#f0ece0"),
};

type Vec3 = [number, number, number];

interface PartSpec {
  geometry: THREE.BufferGeometry;
  position: Vec3;
  rotation?: Vec3;
  color?: THREE.Color;
  /** Membre articulé : sens du balancement (±1) et pivot (y, z) en coordonnées figurine. */
  limb?: [sign: number, pivotY: number, pivotZ: number];
}

function place({ geometry, position, rotation, color, limb }: PartSpec, withLimbs: boolean) {
  const g = geometry.toNonIndexed();
  if (rotation) g.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]);
  g.translate(...position);
  g.deleteAttribute("uv");
  const count = g.attributes.position.count;
  if (color) {
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  if (withLimbs) {
    const limbs = new Float32Array(count * 3);
    if (limb) for (let i = 0; i < limbs.length; i += 3) limbs.set(limb, i);
    g.setAttribute("aLimb", new THREE.BufferAttribute(limbs, 3));
  }
  geometry.dispose();
  return g;
}

function merge(parts: PartSpec[], withLimbs = false) {
  const geometry = mergeGeometries(parts.map((p) => place(p, withLimbs)));
  if (!geometry) throw new Error("Fusion de géométries impossible");
  geometry.computeBoundingSphere();
  return geometry;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (top: number, bottom: number, h: number, seg = 7) => new THREE.CylinderGeometry(top, bottom, h, seg);
const ball = (r: number) => new THREE.SphereGeometry(r, 8, 6);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg);

/** Bâton de longueur L incliné de `tilt` rad vers l'avant (+Z) autour de X, centré en `center`. */
function pole(center: Vec3, length: number, tilt: number, radius: number, color: THREE.Color): PartSpec {
  return { geometry: cyl(radius, radius, length, 5), position: center, rotation: [tilt, 0, 0], color };
}

/** Extrémité haute d'un bâton incliné : utile pour y planter une pointe. */
function poleTip([x, y, z]: Vec3, length: number, tilt: number, extra = 0): Vec3 {
  const half = length / 2 + extra;
  return [x, y + Math.cos(tilt) * half, z + Math.sin(tilt) * half];
}

/** Paire de jambes humaines articulées aux hanches. */
function humanLegs(color: THREE.Color, hip = 0.82): PartSpec[] {
  return [-1, 1].flatMap((side) => [
    { geometry: box(0.15, hip - 0.08, 0.17), position: [side * 0.11, hip / 2 + 0.04, 0] as Vec3, color, limb: [side, hip, 0] as [number, number, number] },
    { geometry: box(0.16, 0.08, 0.26), position: [side * 0.11, 0.04, 0.04] as Vec3, color: NEUTRAL.darkLeather, limb: [side, hip, 0] as [number, number, number] },
  ]);
}

export interface UnitGeometries {
  primary: THREE.BufferGeometry;
  secondary: THREE.BufferGeometry;
  neutral: THREE.BufferGeometry;
}

function buildInfantry(): UnitGeometries {
  // Lance tenue basse, pointe en avant : posture de combat.
  const spearCenter: Vec3 = [0.3, 1.2, 0.32];
  const spearLength = 2.7;
  const spearTilt = 1.0;

  return {
    primary: merge([
      { geometry: box(0.5, 0.62, 0.3), position: [0, 1.17, 0] }, // tabard
      { geometry: cyl(0.4, 0.4, 0.06, 14), position: [-0.34, 1.15, 0.24], rotation: [Math.PI / 2, 0, 0] }, // écu
    ]),
    secondary: merge([
      // Meuble héraldique peint sur l'écu : croix et umbo.
      { geometry: box(0.1, 0.62, 0.03), position: [-0.34, 1.15, 0.285] },
      { geometry: box(0.62, 0.1, 0.03), position: [-0.34, 1.15, 0.285] },
      { geometry: box(0.5, 0.08, 0.31), position: [0, 0.9, 0] }, // ceinture aux couleurs
      { geometry: box(0.12, 0.42, 0.31), position: [0, 1.2, 0.005] }, // bande du tabard
    ]),
    neutral: merge(
      [
        ...humanLegs(NEUTRAL.leather),
        { geometry: box(0.56, 0.16, 0.32), position: [0, 1.48, 0], color: NEUTRAL.metal }, // épaulières
        { geometry: box(0.12, 0.52, 0.13), position: [0.31, 1.2, 0.08], rotation: [-0.7, 0, 0], color: NEUTRAL.metal }, // bras de lance
        { geometry: box(0.12, 0.45, 0.13), position: [-0.3, 1.23, 0.1], rotation: [-0.5, 0, 0], color: NEUTRAL.metal }, // bras d'écu
        { geometry: ball(0.12), position: [0, 1.66, 0.01], color: NEUTRAL.skin },
        { geometry: cone(0.15, 0.3, 9), position: [0, 1.83, 0], color: NEUTRAL.metal }, // casque conique
        { geometry: cyl(0.152, 0.152, 0.06, 9), position: [0, 1.7, 0], color: NEUTRAL.darkMetal }, // bord du casque
        { geometry: box(0.03, 0.14, 0.03), position: [0, 1.65, 0.13], color: NEUTRAL.metal }, // nasal
        { geometry: cyl(0.43, 0.43, 0.03, 14), position: [-0.34, 1.15, 0.205], rotation: [Math.PI / 2, 0, 0], color: NEUTRAL.darkMetal }, // orle de l'écu
        { geometry: ball(0.07), position: [-0.34, 1.15, 0.29], color: NEUTRAL.metal }, // umbo
        pole(spearCenter, spearLength, spearTilt, 0.025, NEUTRAL.wood),
        { geometry: cone(0.05, 0.28, 5), position: poleTip(spearCenter, spearLength, spearTilt, 0.13), rotation: [spearTilt, 0, 0], color: NEUTRAL.metal },
      ],
      true,
    ),
  };
}

function buildArcher(): UnitGeometries {
  // Arc recourbé : poignée, branches inclinées vers l'avant, extrémités retournées.
  const bowX = -0.32;
  const bowZ = 0.28;
  const bow: PartSpec[] = [-1, 1].flatMap((s) => [
    { geometry: box(0.04, 0.5, 0.05), position: [bowX, 1.2 + s * 0.3, bowZ + 0.07] as Vec3, rotation: [s * 0.32, 0, 0] as Vec3, color: NEUTRAL.wood },
    { geometry: box(0.035, 0.18, 0.04), position: [bowX, 1.2 + s * 0.6, bowZ + 0.09] as Vec3, rotation: [-s * 0.7, 0, 0] as Vec3, color: NEUTRAL.darkLeather },
  ]);

  return {
    primary: merge([
      { geometry: box(0.52, 1.0, 0.05), position: [0, 1.0, -0.2], rotation: [0.12, 0, 0] }, // cape
      { geometry: cone(0.18, 0.36, 9), position: [0, 1.82, -0.03] }, // capuche
      { geometry: cyl(0.19, 0.2, 0.12, 9), position: [0, 1.62, -0.02] }, // collet
    ]),
    secondary: merge([
      { geometry: cyl(0.2, 0.25, 0.6, 8), position: [0, 1.18, 0] }, // tunique
      { geometry: box(0.48, 0.06, 0.34), position: [0, 0.92, 0] }, // ceinture
    ]),
    neutral: merge(
      [
        ...humanLegs(NEUTRAL.darkLeather),
        { geometry: ball(0.115), position: [0, 1.66, 0.04], color: NEUTRAL.skin },
        { geometry: box(0.11, 0.45, 0.12), position: [-0.25, 1.28, 0.16], rotation: [-1.2, 0, 0.2], color: NEUTRAL.leather }, // bras tendu
        { geometry: box(0.11, 0.42, 0.12), position: [0.2, 1.3, 0.1], rotation: [-0.9, 0, -0.2], color: NEUTRAL.leather }, // bras de corde
        { geometry: box(0.05, 0.16, 0.06), position: [bowX, 1.2, bowZ], color: NEUTRAL.darkLeather }, // poignée
        ...bow,
        { geometry: box(0.01, 1.22, 0.01), position: [bowX, 1.2, bowZ + 0.01], color: NEUTRAL.string }, // corde
        { geometry: cyl(0.075, 0.065, 0.6, 7), position: [0.14, 1.28, -0.22], rotation: [-0.3, 0, -0.25], color: NEUTRAL.leather }, // carquois
        { geometry: cone(0.09, 0.14, 6), position: [0.22, 1.62, -0.31], rotation: [-0.3, 0, -0.25], color: NEUTRAL.fletching }, // empennages
      ],
      true,
    ),
  };
}

function buildCavalry(): UnitGeometries {
  // Membres en diagonale (trot/galop) : antérieur gauche avec postérieur droit.
  const hip = 0.95;
  const legs: PartSpec[] = (
    [
      [-0.2, 0.68, 1],
      [0.2, 0.68, -1],
      [-0.2, -0.68, -1],
      [0.2, -0.68, 1],
    ] as const
  ).flatMap(([x, z, sign]) => [
    { geometry: box(0.13, hip - 0.1, 0.15), position: [x, hip / 2 + 0.05, z] as Vec3, color: NEUTRAL.horse, limb: [sign, hip, z] as [number, number, number] },
    { geometry: box(0.15, 0.1, 0.18), position: [x, 0.05, z + 0.02] as Vec3, color: NEUTRAL.hoof, limb: [sign, hip, z] as [number, number, number] },
  ]);

  // Lance de charge couchée, pointe vers l'avant.
  const lanceCenter: Vec3 = [0.3, 2.0, 0.75];
  const lanceLength = 3.6;
  const lanceTilt = 1.4;

  return {
    primary: merge([
      { geometry: box(0.72, 0.72, 1.74), position: [0, 1.14, 0] }, // caparaçon
      { geometry: box(0.36, 0.5, 0.42), position: [0, 1.6, 0.78], rotation: [0.55, 0, 0] }, // barde d'encolure
      { geometry: box(0.44, 0.56, 0.28), position: [0, 2.07, -0.15] }, // tabard du cavalier
    ]),
    secondary: merge([
      { geometry: box(0.74, 0.09, 1.76), position: [0, 0.8, 0] }, // bordure du caparaçon
      { geometry: box(0.74, 0.3, 0.3), position: [0, 1.15, 0] }, // bande héraldique
      { geometry: cyl(0.24, 0.24, 0.05, 12), position: [-0.3, 2.0, -0.1], rotation: [0, 0, Math.PI / 2] }, // écu
      { geometry: box(0.02, 0.22, 0.32), position: poleTip(lanceCenter, lanceLength, lanceTilt, -0.5), rotation: [lanceTilt - Math.PI / 2, 0, 0] }, // pennon
    ]),
    neutral: merge(
      [
        ...legs,
        { geometry: box(0.58, 0.5, 1.6), position: [0, 1.38, 0], color: NEUTRAL.horse }, // corps
        { geometry: box(0.28, 0.8, 0.32), position: [0, 1.82, 0.85], rotation: [0.55, 0, 0], color: NEUTRAL.horse }, // encolure
        { geometry: box(0.08, 0.7, 0.12), position: [0, 1.95, 0.72], rotation: [0.55, 0, 0], color: NEUTRAL.mane }, // crinière
        { geometry: box(0.22, 0.24, 0.56), position: [0, 2.08, 1.22], rotation: [0.6, 0, 0], color: NEUTRAL.horse }, // tête
        { geometry: cone(0.04, 0.12, 4), position: [-0.07, 2.32, 1.06], color: NEUTRAL.horse }, // oreilles
        { geometry: cone(0.04, 0.12, 4), position: [0.07, 2.32, 1.06], color: NEUTRAL.horse },
        { geometry: cyl(0.05, 0.1, 0.8, 5), position: [0, 1.2, -0.95], rotation: [-0.5, 0, 0], color: NEUTRAL.mane }, // queue
        { geometry: box(0.15, 0.4, 0.15), position: [-0.24, 1.72, -0.1], color: NEUTRAL.metal }, // jambes du cavalier
        { geometry: box(0.15, 0.4, 0.15), position: [0.24, 1.72, -0.1], color: NEUTRAL.metal },
        { geometry: box(0.5, 0.15, 0.3), position: [0, 2.38, -0.15], color: NEUTRAL.metal }, // épaulières
        { geometry: box(0.12, 0.46, 0.13), position: [0.3, 2.1, 0.0], rotation: [-1.2, 0, 0], color: NEUTRAL.metal }, // bras de lance
        { geometry: ball(0.12), position: [0, 2.55, -0.14], color: NEUTRAL.skin },
        { geometry: cone(0.15, 0.32, 9), position: [0, 2.73, -0.15], color: NEUTRAL.metal }, // casque conique
        { geometry: cyl(0.152, 0.152, 0.06, 9), position: [0, 2.59, -0.15], color: NEUTRAL.darkMetal },
        pole(lanceCenter, lanceLength, lanceTilt, 0.035, NEUTRAL.wood),
        { geometry: cone(0.06, 0.32, 5), position: poleTip(lanceCenter, lanceLength, lanceTilt, 0.15), rotation: [lanceTilt, 0, 0], color: NEUTRAL.metal },
        { geometry: cone(0.09, 0.2, 7), position: [0.3, 2.0 + Math.cos(lanceTilt) * 0.6, 0.75 + Math.sin(lanceTilt) * 0.6], rotation: [lanceTilt, 0, 0], color: NEUTRAL.darkMetal }, // garde de lance
      ],
      true,
    ),
  };
}

let kit: Record<UnitType, UnitGeometries> | null = null;

export function getUnitKit() {
  kit ??= { infantry: buildInfantry(), archer: buildArcher(), cavalry: buildCavalry() };
  return kit;
}

/* ------------------------------ Matériaux ------------------------------ */

/** Horloge commune des animations de marche (mise à jour une fois par image). */
export const gaitClock = { value: 0 };

export interface GaitUniforms {
  uGaitTime: { value: number };
  /** 0 au repos, 1 en marche : amplitude du balancement des jambes. */
  uGaitAmp: { value: number };
  /** Cadence en rad/s (pas ou galop). */
  uGaitFreq: { value: number };
}

const GAIT_VERTEX_HEAD = /* glsl */ `
attribute vec3 aLimb;
uniform float uGaitTime;
uniform float uGaitAmp;
uniform float uGaitFreq;
`;

const GAIT_VERTEX_BODY = /* glsl */ `
if (aLimb.x != 0.0 && uGaitAmp > 0.0) {
  float phase = float(gl_InstanceID) * 1.93;
  float swing = aLimb.x * uGaitAmp * 0.55 * sin(uGaitTime * uGaitFreq + phase);
  vec2 local = transformed.yz - aLimb.yz;
  float c = cos(swing);
  float s = sin(swing);
  transformed.yz = aLimb.yz + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
}
`;

/** Matériau des pièces neutres, propre à chaque régiment (uniformes de marche), programme partagé. */
export function createNeutralMaterial(): { material: THREE.MeshStandardMaterial; uniforms: GaitUniforms } {
  const uniforms: GaitUniforms = { uGaitTime: gaitClock, uGaitAmp: { value: 0 }, uGaitFreq: { value: 8 } };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${GAIT_VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${GAIT_VERTEX_BODY}`);
  };
  material.customProgramCacheKey = () => "unit-gait";
  material.userData.gait = uniforms;
  return { material, uniforms };
}

export function gaitUniformsOf(material: THREE.Material | THREE.Material[]): GaitUniforms | null {
  return Array.isArray(material) ? null : ((material.userData.gait as GaitUniforms | undefined) ?? null);
}

const houseMaterials = new Map<string, THREE.MeshStandardMaterial>();

/** Matériau partagé par couleur de Maison. */
export function getHouseMaterial(color: string) {
  let material = houseMaterials.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    houseMaterials.set(color, material);
  }
  return material;
}
