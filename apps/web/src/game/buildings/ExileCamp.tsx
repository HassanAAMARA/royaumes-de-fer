"use client";

import type { House } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useShallow } from "zustand/react/shallow";
import { getSharedBannerTexture } from "@/heraldry/bannerTexture";
import { useWorldStore } from "@/stores/worldStore";
import { terrain } from "../world/heightmap";

/** Campements mobiles des Héritiers en exil. */
export function ExileCamps() {
  const exiled = useWorldStore(
    useShallow((s) => Object.values(s.snapshot?.lords ?? {}).flatMap((l) => (l.exiled ? [l.id] : []))),
  );
  return (
    <>
      {exiled.map((id) => (
        <ExileCamp key={id} lordId={id} />
      ))}
    </>
  );
}

function ExileCamp({ lordId }: { lordId: string }) {
  const house = useWorldStore((s) => s.snapshot?.lords[lordId]?.house);
  const campX = useWorldStore((s) => s.snapshot?.lords[lordId]?.campX ?? 0);
  const campZ = useWorldStore((s) => s.snapshot?.lords[lordId]?.campZ ?? 0);
  if (!house) return null;
  // Les tentes s'ouvrent vers le centre de la carte.
  const facing = Math.atan2(-campX, -campZ);
  return (
    <group position={[campX, terrain.heightAt(campX, campZ), campZ]} rotation-y={facing}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.06} receiveShadow>
        <circleGeometry args={[7, 24]} />
        <meshStandardMaterial color="#5a4630" roughness={1} />
      </mesh>
      <Tent house={house} position={[-2.6, 0, -1.5]} scale={1} />
      <Tent house={house} position={[3.2, 0, -2.6]} scale={0.7} rotation={0.6} />
      <CampBanner house={house} position={[0.4, 0, -4.6]} />
      <Campfire position={[0.8, 0, 2.4]} />
      {[
        [4.4, 1.2, 0.3],
        [-4.8, 2.4, -0.4],
      ].map(([x, z, r]) => (
        <mesh key={x} position={[x, 0.35, z]} rotation-y={r} castShadow>
          <boxGeometry args={[0.8, 0.7, 0.8]} />
          <meshStandardMaterial color="#6b4a2b" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function Tent({ house, position, scale, rotation = 0 }: { house: House; position: [number, number, number]; scale: number; rotation?: number }) {
  return (
    <group position={position} scale={scale} rotation-y={rotation + Math.PI / 4}>
      <mesh position-y={1.7} castShadow receiveShadow>
        <coneGeometry args={[2.8, 3.4, 4]} />
        <meshStandardMaterial color={house.primaryColor} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh position-y={0.45} castShadow>
        <cylinderGeometry args={[2.45, 2.85, 0.5, 4, 1, true]} />
        <meshStandardMaterial color={house.secondaryColor} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh position-y={3.7}>
        <cylinderGeometry args={[0.05, 0.05, 1, 5]} />
        <meshStandardMaterial color="#3a2a1a" />
      </mesh>
    </group>
  );
}

function CampBanner({ house, position }: { house: House; position: [number, number, number] }) {
  const flag = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (flag.current) flag.current.rotation.y = Math.sin(clock.elapsedTime * 1.8) * 0.3;
  });
  return (
    <group position={position}>
      <mesh position-y={3} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 6, 5]} />
        <meshStandardMaterial color="#3a2a1a" />
      </mesh>
      <mesh ref={flag} position={[0, 5, 0]}>
        <planeGeometry args={[2.6, 1.6]} />
        <meshStandardMaterial map={getSharedBannerTexture(house)} side={THREE.DoubleSide} roughness={0.85} />
      </mesh>
    </group>
  );
}

let glowTexture: THREE.CanvasTexture | null = null;

function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

/**
 * Feu de camp : bûches, cercle de pierres, flammes et halo vacillants.
 * Le halo est un disque additif et non une lumière : un campement qui apparaît
 * ne doit pas changer le nombre de lumières (recompilation de tous les shaders).
 */
function Campfire({ position }: { position: [number, number, number] }) {
  const flames = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const flicker = 0.8 + 0.2 * Math.sin(t * 17) * Math.sin(t * 6.1 + 2);
    if (glow.current) glow.current.material.opacity = 0.42 * flicker;
    flames.current?.children.forEach((flame, i) => {
      flame.scale.set(1, flicker * (1 + 0.25 * Math.sin(t * 11 + i * 2.1)), 1);
      flame.rotation.y = t * (1 + i * 0.4);
    });
  });

  return (
    <group position={position}>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.9, 0.15, Math.sin(a) * 0.9]} castShadow>
            <dodecahedronGeometry args={[0.22]} />
            <meshStandardMaterial color="#6e6a63" roughness={1} />
          </mesh>
        );
      })}
      {[0, Math.PI / 3, (2 * Math.PI) / 3].map((r) => (
        <mesh key={r} position-y={0.18} rotation={[0, r, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 1.3, 6]} />
          <meshStandardMaterial color="#3b2717" roughness={1} />
        </mesh>
      ))}
      <group ref={flames} position-y={0.3}>
        <mesh position-y={0.45}>
          <coneGeometry args={[0.42, 1.0, 7]} />
          <meshBasicMaterial color="#ff7a1a" toneMapped={false} transparent opacity={0.9} />
        </mesh>
        <mesh position-y={0.35}>
          <coneGeometry args={[0.26, 0.75, 6]} />
          <meshBasicMaterial color="#ffd36b" toneMapped={false} />
        </mesh>
      </group>
      <mesh ref={glow} rotation-x={-Math.PI / 2} position-y={0.09} renderOrder={2}>
        <circleGeometry args={[6, 32]} />
        <meshBasicMaterial map={getGlowTexture()} color="#ff9440" transparent opacity={0.42} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
