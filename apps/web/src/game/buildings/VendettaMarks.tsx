"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { CASTLE_SITES, type CastleSite } from "../config/world";
import { terrain } from "../world/heightmap";
import { CASTLE } from "./castleKit";

const MARK_HEIGHT = CASTLE.keep.height + 21;
const MARK_SIZE = 8;

let texture: THREE.CanvasTexture | null = null;

/** Médaillon rouge : crâne sur épées croisées (même dessin que l'icône de l'interface). */
function getVendettaTexture() {
  if (texture) return texture;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;

  ctx.fillStyle = "rgba(24,2,2,0.92)";
  ctx.beginPath();
  ctx.arc(c, c, c - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ff3b2b";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.strokeStyle = "#e0301f";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(26, 26);
  ctx.lineTo(102, 102);
  ctx.moveTo(102, 26);
  ctx.lineTo(26, 102);
  ctx.stroke();

  ctx.fillStyle = "#1a0707";
  ctx.strokeStyle = "#ff6a55";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(64, 22);
  ctx.bezierCurveTo(40, 22, 28, 38, 28, 56);
  ctx.bezierCurveTo(28, 68, 34, 76, 42, 81);
  ctx.lineTo(42, 98);
  ctx.lineTo(86, 98);
  ctx.lineTo(86, 81);
  ctx.bezierCurveTo(94, 76, 100, 68, 100, 56);
  ctx.bezierCurveTo(100, 38, 88, 22, 64, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ff6a55";
  ctx.beginPath();
  ctx.arc(50, 58, 9, 0, Math.PI * 2);
  ctx.arc(78, 58, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(64, 68);
  ctx.lineTo(58, 80);
  ctx.lineTo(70, 80);
  ctx.closePath();
  ctx.fill();

  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Marque rouge au-dessus des châteaux de l'Ennemi Juré du joueur (et de lui seul). */
export function VendettaMarks() {
  return (
    <>
      {CASTLE_SITES.map((site) => (
        <VendettaMark key={site.id} site={site} />
      ))}
    </>
  );
}

/**
 * Toujours monté, opacité 0 quand elle est inutile : un sprite caché ne serait compilé qu'à
 * sa première apparition, en pleine partie.
 */
function VendettaMark({ site }: { site: CastleSite }) {
  const material = useRef<THREE.SpriteMaterial>(null);
  const sprite = useRef<THREE.Sprite>(null);
  const map = useMemo(() => getVendettaTexture(), []);
  const base = terrain.heightAt(site.x, site.z) + MARK_HEIGHT;

  useFrame(({ clock }) => {
    const m = material.current;
    const s = sprite.current;
    if (!m || !s) return;
    const state = useWorldStore.getState();
    const sworn = state.playerId ? state.snapshot?.lords[state.playerId]?.swornEnemyId : "";
    const active = Boolean(sworn) && state.snapshot?.castles[site.id]?.ownerId === sworn;
    const target = active ? 1 : 0;
    m.opacity += (target - m.opacity) * 0.15;
    const t = clock.elapsedTime;
    const pulse = 1 + 0.1 * Math.sin(t * 5);
    s.scale.setScalar(MARK_SIZE * pulse);
    s.position.y = base + Math.sin(t * 2) * 0.5;
  });

  return (
    <sprite ref={sprite} position={[site.x, base, site.z]} scale={[MARK_SIZE, MARK_SIZE, 1]} frustumCulled={false} renderOrder={11}>
      <spriteMaterial ref={material} map={map} transparent opacity={0} depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
