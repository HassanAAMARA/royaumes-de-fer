import { useSyncExternalStore } from "react";
import * as THREE from "three";

/*
 * Fantassins animés : chevalier CC0 (Quaternius) dont les clips sont « cuits » dans une texture entière
 * (x, y, z quantifiés + normale octaédrale, une ligne par image). Le vertex shader lit deux lignes et les mélange :
 * pas d'os, pas de squelette par soldat, donc l'instanciation GPU reste intacte (un seul appel de dessin par régiment).
 * Fabriqué par `npm run soldiers` (scripts/build-infantry.mjs).
 */

export const SOLDIER_CLIP = { idle: 0, walk: 1, attack: 3, block: 5 } as const;

interface SoldierMeta {
  vertices: number;
  indices: number;
  frames: number;
  clips: { name: string; start: number; frames: number; duration: number }[];
  boundsMin: [number, number, number];
  boundsSize: [number, number, number];
  layout: Record<"color" | "index" | "animation", { offset: number; bytes: number }>;
}

export interface SoldierAssets {
  geometry: THREE.BufferGeometry;
  animation: THREE.DataTexture;
  boundsMin: THREE.Vector3;
  boundsSize: THREE.Vector3;
  /** Par clip : (première ligne, nombre d'images, 1 / durée, 0). */
  clipTable: THREE.Vector4[];
}

/** Capacité des attributs par instance (le plus gros régiment d'infanterie en compte 30). */
const MAX_INSTANCES = 64;

/** Soldats animés disponibles (un modèle cuit par arme). */
export type SoldierKind = "infantry" | "archer" | "cavalry";

async function loadAssets(kind: SoldierKind): Promise<SoldierAssets> {
  const base = "/models/soldiers/";
  const [metaResponse, binResponse] = await Promise.all([fetch(`${base}${kind}.json`), fetch(`${base}${kind}.bin`)]);
  if (!metaResponse.ok || !binResponse.ok) throw new Error(`Modèle « ${kind} » introuvable`);
  const meta = (await metaResponse.json()) as SoldierMeta;
  const buffer = await binResponse.arrayBuffer();
  const { layout, vertices, frames } = meta;

  const color = new Uint8Array(buffer, layout.color.offset, vertices * 4).slice();
  const index = new Uint16Array(buffer, layout.index.offset, meta.indices).slice();
  const animation = new Uint16Array(buffer, layout.animation.offset, frames * vertices * 4).slice();

  const geometry = new THREE.BufferGeometry();
  // La position et la normale réelles viennent de la texture ; ces attributs ne servent qu'à valider le dessin.
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(color, 4, false));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const phase = new Float32Array(MAX_INSTANCES);
  for (let i = 0; i < MAX_INSTANCES; i++) phase[i] = (i * 0.6180339887) % 1;
  geometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
  // Les soldats se balancent et brandissent leurs armes : on élargit la boîte pour ne jamais les couper.
  // Le cheval est long et la lance dépasse : la sphère de la cavalerie est plus large.
  geometry.boundingSphere = kind === "cavalry" ? new THREE.Sphere(new THREE.Vector3(0, 1.15, 0.15), 3.4) : new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);

  const texture = new THREE.DataTexture(animation, vertices, frames, THREE.RGBAIntegerFormat, THREE.UnsignedShortType);
  texture.internalFormat = "RGBA16UI";
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;

  const clipTable = meta.clips.map((c) => new THREE.Vector4(c.start, c.frames, 1 / c.duration, 0));
  while (clipTable.length < 8) clipTable.push(new THREE.Vector4(0, 1, 1, 0));
  return { geometry, animation: texture, boundsMin: new THREE.Vector3(...meta.boundsMin), boundsSize: new THREE.Vector3(...meta.boundsSize), clipTable };
}

/* --------------------------- Chargement (singleton par modèle) --------------------------- */

const loaded = new Map<SoldierKind, SoldierAssets>();
const loading = new Map<SoldierKind, Promise<void>>();
const listeners = new Set<() => void>();

function startLoading(kind: SoldierKind) {
  if (loading.has(kind)) return;
  loading.set(
    kind,
    loadAssets(kind)
      .then((assets) => {
        loaded.set(kind, assets);
        for (const listener of listeners) listener();
      })
      .catch((error) => console.warn(`Soldats animés « ${kind} » indisponibles, figurines simples conservées :`, error)),
  );
}

/** Modèle animé d'une arme, ou null tant qu'il charge (ou s'il est introuvable). `kind` nul : rien à charger. */
export function useSoldierAssets(kind: SoldierKind | null): SoldierAssets | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      if (kind) startLoading(kind);
      return () => {
        listeners.delete(listener);
      };
    },
    () => (kind ? (loaded.get(kind) ?? null) : null),
    () => null,
  );
}
/* --------------------------- Matériaux ---------------------------- */

export interface SoldierUniforms {
  uTime: { value: number };
  uClipA: { value: number };
  uClipB: { value: number };
  uBlend: { value: number };
  uPrimary: { value: THREE.Color };
  uSecondary: { value: THREE.Color };
  uVat: { value: THREE.Texture };
  uBoundsMin: { value: THREE.Vector3 };
  uBoundsSize: { value: THREE.Vector3 };
  uClipTable: { value: THREE.Vector4[] };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aColor;
attribute float aPhase;
uniform highp usampler2D uVat;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsSize;
uniform vec4 uClipTable[8];
uniform float uTime;
uniform float uClipA;
uniform float uClipB;
uniform float uBlend;
flat varying float vMask;
varying vec3 vBase;

void vatFetch(int v, int row, out vec3 p, out vec3 n) {
  uvec4 t = texelFetch(uVat, ivec2(v, row), 0);
  p = uBoundsMin + vec3(t.xyz) * (uBoundsSize / 65535.0);
  vec2 e = vec2(float(t.w & 255u), float(t.w >> 8u)) / 127.5 - 1.0;
  n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
  n = normalize(n);
}

void vatSample(float clip, out vec3 p, out vec3 n) {
  // Clip 3 (attaque) : la moitié des soldats frappent de taille, l'autre sautent (clip 4).
  if (clip > 2.5 && clip < 3.5 && aPhase > 0.5) clip = 4.0;
  vec4 info = uClipTable[int(clip + 0.5)];
  float f = fract((uTime + aPhase * 7.0) * info.z) * info.y;
  float i0 = floor(f);
  float w = f - i0;
  float i1 = mod(i0 + 1.0, info.y);
  vec3 p0; vec3 n0; vec3 p1; vec3 n1;
  vatFetch(gl_VertexID, int(info.x + i0), p0, n0);
  vatFetch(gl_VertexID, int(info.x + i1), p1, n1);
  p = mix(p0, p1, w);
  n = mix(n0, n1, w);
}

void vatEval(out vec3 p, out vec3 n) {
  vatSample(uClipA, p, n);
  if (uBlend > 0.001) {
    vec3 p2;
    vec3 n2;
    vatSample(uClipB, p2, n2);
    p = mix(p, p2, uBlend);
    n = mix(n, n2, uBlend);
  }
  vMask = aColor.a;
  vBase = aColor.rgb / 255.0;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uSecondary;
flat varying float vMask;
varying vec3 vBase;
`;

/** Met à jour l'horloge et les clips d'un régiment (appelé à chaque image). */
export function setSoldierState(uniforms: SoldierUniforms, time: number, clip: number, previousClip: number, blend: number) {
  uniforms.uTime.value = time;
  uniforms.uClipA.value = clip;
  uniforms.uClipB.value = previousClip;
  uniforms.uBlend.value = blend;
}

/** Matériau d'un régiment : couleurs de Maison et horloge d'animation propres, programme partagé. */
export function createSoldierMaterials(assets: SoldierAssets, primary: string, secondary: string) {
  const uniforms: SoldierUniforms = {
    uTime: { value: 0 },
    uClipA: { value: SOLDIER_CLIP.idle },
    uClipB: { value: SOLDIER_CLIP.idle },
    uBlend: { value: 0 },
    uPrimary: { value: new THREE.Color(primary) },
    uSecondary: { value: new THREE.Color(secondary) },
    uVat: { value: assets.animation },
    uBoundsMin: { value: assets.boundsMin },
    uBoundsSize: { value: assets.boundsSize },
    uClipTable: { value: assets.clipTable },
  };

  const material = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <beginnormal_vertex>", "vec3 vatP;\nvec3 vatN;\nvatEval(vatP, vatN);\nvec3 objectNormal = vatN;")
      .replace("#include <begin_vertex>", "vec3 transformed = vatP;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          // Couleur de sommet en sRGB : conversion approchée vers le linéaire.
          vec3 linearBase = pow(vBase, vec3(2.2));
          if (vMask > 1.5) diffuseColor.rgb = uSecondary * linearBase.r;
          else if (vMask > 0.5) diffuseColor.rgb = uPrimary * linearBase.r;
          else diffuseColor.rgb = linearBase;
        }`,
      );
  };
  material.customProgramCacheKey = () => "soldier-vat";

  // Ombres : la profondeur doit suivre l'animation, sinon l'ombre serait celle de la pose de repos.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", "vec3 vatP;\nvec3 vatN;\nvatEval(vatP, vatN);\nvec3 transformed = vatP;");
  };
  depth.customProgramCacheKey = () => "soldier-vat-depth";

  return {
    material,
    depth,
    uniforms,
    dispose() {
      material.dispose();
      depth.dispose();
    },
  };
}


