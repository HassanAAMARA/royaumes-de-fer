import type { Heraldry } from "@realms/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getSharedCapeTexture } from "@/heraldry/bannerTexture";

/** Hauteur du drap, du col à l'ourlet, dans le repère du modèle (avant l'échelle du Seigneur). */
const CAPE_HEIGHT = 0.74;
const CAPE_TOP = 0.26;
const CAPE_HEM = 0.4;
const COLS = 14;
const ROWS = 18;

/**
 * Cape en trapèze : étroite au col (qui remonte vers les épaules), large à l'ourlet.
 * Le drap est plat ici ; les plis, le poids et le vent sont dans le vertex shader,
 * pour que l'éclairage et l'ombre suivent le tissu.
 */
export function createCapeGeometry() {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stride = COLS + 1;
  for (let row = 0; row <= ROWS; row++) {
    const v = row / ROWS;
    const width = CAPE_TOP + (CAPE_HEM - CAPE_TOP) * v;
    for (let col = 0; col <= COLS; col++) {
      const u = col / COLS;
      const across = u - 0.5;
      const collar = (1 - v) * 0.015;
      // Les coins de l'ourlet remontent : le bas n'est pas un rectangle coupé droit.
      const hemRound = v * v * across * across * 4 * 0.07;
      positions.push(across * width, -v * CAPE_HEIGHT + collar + hemRound, 0);
      uvs.push(u, 1 - v);
    }
  }
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const a = row * stride + col;
      const b = a + stride;
      const d = a + 1;
      const e = b + 1;
      indices.push(a, b, d, b, e, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  // Face avant tournée vers l'arrière : le blason se lit, non inversé, depuis la caméra d'épaule.
  geometry.rotateY(Math.PI);
  geometry.computeVertexNormals();
  return geometry;
}

const CAPE_VERTEX = /* glsl */ `
uniform float uCapeTime;
uniform float uCapeFlow;
vec3 capeOffset(vec2 p) {
  float v = clamp(-p.y / ${CAPE_HEIGHT.toFixed(2)}, 0.0, 1.0);
  float pin = smoothstep(0.0, 0.2, v);
  float xNorm = clamp(p.x / 0.2, -1.0, 1.0);
  // Plis verticaux, collés au dos. Les bords reviennent vers les flancs au lieu de s'ouvrir.
  float folds = sin(xNorm * 9.42) * 0.012 * v + sin(xNorm * 4.2 + 0.5) * 0.008 * v;
  float sway = sin(uCapeTime * (0.7 + uCapeFlow * 1.6) + xNorm * 0.8);
  float wrap = smoothstep(0.4, 1.0, abs(xNorm)) * 0.045 * v;
  float trail = v * v * (0.035 + 0.2 * uCapeFlow) * (1.0 - 0.55 * abs(xNorm));
  float z = pin * (folds + sway * (0.008 + 0.035 * uCapeFlow) * v - wrap) + trail;
  return vec3(-p.x * 0.16 * v, max(z, 0.0) * 0.22 * v, -z);
}
float capeRidge(vec2 p) {
  float v = clamp(-p.y / ${CAPE_HEIGHT.toFixed(2)}, 0.0, 1.0);
  float xNorm = clamp(p.x / 0.2, -1.0, 1.0);
  float ridge = sin(xNorm * 9.42) * 0.5 + 0.5;
  return mix(1.0, ridge, smoothstep(0.08, 0.5, v) * 0.45);
}
`;

function injectCapeWind(
  shader: { vertexShader: string; uniforms: Record<string, { value: number }> },
  time: { value: number },
  flow: { value: number },
  shade: boolean,
) {
  shader.uniforms.uCapeTime = time;
  shader.uniforms.uCapeFlow = flow;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${shade ? "varying float vCapeRidge;\n" : ""}${CAPE_VERTEX}`)
    .replace(
      "#include <beginnormal_vertex>",
      /* glsl */ `
      vec3 capeO = capeOffset(position.xy);
      vec3 capeX = capeOffset(position.xy + vec2(0.012, 0.0)) - capeO + vec3(0.012, 0.0, 0.0);
      vec3 capeY = capeOffset(position.xy + vec2(0.0, 0.012)) - capeO + vec3(0.0, 0.012, 0.0);
      vec3 objectNormal = normalize(cross(capeY, capeX));
      #ifdef USE_TANGENT
      vec3 objectTangent = vec3(tangent.xyz);
      #endif
      `,
    )
    .replace(
      "#include <begin_vertex>",
      `vec3 transformed = position + capeOffset(position.xy);${shade ? "\nvCapeRidge = capeRidge(position.xy);" : ""}`,
    );
}

export interface CapeCloth {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  depth: THREE.MeshDepthMaterial;
  time: { value: number };
  flow: { value: number };
}

/** Laine mate, envers plus sombre, ombre qui suit les plis. Une seule cape à l'écran. */
export function createCapeCloth(heraldry: Heraldry): CapeCloth {
  const time = { value: 0 };
  const flow = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    map: getSharedCapeTexture(heraldry),
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    injectCapeWind(shader, time, flow, true);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCapeRidge;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
      diffuseColor.rgb *= mix(0.78, 1.06, vCapeRidge);
      if (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.36, 0.32, 0.3);`,
      );
  };
  material.customProgramCacheKey = () => "lord-cape-cloth-c";

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => injectCapeWind(shader, time, flow, false);
  depth.customProgramCacheKey = () => "lord-cape-depth-c";
  return { geometry: createCapeGeometry(), material, depth, time, flow };
}

/** Avance le temps et lisse le vent (la course met un instant à gonfler la cape). */
export function setCapeMotion(cape: CapeCloth, seconds: number, targetFlow: number, delta: number) {
  cape.time.value = seconds;
  cape.flow.value += (targetFlow - cape.flow.value) * Math.min(1, delta * 2.5);
}

let clasp: THREE.BufferGeometry | null = null;

/** Fibule : un anneau et son ardillon, au col. */
export function getCapeClasp() {
  if (!clasp) {
    const ring = new THREE.TorusGeometry(0.026, 0.007, 6, 12).rotateX(Math.PI / 2);
    const pin = new THREE.CylinderGeometry(0.005, 0.005, 0.055, 5).rotateZ(0.5).translate(0.012, -0.012, 0);
    clasp = mergeGeometries([ring, pin]);
    ring.dispose();
    pin.dispose();
  }
  return clasp;
}
