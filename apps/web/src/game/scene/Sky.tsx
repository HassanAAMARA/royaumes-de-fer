"use client";

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { fxEnabled } from "../debug/fxFlags";
import { seasonUniforms } from "../effects/seasonUniforms";
import { SUN_DIRECTION } from "./sun";

/** Ciels photographiques (Poly Haven, CC0) : crépuscule d'été, couvert d'hiver. */
const SKY_FILES = ["/textures/sky/summer_2k.hdr", "/textures/sky/winter_2k.hdr", "/textures/sky/summer_env_1k.hdr"];
const SKY_RADIUS = 1500;
const SUMMER_EXPOSURE = 0.7;
const WINTER_EXPOSURE = 0.66;
/** Part de lumière ambiante apportée par le ciel (reflets des armures, ombres débouchées). */
export const ENVIRONMENT_INTENSITY = 0.45;

/**
 * Couleur moyenne de l'horizon de chaque ciel (linéaire, exposition comprise) :
 * le brouillard prend cette teinte pour que le relief lointain se fonde dans le ciel.
 */
export const skyHorizon = {
  summer: new THREE.Color("#252a36"),
  winter: new THREE.Color("#4a5260"),
  ready: false,
};

const fogColor = { value: new THREE.Color() };

const glsl = String.raw;

const vertexShader = glsl`
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  gl_Position.z = gl_Position.w; // toujours au fond
}
`;

const fragmentShader = glsl`
const float SKY_SATURATION = 1.45;
const float SKY_CONTRAST = 0.6;
uniform sampler2D tSummer;
uniform sampler2D tWinter;
uniform float uSummerOffset;
uniform float uWinterOffset;
uniform float uSummerExposure;
uniform float uWinterExposure;
uniform float uWinter;
uniform vec3 uFogColor;
uniform vec3 uTint;
uniform float uSummerMean;
uniform float uWinterMean;
varying vec3 vDirection;

vec3 sampleSky(sampler2D tex, vec3 dir, float offset) {
  vec2 uv = vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5 + offset, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  return texture2D(tex, uv).rgb;
}

void main() {
  vec3 dir = normalize(vDirection);
  // Le relief masque l'horizon réel : on relève légèrement la ligne d'horizon de l'image.
  vec3 skyDir = normalize(vec3(dir.x, max(dir.y, 0.0) * 0.92 + 0.08, dir.z));
  vec3 summer = sampleSky(tSummer, skyDir, uSummerOffset) * uSummerExposure;
  vec3 winter = sampleSky(tWinter, skyDir, uWinterOffset) * uWinterExposure;
  vec3 color = mix(summer, winter, uWinter);
  // Étalonnage : couleurs plus riches, nuages plus contrastés (écart à la luminance moyenne du ciel),
  // puis teinte de la saison (dorée l'été, ambrée l'automne, bleutée l'hiver).
  float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(lum), color, SKY_SATURATION);
  float mean = mix(uSummerMean, uWinterMean, uWinter);
  color *= pow(clamp(lum / max(mean, 1e-4), 0.2, 4.0), SKY_CONTRAST);
  color *= uTint;
  // Voûte un peu plus profonde au zénith : l'œil lit un vrai dégradé jusqu'à l'horizon.
  color *= mix(vec3(1.0), vec3(0.62, 0.78, 1.05), smoothstep(0.2, 0.9, dir.y) * 0.7);
  // Brume d'horizon : raccord avec le brouillard qui noie le relief lointain.
  float haze = 1.0 - smoothstep(-0.02, 0.17, dir.y);
  color = mix(color, uFogColor, haze * 0.85);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

type HdrTexture = THREE.DataTexture & { image: { data: Uint16Array | Float32Array; width: number; height: number } };

const texel = (data: Uint16Array | Float32Array, i: number) =>
  data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i];

/** Position horizontale (u) du point le plus lumineux de l'hémisphère supérieur : le soleil de l'image. */
function findSunU(texture: HdrTexture) {
  const { data, width, height } = texture.image;
  let best = -1;
  let bestU = 0;
  for (let row = 0; row < height / 2; row += 2) {
    for (let col = 0; col < width; col += 2) {
      const i = (row * width + col) * 4;
      const lum = texel(data, i) * 0.2126 + texel(data, i + 1) * 0.7152 + texel(data, i + 2) * 0.0722;
      if (lum > best) {
        best = lum;
        bestU = (col + 0.5) / width;
      }
    }
  }
  return bestU;
}

/** Luminance moyenne de l'hémisphère supérieur, exposition comprise : pivot du contraste des nuages. */
function meanLuminance(texture: HdrTexture, exposure: number) {
  const { data, width, height } = texture.image;
  let sum = 0;
  let n = 0;
  for (let row = 0; row < height / 2; row += 2) {
    for (let col = 0; col < width; col += 4) {
      const i = (row * width + col) * 4;
      sum += texel(data, i) * 0.2126 + texel(data, i + 1) * 0.7152 + texel(data, i + 2) * 0.0722;
      n++;
    }
  }
  return (sum / n) * exposure;
}

/** Moyenne de la bande d'horizon (de 0° à 8° au-dessus). */
function horizonColor(texture: HdrTexture, exposure: number, out: THREE.Color) {
  const { data, width, height } = texture.image;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  const top = Math.floor(height * (0.5 - 8 / 180));
  for (let row = top; row < height / 2; row++) {
    for (let col = 0; col < width; col += 4) {
      const i = (row * width + col) * 4;
      r += texel(data, i);
      g += texel(data, i + 1);
      b += texel(data, i + 2);
      n++;
    }
  }
  out.setRGB((r / n) * exposure, (g / n) * exposure, (b / n) * exposure, THREE.LinearSRGBColorSpace);
  // Brume un peu plus sourde et moins teintée que le ciel : le relief lointain ne vire pas au rose.
  const grey = out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722;
  return out.lerp(new THREE.Color(grey, grey, grey), 0.2).multiplyScalar(0.8);
}

/** Décalage d'équirectangulaire qui place le soleil de l'image dans la direction du soleil de la scène. */
function sunOffset(texture: HdrTexture) {
  const sceneU = Math.atan2(SUN_DIRECTION.z, SUN_DIRECTION.x) / (2 * Math.PI) + 0.5;
  return findSunU(texture) - sceneU;
}

/** Le décalage d'alignement fait sortir u de [0, 1] : le panorama doit boucler. */
function wrapAround(texture: THREE.Texture) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
}

function createSkyMaterial(summer: HdrTexture, winter: HdrTexture) {
  wrapAround(summer);
  wrapAround(winter);
  horizonColor(summer, SUMMER_EXPOSURE, skyHorizon.summer);
  horizonColor(winter, WINTER_EXPOSURE, skyHorizon.winter);
  skyHorizon.ready = true;
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      tSummer: { value: summer },
      tWinter: { value: winter },
      uSummerOffset: { value: sunOffset(summer) },
      uWinterOffset: { value: sunOffset(winter) },
      uSummerExposure: { value: SUMMER_EXPOSURE },
      uWinterExposure: { value: WINTER_EXPOSURE },
      uWinter: seasonUniforms.uWinter,
      uFogColor: fogColor,
      uTint: seasonUniforms.uSkyTint,
      uSummerMean: { value: meanLuminance(summer, SUMMER_EXPOSURE) },
      uWinterMean: { value: meanLuminance(winter, WINTER_EXPOSURE) },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function Sky() {
  const [summer, winter, environmentSource] = useLoader(HDRLoader, SKY_FILES) as HdrTexture[];
  const get = useThree((s) => s.get);

  const material = useMemo(() => createSkyMaterial(summer, winter), [summer, winter]);

  // Éclairage d'ambiance : le ciel d'été préfiltré (PMREM) sert de carte d'environnement.
  useEffect(() => {
    if (!fxEnabled("env")) return;
    const { gl, scene } = get();
    const pmrem = new THREE.PMREMGenerator(gl);
    const environment = pmrem.fromEquirectangular(environmentSource).texture;
    scene.environment = environment;
    scene.environmentIntensity = ENVIRONMENT_INTENSITY;
    scene.environmentRotation.set(0, -sunOffset(environmentSource) * Math.PI * 2, 0);
    pmrem.dispose();
    return () => {
      scene.environment = null;
      environment.dispose();
    };
  }, [get, environmentSource]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera, scene }) => {
    scene.getObjectByName("realm-sky")?.position.copy(camera.position);
    if (scene.fog) fogColor.value.copy(scene.fog.color);
  });

  return (
    <mesh name="realm-sky" material={material} renderOrder={-10} frustumCulled={false} visible={fxEnabled("sky")}>
      <sphereGeometry args={[SKY_RADIUS, 48, 24]} />
    </mesh>
  );
}
