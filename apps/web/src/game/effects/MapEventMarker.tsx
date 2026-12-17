"use client";

import { MAP_EVENT_HOLD_MS, MAP_EVENTS, type MapEvent } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { terrain } from "../world/heightmap";

const BEAM_HEIGHT = 120;
const BAND_SEGMENTS = 72;
const GOLD = new THREE.Color("#ffd166");
const GREEN = new THREE.Color("#6dffa0");
const ORANGE = new THREE.Color("#ff9a3c");
const RED = new THREE.Color("#ff4636");
/** Posé loin sous la carte quand aucun événement n'est actif : le matériau reste compilé, sans à-coup à l'apparition. */
const PARKED_Y = -600;

/* Faisceau lumineux : non éclairé (aucune lumière ajoutée à la scène). */
const beamMaterial = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color("#ffd166") }, uTime: { value: 0 }, uAlpha: { value: 0.6 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uTime;
    uniform float uAlpha;
    varying vec2 vUv;
    void main() {
      float fade = pow(1.0 - vUv.y, 1.5);
      float flow = 0.72 + 0.28 * sin(vUv.y * 46.0 - uTime * 3.2);
      float edge = 0.6 + 0.4 * sin(vUv.x * 6.2831 * 3.0 + uTime);
      gl_FragColor = vec4(uColor * 1.25, fade * flow * edge * uAlpha);
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  toneMapped: false,
});

const beamGeometry = new THREE.CylinderGeometry(1.4, 2.4, BEAM_HEIGHT, 24, 1, true).translate(0, BEAM_HEIGHT / 2, 0);

/** Anneau épousant le relief (relatif au pied du faisceau) ; `setDrawRange` en dévoile une part. */
function buildBand(cx: number, cz: number, outer: number, inner: number, base: number) {
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= BAND_SEGMENTS; i++) {
    const angle = (i / BAND_SEGMENTS) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const r of [outer, inner]) {
      const x = cx + cos * r;
      const z = cz + sin * r;
      positions.push(cos * r, terrain.heightAt(x, z) - base + 0.45, sin * r);
    }
    if (i < BAND_SEGMENTS) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

let sharedLabel: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | null = null;

/** Étiquette unique, partagée : le dessin est mis à jour hors du rendu React. */
function getLabel() {
  if (sharedLabel) return sharedLabel;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  sharedLabel = { canvas, texture };
  return sharedLabel;
}

const firstEvent = (s: ReturnType<typeof useWorldStore.getState>): MapEvent | undefined => Object.values(s.snapshot?.mapEvents ?? {})[0];

/** Marqueur lumineux de l'événement de carte : faisceau, anneau au sol, jauge des 15 s et étiquette. */
export function MapEventMarker() {
  const id = useWorldStore((s) => firstEvent(s)?.id ?? "");
  const x = useWorldStore((s) => firstEvent(s)?.x ?? 0);
  const z = useWorldStore((s) => firstEvent(s)?.z ?? 0);
  const radius = useWorldStore((s) => firstEvent(s)?.radius ?? 16);
  const ground = id ? terrain.heightAt(x, z) : PARKED_Y;

  const bands = useMemo(() => {
    const base = id ? terrain.heightAt(x, z) : 0;
    return { outer: buildBand(x, z, radius, radius - 1.1, base), progress: buildBand(x, z, radius - 2, radius - 3.6, base) };
  }, [id, x, z, radius]);
  useEffect(() => () => {
    bands.outer.dispose();
    bands.progress.dispose();
  }, [bands]);

  const label = useMemo(() => getLabel(), []);
  const lastText = useRef("");
  const progressMesh = useRef<THREE.Mesh>(null);
  const outerMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const progressMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const color = useRef(new THREE.Color());

  useFrame(({ clock }) => {
    const state = useWorldStore.getState();
    const event = firstEvent(state);
    const t = clock.elapsedTime;
    beamMaterial.uniforms.uTime.value = t;

    // Couleur : doré au repos, vert si c'est moi qui tiens, orange si un rival tient, rouge si contesté.
    if (event) {
      const target = event.contested ? RED : !event.claimantId ? GOLD : event.claimantId === state.playerId ? GREEN : ORANGE;
      color.current.copy(target);
    } else color.current.copy(GOLD);
    const pulse = event?.contested ? 0.6 + 0.4 * Math.sin(t * 9) : 0.85 + 0.15 * Math.sin(t * 2.4);
    (beamMaterial.uniforms.uColor.value as THREE.Color).copy(color.current);
    beamMaterial.uniforms.uAlpha.value = (event ? 0.6 : 0) * pulse;
    outerMaterial.current?.color.copy(color.current);
    if (outerMaterial.current) outerMaterial.current.opacity = event ? 0.55 * pulse : 0;
    progressMaterial.current?.color.copy(color.current);
    if (progressMaterial.current) progressMaterial.current.opacity = event ? 0.95 : 0;

    const ratio = event ? Math.min(1, event.progressMs / MAP_EVENT_HOLD_MS) : 0;
    progressMesh.current?.geometry.setDrawRange(0, Math.round(ratio * BAND_SEGMENTS) * 6);

    // Étiquette : redessinée seulement quand son texte change.
    let text = "";
    if (event) {
      const owner = event.claimantId ? state.snapshot?.lords[event.claimantId]?.house.name : undefined;
      const seconds = Math.ceil((MAP_EVENT_HOLD_MS - event.progressMs) / 1000);
      text = `${MAP_EVENTS[event.kind].label}|${
        event.contested ? "CONTESTÉ !" : event.claimantId ? `${event.claimantId === state.playerId ? "Vous" : owner} · ${seconds} s` : "Tenez la zone"
      }`;
    }
    if (text !== lastText.current) {
      lastText.current = text;
      const live = getLabel();
      const ctx = live.canvas.getContext("2d")!;
      ctx.clearRect(0, 0, 512, 128);
      if (text) {
        const [title, status] = text.split("|");
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.lineWidth = 8;
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.fillStyle = "#fff0c4";
        ctx.font = "700 46px Georgia, serif";
        ctx.strokeText(title.toUpperCase(), 256, 54);
        ctx.fillText(title.toUpperCase(), 256, 54);
        ctx.font = "600 36px Georgia, serif";
        ctx.fillStyle = `#${color.current.getHexString()}`;
        ctx.strokeText(status, 256, 104);
        ctx.fillText(status, 256, 104);
      }
      live.texture.needsUpdate = true;
    }
  });

  return (
    <group position={[x, ground, z]}>
      <mesh geometry={beamGeometry} material={beamMaterial} frustumCulled={false} renderOrder={6} />
      <mesh geometry={bands.outer} frustumCulled={false} renderOrder={6}>
        <meshBasicMaterial ref={outerMaterial} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh ref={progressMesh} geometry={bands.progress} frustumCulled={false} renderOrder={7}>
        <meshBasicMaterial ref={progressMaterial} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <sprite position={[0, 18, 0]} scale={[20, 5, 1]} frustumCulled={false} renderOrder={12}>
        <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}
