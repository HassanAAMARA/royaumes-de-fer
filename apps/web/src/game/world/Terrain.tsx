"use client";

import { useTexture } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SEA_LEVEL, TERRAIN_SEGMENTS, WORLD_SIZE } from "../config/world";
import { fxEnabled } from "../debug/fxFlags";
import { seasonUniforms } from "../effects/seasonUniforms";
import { smoothstep } from "../utils/math";
import { terrain } from "./heightmap";

/**
 * Teintes d'herbe (grasse / sèche) de la direction artistique. La texture photographique
 * (moyenne mesurée : GRASS_TEXTURE_AVERAGE) est recolorée pour que sa moyenne tombe sur ces teintes.
 */
const GRASS_DARK = new THREE.Color("#3a4a22");
const GRASS_DRY = new THREE.Color("#6b6c38");
const GRASS_TEXTURE_AVERAGE = new THREE.Color("#978359");
/** Même principe pour la roche, ramenée vers un gris froid. */
const ROCK_TINT = new THREE.Color("#6a655c");
const ROCK_TEXTURE_AVERAGE = new THREE.Color("#6e5c34");
const rockTint = [ROCK_TINT.r / ROCK_TEXTURE_AVERAGE.r, ROCK_TINT.g / ROCK_TEXTURE_AVERAGE.g, ROCK_TINT.b / ROCK_TEXTURE_AVERAGE.b]
  .map((v) => (0.35 + 0.65 * v).toFixed(3))
  .join(", ");

/** Taille au sol (unités monde) d'une répétition des textures d'herbe, de terre et de neige. */
const GROUND_TILE = 6;
/** La roche est projetée sur les trois axes (falaises) avec un motif plus large. */
const ROCK_TILE = 14;
/** De combien d'unités la limite des neiges descend au cœur de l'hiver. */
const WINTER_SNOWLINE_DROP = 34;

const TEXTURES = {
  grass: "/textures/terrain/grass_diff.jpg",
  grassNormal: "/textures/terrain/grass_nor.jpg",
  dirt: "/textures/terrain/dirt_diff.jpg",
  dirtNormal: "/textures/terrain/dirt_nor.jpg",
  rock: "/textures/terrain/rock_diff.jpg",
  rockNormal: "/textures/terrain/rock_nor.jpg",
  snow: "/textures/terrain/snow_diff.jpg",
  snowNormal: "/textures/terrain/snow_nor.jpg",
};
type TerrainTextures = Record<keyof typeof TEXTURES, THREE.Texture>;

const glsl = String.raw;

/*
 * Mélange de quatre matières photographiques (Poly Haven, CC0) :
 * herbe teintée par l'humidité, terre (berges, cours), roche (pentes, sommets), neige.
 * La neige reste calculée dans le shader pour que sa limite descende en continu avec l'hiver.
 * Le mesh est à l'origine sans transformation : position locale = monde.
 */
const VERTEX_HEAD = glsl`
attribute float aSnowJitter;
attribute vec2 aLayers;
uniform float uWinter;
varying float vSnow;
varying vec2 vLayers;
varying vec3 vTerrainPos;
varying vec3 vTerrainNormal;
`;

const VERTEX_BODY = glsl`
{
  float north = clamp(-position.z / ${(WORLD_SIZE / 2).toFixed(1)}, 0.0, 1.0);
  float snowLine = mix(32.0, 5.0, pow(north, 1.4))
    - uWinter * ${WINTER_SNOWLINE_DROP.toFixed(1)}
    + aSnowJitter * 4.0;
  vSnow = smoothstep(snowLine, snowLine + 4.0, position.y)
    * smoothstep(0.35, 0.6, normal.y)
    * smoothstep(${(SEA_LEVEL + 0.3).toFixed(1)}, ${(SEA_LEVEL + 1.2).toFixed(1)}, position.y);
  vLayers = aLayers;
  vTerrainPos = position;
  vTerrainNormal = normal;
}
`;

const FRAGMENT_HEAD = glsl`
uniform sampler2D tGrass;
uniform sampler2D tDirt;
uniform sampler2D tRock;
uniform sampler2D tSnow;
uniform sampler2D tGrassNormal;
uniform sampler2D tDirtNormal;
uniform sampler2D tRockNormal;
uniform sampler2D tSnowNormal;
uniform vec3 uSnowColor;
varying float vSnow;
varying vec2 vLayers;
varying vec3 vTerrainPos;
varying vec3 vTerrainNormal;

/* Deux échelles mêlées : la répétition du motif disparaît à distance. */
vec3 groundSample(sampler2D tex, vec2 uv, float macro) {
  return mix(texture2D(tex, uv).rgb, texture2D(tex, uv * 0.23 + 0.37).rgb, macro);
}
`;

/* Les couches absentes ne sont pas échantillonnées (la majeure partie de l'écran n'est que de l'herbe). */
const MAP_FRAGMENT = glsl`
float dirtW = vLayers.x;
float rockW = vLayers.y;
vec3 ground = groundSample(tGrass, vMapUv, 0.45) * vColor.rgb;
if (dirtW > 0.004) ground = mix(ground, groundSample(tDirt, vMapUv, 0.35), dirtW);
if (rockW > 0.004) {
  vec3 triW = pow(abs(normalize(vTerrainNormal)), vec3(4.0));
  triW /= triW.x + triW.y + triW.z;
  vec3 rockPos = vTerrainPos / ${ROCK_TILE.toFixed(1)};
  vec3 rockColor = (texture2D(tRock, rockPos.zy).rgb * triW.x
    + texture2D(tRock, rockPos.xz).rgb * triW.y
    + texture2D(tRock, rockPos.xy).rgb * triW.z) * vec3(${rockTint});
  ground = mix(ground, rockColor, rockW);
}
if (vSnow > 0.004) ground = mix(ground, texture2D(tSnow, vMapUv).rgb * uSnowColor * 1.15, vSnow);
diffuseColor.rgb = ground;
`;

const ROUGHNESS_FRAGMENT = glsl`
float roughnessFactor = mix(mix(mix(0.97, 0.92, dirtW), 0.86, rockW), 0.62, vSnow);
`;

const NORMAL_FRAGMENT = glsl`
vec3 nGround = texture2D(tGrassNormal, vNormalMapUv).xyz * 2.0 - 1.0;
if (dirtW > 0.004) nGround = mix(nGround, texture2D(tDirtNormal, vNormalMapUv).xyz * 2.0 - 1.0, dirtW);
if (rockW > 0.004) nGround = mix(nGround, texture2D(tRockNormal, vNormalMapUv * ${(GROUND_TILE / ROCK_TILE).toFixed(3)}).xyz * 2.0 - 1.0, rockW);
if (vSnow > 0.004) nGround = mix(nGround, texture2D(tSnowNormal, vNormalMapUv).xyz * 2.0 - 1.0, vSnow);
nGround.xy *= normalScale;
normal = normalize(tbn * normalize(nGround));
`;

type CompiledShader = Parameters<THREE.Material["onBeforeCompile"]>[0];

function createTerrainMaterial(textures: TerrainTextures) {
  prepareTextures(textures);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    // Active les UV et le repère tangent ; le shader échantillonne lui-même toutes les couches.
    map: textures.grass,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 1,
  });
  material.onBeforeCompile = (shader: CompiledShader) => {
    Object.assign(shader.uniforms, {
      uWinter: seasonUniforms.uWinter,
      uSnowColor: seasonUniforms.uSnowColor,
      tGrass: { value: textures.grass },
      tDirt: { value: textures.dirt },
      tRock: { value: textures.rock },
      tSnow: { value: textures.snow },
      tGrassNormal: { value: textures.grassNormal },
      tDirtNormal: { value: textures.dirtNormal },
      tRockNormal: { value: textures.rockNormal },
      tSnowNormal: { value: textures.snowNormal },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <map_fragment>", MAP_FRAGMENT)
      .replace("#include <color_fragment>", "")
      .replace("#include <roughnessmap_fragment>", ROUGHNESS_FRAGMENT)
      .replace("#include <normal_fragment_maps>", NORMAL_FRAGMENT);
  };
  return material;
}

function prepareTextures(textures: TerrainTextures) {
  const repeat = WORLD_SIZE / GROUND_TILE;
  for (const [key, texture] of Object.entries(textures)) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    texture.colorSpace = key.endsWith("Normal") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    // Seuls la carte de couleur et la carte de normales « officielles » portent la répétition (vMapUv, vNormalMapUv).
    texture.repeat.set(repeat, repeat);
    texture.needsUpdate = true;
  }
}

function buildTerrainGeometry() {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, terrain.heightAt(positions.getX(i), positions.getZ(i)));
  }
  geometry.computeVertexNormals();

  const normals = geometry.attributes.normal as THREE.BufferAttribute;
  const tints = new Float32Array(positions.count * 3);
  const layers = new Float32Array(positions.count * 2);
  const snowJitter = new Float32Array(positions.count);
  const color = new THREE.Color();

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const flatness = normals.getY(i);

    // Facteur de recoloration de la texture : plus sombre et grasse là où il pleut.
    color.lerpColors(GRASS_DARK, GRASS_DRY, smoothstep(-0.4, 0.6, terrain.moistureAt(x, z)));
    tints[i * 3] = color.r / GRASS_TEXTURE_AVERAGE.r;
    tints[i * 3 + 1] = color.g / GRASS_TEXTURE_AVERAGE.g;
    tints[i * 3 + 2] = color.b / GRASS_TEXTURE_AVERAGE.b;

    let dirt = 1 - smoothstep(SEA_LEVEL + 0.2, SEA_LEVEL + 1.8, y);
    for (const p of terrain.plateaus) {
      const d = Math.hypot(x - p.x, z - p.z);
      dirt = Math.max(dirt, (1 - smoothstep(p.radius * 0.6, p.radius * 1.1, d)) * 0.85);
    }
    layers[i * 2] = dirt;
    layers[i * 2 + 1] = Math.max(smoothstep(0.86, 0.7, flatness), smoothstep(20, 30, y));
    // Bruit plus fin que l'humidité : bords de neige irréguliers.
    snowJitter[i] = terrain.moistureAt(x * 2.7 + 100, z * 2.7);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute("aLayers", new THREE.BufferAttribute(layers, 2));
  geometry.setAttribute("aSnowJitter", new THREE.BufferAttribute(snowJitter, 1));
  return geometry;
}

interface TerrainProps {
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerUp?: (event: ThreeEvent<PointerEvent>) => void;
}

export function Terrain({ onPointerDown, onPointerUp }: TerrainProps) {
  const textures = useTexture(TEXTURES) as unknown as TerrainTextures;
  const geometry = useMemo(() => buildTerrainGeometry(), []);
  const material = useMemo(
    () => (fxEnabled("pbr") ? createTerrainMaterial(textures) : new THREE.MeshStandardMaterial({ vertexColors: true, color: "#55592e", roughness: 0.95 })),
    [textures],
  );

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  return <mesh geometry={geometry} material={material} receiveShadow castShadow onPointerDown={onPointerDown} onPointerUp={onPointerUp} />;
}
