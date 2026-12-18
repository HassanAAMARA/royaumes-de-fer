import type { Heraldry } from "@realms/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createWoodTexture, getSharedFlagTexture } from "@/heraldry/flagTexture";

/** Hauteur de la hampe, bannière comprise (le fer de lance dépasse de ~0,6 m). */
export const POLE_HEIGHT = 5.5;
const BAR_LENGTH = 2.45;
const BAR_Y = POLE_HEIGHT - 0.4;
export const CLOTH_WIDTH = 2.3;
export const CLOTH_HEIGHT = 1.56;
const CLOTH_COLUMNS = 8;
const CLOTH_ROWS = 6;

/** Bois sombre : hampe effilée et barre transversale d'où pend l'oriflamme (une seule géométrie). */
function createWoodGeometry() {
  const pole = new THREE.CylinderGeometry(0.052, 0.078, POLE_HEIGHT, 8, 1).translate(0, POLE_HEIGHT / 2, 0);
  const bar = new THREE.CylinderGeometry(0.032, 0.032, BAR_LENGTH, 6, 1)
    .rotateZ(Math.PI / 2)
    .translate(BAR_LENGTH / 2 - 0.1, BAR_Y, 0);
  // Pied de la hampe : un manchon plus épais, pour qu'elle ne sorte pas du sol comme un fil.
  const foot = new THREE.CylinderGeometry(0.085, 0.095, 0.5, 8, 1).translate(0, 0.25, 0);
  const geometry = mergeGeometries([pole, bar, foot]);
  for (const part of [pole, bar, foot]) part.dispose();
  // L'UV de la hampe : le fil du bois court dans la longueur.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2.2);
  return geometry;
}

/** Métal doré : collier, fer de lance, pommeaux de la barre et anneaux d'attache du drap. */
function createGoldGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.CylinderGeometry(0.088, 0.07, 0.16, 8, 1).translate(0, POLE_HEIGHT + 0.02, 0));
  parts.push(new THREE.SphereGeometry(0.1, 8, 6).translate(0, POLE_HEIGHT + 0.14, 0));
  // Fer de lance doré.
  parts.push(new THREE.ConeGeometry(0.1, 0.55, 6, 1).translate(0, POLE_HEIGHT + 0.46, 0));
  // Pommeau au bout de la barre et bague à la hampe.
  parts.push(new THREE.SphereGeometry(0.07, 8, 6).translate(BAR_LENGTH - 0.1, BAR_Y, 0));
  parts.push(new THREE.TorusGeometry(0.085, 0.022, 5, 8).rotateX(Math.PI / 2).translate(0, BAR_Y, 0));
  parts.push(new THREE.TorusGeometry(0.085, 0.022, 5, 8).rotateX(Math.PI / 2).translate(0, POLE_HEIGHT - 1.8, 0));
  // Anneaux qui tiennent le drap à la barre.
  for (let i = 0; i < 4; i++) {
    const x = 0.3 + (i * (CLOTH_WIDTH - 0.4)) / 3;
    parts.push(new THREE.TorusGeometry(0.06, 0.016, 5, 8).rotateY(Math.PI / 2).translate(x, BAR_Y, 0));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

/** Drap subdivisé 8×6, ancré à la barre (haut) et à la hampe (gauche), libre en bas et à droite. */
function createClothGeometry() {
  const geometry = new THREE.PlaneGeometry(CLOTH_WIDTH, CLOTH_HEIGHT, CLOTH_COLUMNS, CLOTH_ROWS);
  // Coin haut-gauche à l'origine, le drap pend vers −Y.
  geometry.translate(CLOTH_WIDTH / 2, -CLOTH_HEIGHT / 2, 0);
  return geometry;
}

interface BannerShared {
  wood: THREE.BufferGeometry;
  gold: THREE.BufferGeometry;
  cloth: THREE.BufferGeometry;
  woodMaterial: THREE.MeshStandardMaterial;
  goldMaterial: THREE.MeshStandardMaterial;
}

let shared: BannerShared | null = null;

/** Géométries et matériaux communs à tous les régiments (créés au premier affichage). */
export function getBannerKit(): BannerShared {
  if (!shared) {
    shared = {
      wood: createWoodGeometry(),
      gold: createGoldGeometry(),
      cloth: createClothGeometry(),
      woodMaterial: new THREE.MeshStandardMaterial({ map: createWoodTexture(), roughness: 0.78, metalness: 0 }),
      goldMaterial: new THREE.MeshStandardMaterial({ color: "#d3a63f", roughness: 0.32, metalness: 0.85 }),
    };
  }
  return shared;
}

const WIND_VERTEX_COMMON = /* glsl */ `
uniform float uFlagTime;
uniform float uFlagPhase;
float flagWave(vec2 p) {
  float kx = clamp(p.x / ${CLOTH_WIDTH.toFixed(2)}, 0.0, 1.0);
  float ky = clamp(-p.y / ${CLOTH_HEIGHT.toFixed(2)}, 0.0, 1.0);
  // Les ondes s'amplifient de la hampe (ancrée) vers le bord libre, et de la barre vers l'ourlet.
  float amplitude = kx * kx * 0.9 + ky * ky * 0.3;
  float wave = sin(p.x * 3.1 - uFlagTime * 3.4 + uFlagPhase + p.y * 1.3) * 0.2
             + sin(p.x * 6.2 - uFlagTime * 5.6 + uFlagPhase * 1.7 - p.y * 2.1) * 0.065
             + sin(p.y * 4.4 - uFlagTime * 2.3 + uFlagPhase) * 0.035;
  return wave * amplitude;
}
`;

export interface FlagMaterial {
  material: THREE.MeshStandardMaterial;
  time: { value: number };
}

/** Matériau du drap d'une Maison : tissu mat (roughness 0,85), découpe alpha des franges, vent au vertex shader. */
export function createFlagMaterial(heraldry: Heraldry, phase: number): FlagMaterial {
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    map: getSharedFlagTexture(heraldry),
    roughness: 0.85,
    metalness: 0,
    side: THREE.DoubleSide,
    alphaTest: 0.5,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = time;
    shader.uniforms.uFlagPhase = { value: phase };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${WIND_VERTEX_COMMON}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        float flagZ = flagWave(position.xy);
        float flagZx = flagWave(position.xy + vec2(0.06, 0.0));
        float flagZy = flagWave(position.xy + vec2(0.0, 0.06));
        vec3 objectNormal = normalize(vec3(-(flagZx - flagZ) / 0.06, -(flagZy - flagZ) / 0.06, 1.0));
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif
        `,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 transformed = vec3(position);
        transformed.z += flagZ;
        // Le drap ne s'allonge pas : il se rapproche de la hampe quand il ondule.
        transformed.x -= abs(flagZ) * 0.18 * (transformed.x / ${CLOTH_WIDTH.toFixed(2)});
        `,
      );
  };
  // Programme partagé entre tous les drapeaux : seules les uniformes (temps, phase) diffèrent.
  material.customProgramCacheKey = () => "regiment-flag-wind";
  return { material, time };
}

/** Avance le temps du vent (fonction à part : le matériau vient d'un hook). */
export function setFlagTime(flag: FlagMaterial, seconds: number) {
  flag.time.value = seconds;
}
