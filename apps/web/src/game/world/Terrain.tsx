"use client";

import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SEA_LEVEL, TERRAIN_SEGMENTS, WORLD_SIZE } from "../config/world";
import { seasonUniforms } from "../effects/seasonUniforms";
import { createGroundDetailTexture } from "../textures/procedural";
import { smoothstep } from "../utils/math";
import { terrain } from "./heightmap";

const PALETTE = {
  mud: new THREE.Color("#5c5236"),
  courtyard: new THREE.Color("#4a4031"),
  grassDark: new THREE.Color("#2f3b1d"),
  grassDry: new THREE.Color("#55592e"),
  rock: new THREE.Color("#57524b"),
};

/** De combien d'unités la limite des neiges descend au cœur de l'hiver. */
const WINTER_SNOWLINE_DROP = 34;

const glsl = String.raw;

/*
 * La neige est calculée dans le shader (et non dans les couleurs de sommets)
 * pour que sa limite puisse descendre en continu avec l'hiver.
 * Le mesh est à l'origine sans transformation : position locale = monde.
 */
const SNOW_VERTEX_HEAD = glsl`
attribute float aSnowJitter;
uniform float uWinter;
varying float vSnow;
`;

const SNOW_VERTEX_BODY = glsl`
{
  float north = clamp(-position.z / ${(WORLD_SIZE / 2).toFixed(1)}, 0.0, 1.0);
  float snowLine = mix(32.0, 5.0, pow(north, 1.4))
    - uWinter * ${WINTER_SNOWLINE_DROP.toFixed(1)}
    + aSnowJitter * 4.0;
  vSnow = smoothstep(snowLine, snowLine + 4.0, position.y)
    * smoothstep(0.35, 0.6, normal.y)
    * smoothstep(${(SEA_LEVEL + 0.3).toFixed(1)}, ${(SEA_LEVEL + 1.2).toFixed(1)}, position.y);
}
`;

const SNOW_FRAGMENT_HEAD = glsl`
uniform vec3 uSnowColor;
varying float vSnow;
`;

const SNOW_FRAGMENT_BODY = glsl`
#ifdef USE_MAP
  float snowDetail = 0.78 + 0.22 * sampledDiffuseColor.r;
#else
  float snowDetail = 1.0;
#endif
diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor * snowDetail, vSnow);
`;

type CompiledShader = Parameters<THREE.Material["onBeforeCompile"]>[0];

function injectSnow(shader: CompiledShader) {
  shader.uniforms.uWinter = seasonUniforms.uWinter;
  shader.uniforms.uSnowColor = seasonUniforms.uSnowColor;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SNOW_VERTEX_HEAD}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${SNOW_VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${SNOW_FRAGMENT_HEAD}`)
    .replace("#include <color_fragment>", `#include <color_fragment>\n${SNOW_FRAGMENT_BODY}`);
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
  const colors = new Float32Array(positions.count * 3);
  const snowJitter = new Float32Array(positions.count);
  const color = new THREE.Color();

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const flatness = normals.getY(i);

    color.lerpColors(PALETTE.grassDark, PALETTE.grassDry, smoothstep(-0.4, 0.6, terrain.moistureAt(x, z)));
    color.lerp(PALETTE.mud, 1 - smoothstep(SEA_LEVEL + 0.2, SEA_LEVEL + 1.8, y));

    for (const p of terrain.plateaus) {
      const d = Math.hypot(x - p.x, z - p.z);
      color.lerp(PALETTE.courtyard, (1 - smoothstep(p.radius * 0.6, p.radius * 1.1, d)) * 0.8);
    }

    const rockiness = Math.max(smoothstep(0.86, 0.7, flatness), smoothstep(20, 30, y));
    color.lerp(PALETTE.rock, rockiness);

    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    // Bruit plus fin que l'humidité : bords de neige irréguliers.
    snowJitter[i] = terrain.moistureAt(x * 2.7 + 100, z * 2.7);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSnowJitter", new THREE.BufferAttribute(snowJitter, 1));
  return geometry;
}

interface TerrainProps {
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void;
  onPointerUp?: (event: ThreeEvent<PointerEvent>) => void;
}

export function Terrain({ onPointerDown, onPointerUp }: TerrainProps) {
  const geometry = useMemo(() => buildTerrainGeometry(), []);
  const detail = useMemo(() => {
    const texture = createGroundDetailTexture();
    texture.repeat.set(WORLD_SIZE / 8, WORLD_SIZE / 8);
    return texture;
  }, []);

  useEffect(
    () => () => {
      geometry.dispose();
      detail.dispose();
    },
    [geometry, detail],
  );

  return (
    <mesh geometry={geometry} receiveShadow castShadow onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
      <meshStandardMaterial
        vertexColors
        map={detail}
        bumpMap={detail}
        bumpScale={1.2}
        roughness={0.95}
        onBeforeCompile={injectSnow}
      />
    </mesh>
  );
}
