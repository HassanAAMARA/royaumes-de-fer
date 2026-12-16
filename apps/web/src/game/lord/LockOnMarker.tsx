"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { HERO_HEIGHT } from "../units/LordAvatar";
import { terrain } from "../world/heightmap";
import { heroControl } from "./heroControl";
import { lockCandidates, lockOn, type LockTarget } from "./lockOn";

/** Taille apparente constante du marqueur, en fraction de la distance à la caméra. */
const MARKER_SCREEN_SIZE = 0.1;
const LABEL_SCREEN_HEIGHT = 0.1;
const RESCAN_MS = 150;
/** En deçà, le Seigneur est au contact : il frappe de lui-même. */
const CHARGE_CONTACT = 3.5;
/** Hauteur du repère au-dessus d'un château (au-dessus des remparts). */
const CASTLE_MARKER_HEIGHT = 11;

/** La charge est confiée au serveur : le Seigneur poursuit la cible et sa suite l'attaque avec lui. "" l'annule. */
function sendCharge(targetId: string) {
  useWorldStore.getState().send({ type: "heroCharge", targetId });
}

let markerTexture: THREE.CanvasTexture | null = null;

/** Étoile à quatre branches dorée, cerclée, au cœur lumineux (repère de verrouillage). */
function getMarkerTexture() {
  if (markerTexture) return markerTexture;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, "rgba(255,210,120,0.55)");
  glow.addColorStop(0.45, "rgba(255,170,60,0.12)");
  glow.addColorStop(1, "rgba(255,170,60,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "#ffd27a";
  ctx.lineJoin = "round";
  ctx.lineWidth = 9;
  ctx.shadowColor = "rgba(255,160,40,0.9)";
  ctx.shadowBlur = 14;
  const branch = (angle: number) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-18, -26);
    ctx.lineTo(0, -88);
    ctx.lineTo(18, -26);
    ctx.stroke();
    ctx.restore();
  };
  for (let i = 0; i < 4; i++) branch((i * Math.PI) / 2 + Math.PI / 4);
  ctx.beginPath();
  ctx.arc(c, c, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#fff4d6";
  ctx.beginPath();
  ctx.arc(c, c, 13, 0, Math.PI * 2);
  ctx.fill();

  markerTexture = new THREE.CanvasTexture(canvas);
  markerTexture.colorSpace = THREE.SRGBColorSpace;
  return markerTexture;
}

const labelCache = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

/** Nom de la cible façon « boss » : pictogramme d'alerte, titre et sous-titre ombrés. */
function getLabelTexture(title: string, subtitle: string) {
  const key = `${title}|${subtitle}`;
  const cached = labelCache.get(key);
  if (cached) return cached;
  const width = 768;
  const height = 176;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = 8;

  // Pictogramme « ! » dans un losange, couleur d'alerte.
  ctx.save();
  ctx.translate(width / 2, 28);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#b8452f";
  ctx.fillRect(-15, -15, 30, 30);
  ctx.restore();
  ctx.fillStyle = "#fff1dc";
  ctx.font = "bold 30px Georgia, serif";
  ctx.fillText("!", width / 2, 39);

  ctx.font = "600 46px Georgia, serif";
  ctx.fillStyle = "#f6efe3";
  ctx.fillText(title, width / 2, 104, width - 20);
  ctx.font = "italic 30px Georgia, serif";
  ctx.fillStyle = "#d9c7a6";
  ctx.fillText(subtitle, width / 2, 148, width - 20);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (labelCache.size > 24) {
    const [oldest] = labelCache.keys();
    labelCache.get(oldest)?.texture.dispose();
    labelCache.delete(oldest);
  }
  const entry = { texture, aspect: width / height };
  labelCache.set(key, entry);
  return entry;
}

/**
 * Vue Incarnée : verrouillage de la cible la plus pertinente devant le Seigneur
 * (Tab : cible suivante, F : charger). Le repère et le nom gardent une taille constante à l'écran.
 */
export function LockOnMarker() {
  const get = useThree((s) => s.get);
  const marker = useRef<THREE.Sprite>(null);
  const label = useRef<THREE.Sprite>(null);
  const scan = useRef({ at: 0, target: null as LockTarget | null, labelKey: "" });

  useEffect(() => {
    Object.assign(lockOn, { targetId: null, manual: false, charging: false });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.code === "Tab") {
        event.preventDefault();
        const candidates = lockCandidates(useWorldStore.getState(), heroControl.x, heroControl.z, heroControl.yaw);
        if (candidates.length === 0) return;
        const index = candidates.findIndex((c) => c.id === lockOn.targetId);
        const next = candidates[(index + 1) % candidates.length].id;
        // Tab en pleine charge : le Seigneur (et sa suite) se reportent sur la nouvelle cible.
        if (lockOn.charging) sendCharge(next);
        Object.assign(lockOn, { targetId: next, manual: true });
        scan.current.at = 0;
      } else if (event.code === "KeyF" && lockOn.targetId) {
        Object.assign(lockOn, { charging: true, manual: true });
        sendCharge(lockOn.targetId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      Object.assign(lockOn, { targetId: null, manual: false, charging: false });
    };
  }, []);

  useFrame(({ clock }) => {
    const m = marker.current;
    const l = label.current;
    if (!m || !l) return;
    const now = performance.now();
    const state = scan.current;

    if (now - state.at > RESCAN_MS) {
      state.at = now;
      const candidates = lockCandidates(useWorldStore.getState(), heroControl.x, heroControl.z, heroControl.yaw, lockOn.targetId);
      const kept = lockOn.manual ? candidates.find((c) => c.id === lockOn.targetId) : undefined;
      state.target = kept ?? candidates[0] ?? null;
      if (!kept) {
        // Cible perdue (tombée ou hors de portée) : on abandonne aussi la charge côté serveur.
        if (lockOn.charging) sendCharge("");
        Object.assign(lockOn, { manual: false, charging: false });
      }
      lockOn.targetId = state.target?.id ?? null;
    }

    const target = state.target;
    m.visible = l.visible = !!target && heroControl.ready;
    if (!target) return;

    // Charge (suivie par le serveur) : le marqueur tourne jusqu'au contact ; reprendre la main au clavier l'interrompt.
    if (lockOn.charging) {
      const distance = Math.hypot(target.x - heroControl.x, target.z - heroControl.z) - target.reach;
      if (heroControl.steering || distance < CHARGE_CONTACT) lockOn.charging = false;
    }

    const ground = terrain.heightAt(target.x, target.z);
    const chestY = ground + (target.kind === "hero" ? HERO_HEIGHT * 0.6 : target.kind === "castle" ? CASTLE_MARKER_HEIGHT : 1.9);
    m.position.set(target.x, chestY, target.z);
    const distance = get().camera.position.distanceTo(m.position);
    const pulse = 1 + 0.06 * Math.sin(clock.elapsedTime * 5);
    m.scale.setScalar(distance * MARKER_SCREEN_SIZE * pulse * (lockOn.charging ? 1.15 : 1));
    m.material.rotation = lockOn.charging ? clock.elapsedTime * 2 : 0;

    const key = `${target.title}|${target.subtitle}`;
    if (state.labelKey !== key) {
      state.labelKey = key;
      const entry = getLabelTexture(target.title, target.subtitle);
      l.material.map = entry.texture;
      l.material.needsUpdate = true;
      l.userData.aspect = entry.aspect;
    }
    const labelHeight = distance * LABEL_SCREEN_HEIGHT;
    l.scale.set(labelHeight * (l.userData.aspect ?? 4), labelHeight, 1);
    // Juste au-dessus du repère, quelle que soit la distance.
    l.position.set(target.x, chestY + distance * MARKER_SCREEN_SIZE * 0.45 + labelHeight * 0.55, target.z);
  });

  return (
    <>
      <sprite ref={marker} renderOrder={20} visible={false}>
        <spriteMaterial map={getMarkerTexture()} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
      <sprite ref={label} renderOrder={20} visible={false}>
        <spriteMaterial transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </>
  );
}
