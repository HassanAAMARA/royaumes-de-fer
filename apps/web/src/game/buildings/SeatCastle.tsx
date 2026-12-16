"use client";

import type { SeatId } from "@realms/shared";
import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { castleOwner, useWorldStore } from "@/stores/worldStore";
import type { CastleSite } from "../config/world";
import { createClickGesture, LEFT_BUTTON, RIGHT_BUTTON } from "../units/clickGesture";
import { orderSelectedArmyToCastle } from "../units/orders";
import { RELATION_COLORS, relationTo } from "../units/relations";
import { terrain } from "../world/heightmap";
import { Castle } from "./Castle";
import { CASTLE } from "./castleKit";

const HP_BAR_WIDTH = 16;
const HP_BAR_HEIGHT = CASTLE.keep.height + 12;
/** Les braseros brûlent dans la cour, devant le donjon. */
const BRAZIER_OFFSET = 8;

/** Château d'un siège, aux couleurs de la Maison qui le tient : il change de bannière à la conquête. */
export function SeatCastle({ site, index }: { site: CastleSite; index: number }) {
  const house = useWorldStore((s) => castleOwner(s.snapshot, site.id)?.house);
  const ownerId = useWorldStore((s) => s.snapshot?.castles[site.id]?.ownerId);
  const relation = useWorldStore((s) => relationTo(s, ownerId));
  const ground = terrain.heightAt(site.x, site.z);
  // Le châtelet d'entrée (axe +Z local) fait face au centre de la carte.
  const facing = Math.atan2(-site.x, -site.z);

  const gesture = useMemo(
    () =>
      createClickGesture((event, button) => {
        if (button === RIGHT_BUTTON) orderSelectedArmyToCastle(site.id, event.point.x, event.point.z);
        if (button === LEFT_BUTTON) useWorldStore.getState().clearSelection();
      }),
    [site.id],
  );

  if (!house) return null;
  return (
    <group
      onPointerDown={gesture.onPointerDown}
      onPointerUp={gesture.onPointerUp}
      onPointerOver={(e) => {
        e.stopPropagation();
        const { selectedArmyId, heroSelected } = useWorldStore.getState();
        document.body.style.cursor = (selectedArmyId || heroSelected) && relation === "enemy" ? "crosshair" : "";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <Castle
        position={[site.x, ground, site.z]}
        rotationY={facing}
        heraldry={house}
        bannerPhase={index * 1.7}
      />
      <SiegeGlow
        seatId={site.id}
        position={[site.x + Math.sin(facing) * BRAZIER_OFFSET, ground + 6, site.z + Math.cos(facing) * BRAZIER_OFFSET]}
      />
      <CastleHealth seatId={site.id} color={RELATION_COLORS[relation]} position={[site.x, ground + HP_BAR_HEIGHT, site.z]} />
    </group>
  );
}

type Vec3 = [number, number, number];

const BRAZIER_COLOR = new THREE.Color("#ff9a3c");
const FIRE_COLOR = new THREE.Color("#ff6a1f");
const BRAZIER_INTENSITY = 160;

/**
 * Braseros de la cour, qui virent à l'incendie pendant un siège.
 * Une seule lumière par château, jamais masquée : ajouter ou cacher une lumière
 * recompile tous les shaders de la scène (gel de plusieurs secondes).
 */
function SiegeGlow({ seatId, position }: { seatId: SeatId; position: Vec3 }) {
  const light = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    const castle = useWorldStore.getState().snapshot?.castles[seatId];
    const l = light.current;
    if (!castle || !l) return;
    const damage = 1 - castle.hp / castle.maxHp;
    const fire = castle.besieged ? 260 + 260 * damage : damage > 0.35 ? 120 * damage : 0;
    const t = clock.elapsedTime;
    const flicker = 0.75 + 0.25 * Math.sin(t * 13) * Math.sin(t * 7.3 + 1);
    l.intensity += (BRAZIER_INTENSITY + fire * flicker - l.intensity) * 0.2;
    const blaze = Math.min(1, fire / 260);
    l.color.lerpColors(BRAZIER_COLOR, FIRE_COLOR, blaze);
    l.distance = 45 + 15 * blaze;
  });
  return <pointLight ref={light} color="#ff9a3c" intensity={BRAZIER_INTENSITY} distance={45} decay={2} position={position} />;
}

const fillGeometry = new THREE.PlaneGeometry(HP_BAR_WIDTH, 1).translate(HP_BAR_WIDTH / 2, 0, 0);
const white = new THREE.Color("#ffffff");

/** Remparts et garnison : barre de vie au-dessus du donjon, qui clignote sous les assauts. */
function CastleHealth({ seatId, color, position }: { seatId: SeatId; color: string; position: Vec3 }) {
  const fill = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const ghost = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const frame = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const trail = useRef(1);

  useFrame(({ clock }, delta) => {
    const castle = useWorldStore.getState().snapshot?.castles[seatId];
    if (!castle || !fill.current || !ghost.current || !frame.current) return;
    const ratio = Math.max(0, Math.min(1, castle.hp / castle.maxHp));
    // La traînée claire rattrape lentement la vie réelle : on voit les dégâts encaissés.
    trail.current = ratio > trail.current ? ratio : trail.current + (ratio - trail.current) * Math.min(1, delta * 1.5);
    fill.current.scale.x = Math.max(0.001, ratio);
    ghost.current.scale.x = Math.max(0.001, trail.current);
    const pulse = castle.besieged ? 0.5 + 0.5 * Math.sin(clock.elapsedTime * 10) : 0;
    fill.current.material.color.set(color).lerp(white, pulse * 0.35);
    frame.current.material.color.set(castle.besieged ? "#ff5a3a" : "#0b0b0b");
    frame.current.material.opacity = castle.besieged ? 0.6 + 0.3 * pulse : 0.75;
  });

  return (
    <Billboard position={position}>
      <mesh ref={frame} renderOrder={7}>
        <planeGeometry args={[HP_BAR_WIDTH + 0.8, 1.8]} />
        <meshBasicMaterial color="#0b0b0b" transparent opacity={0.75} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh renderOrder={8} position={[0, 0, 0.01]}>
        <planeGeometry args={[HP_BAR_WIDTH, 1]} />
        <meshBasicMaterial color="#1c1a18" transparent depthWrite={false} />
      </mesh>
      <mesh ref={ghost} geometry={fillGeometry} position={[-HP_BAR_WIDTH / 2, 0, 0.02]} renderOrder={9}>
        <meshBasicMaterial color="#f4e3c1" transparent opacity={0.7} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Transparents tous les deux : seul l'ordre de rendu décide de ce qui passe devant. */}
      <mesh ref={fill} geometry={fillGeometry} position={[-HP_BAR_WIDTH / 2, 0, 0.03]} renderOrder={10}>
        <meshBasicMaterial color={color} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </Billboard>
  );
}
