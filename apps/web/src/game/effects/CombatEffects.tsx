"use client";

import type { HeroPose, StrikeKind } from "@realms/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { SEA_LEVEL } from "../config/world";
import { type CombatEvent, hitstop, localPose, onCombatEvent, shakeCamera } from "../lord/combatFeel";
import { playImpact, playSteel } from "../lord/combatSound";
import { heroControl } from "../lord/heroControl";
import { getRadialGlowTexture } from "../textures/procedural";
import { HERO_HEIGHT } from "../units/LordAvatar";
import { terrain } from "../world/heightmap";
import { ParticlePool } from "./BattleEffects";

/*
 * Effets du combat d'action, pilotés par les événements `heroStrike` / `heroParry` du serveur :
 * chiffres de dégâts, éclairs d'impact, gerbes d'étincelles, onde de choc des coups lourds,
 * étoiles d'étourdissement, poussière des ruées. Micro-arrêt et secousse pour les coups de notre Seigneur.
 * Tous les objets sont créés d'avance (aucun shader compilé en plein combat).
 */

const NUMBERS = 32;
const FLASHES = 16;
const RINGS = 4;
const STUNS = 6;
const STARS_PER_STUN = 3;
/** Au-delà, un combat lointain reste muet. */
const SOUND_RANGE = 70;

const groundAt = (x: number, z: number) => Math.max(terrain.heightAt(x, z), SEA_LEVEL - 0.4);
const rand = (min: number, max: number) => min + Math.random() * (max - min);

const COLORS = {
  spark: new THREE.Color("#ffd27a"),
  crit: new THREE.Color("#ffb52e"),
  steel: new THREE.Color("#cfe4ff"),
  blood: new THREE.Color("#ff5a3a"),
  dust: new THREE.Color("#9c8762"),
  fire: new THREE.Color("#ff7a2a"),
};

/** Intensité de chaque frappe : étincelles, son, secousse. */
const STRIKE_POWER: Record<StrikeKind, number> = { light1: 0.5, light2: 0.5, light3: 1, heavy: 1.6, execute: 2.2, dash: 1.1, brute: 1, smash: 1.7 };

interface FloatingNumber {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  aspect: number;
  age: number;
  life: number;
  scale: number;
  x: number;
  y: number;
  z: number;
  drift: number;
}

interface Timed<T> {
  object: T;
  age: number;
  life: number;
  size: number;
}

interface Stun {
  group: THREE.Group;
  targetId: string;
  until: number;
}

function formatDamage(damage: number) {
  if (damage >= 9.95) return String(Math.round(damage));
  return damage.toFixed(1).replace(".", ",");
}

class CombatEngine {
  readonly root = new THREE.Group();
  private readonly sparks = new ParticlePool(420, true);
  private readonly dust = new ParticlePool(220, false);
  private readonly numbers: FloatingNumber[] = [];
  private readonly flashes: Timed<THREE.Sprite>[] = [];
  private readonly rings: Timed<THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>>[] = [];
  private readonly stuns: Stun[] = [];
  private numberCursor = 0;
  private flashCursor = 0;
  private ringCursor = 0;
  private stunCursor = 0;
  /** Ruées en cours (esquive, charge éclair) : poussière sous les pas. */
  private readonly rushes = new Map<string, { seq: number; until: number; dash: boolean }>();
  private localSeq = localPose.seq;
  private readonly ringGeometry = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);

  constructor() {
    this.root.add(this.sparks.points, this.dust.points);
    for (let i = 0; i < NUMBERS; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 112;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
      sprite.renderOrder = 30;
      sprite.center.set(0.5, 0);
      this.root.add(sprite);
      this.numbers.push({ sprite, canvas, texture, aspect: canvas.width / canvas.height, age: 1, life: 1, scale: 1, x: 0, y: 0, z: 0, drift: 0 });
    }
    for (let i = 0; i < FLASHES; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: getRadialGlowTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      sprite.renderOrder = 8;
      this.root.add(sprite);
      this.flashes.push({ object: sprite, age: 1, life: 1, size: 1 });
    }
    for (let i = 0; i < RINGS; i++) {
      const ring = new THREE.Mesh(
        this.ringGeometry,
        new THREE.MeshBasicMaterial({ color: "#ffc46b", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
      );
      ring.renderOrder = 8;
      ring.frustumCulled = false;
      this.root.add(ring);
      this.rings.push({ object: ring, age: 1, life: 1, size: 1 });
    }
    for (let i = 0; i < STUNS; i++) {
      const group = new THREE.Group();
      for (let s = 0; s < STARS_PER_STUN; s++) {
        const star = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: getRadialGlowTexture(), color: "#ffe27a", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
        );
        star.scale.setScalar(0.55);
        group.add(star);
      }
      group.visible = true;
      this.root.add(group);
      this.stuns.push({ group, targetId: "", until: 0 });
    }
  }

  /* ------------------------------ Événements ------------------------------ */

  handle(event: CombatEvent, camera: THREE.Camera) {
    const { playerId } = useWorldStore.getState();
    const near = camera.position.distanceTo(new THREE.Vector3(event.x, camera.position.y, event.z)) < SOUND_RANGE;
    if (event.type === "heroParry") return this.parry(event, playerId, near);

    const power = STRIKE_POWER[event.strike];
    const mine = event.heroId === playerId;
    const struckMe = event.hits.some((h) => h.id === `hero:${playerId}` && !h.blocked);

    for (const hit of event.hits) {
      const isHero = hit.id.startsWith("hero:");
      const y = groundAt(hit.x, hit.z) + (isHero ? HERO_HEIGHT * 0.6 : 1.6);
      if (hit.blocked) {
        this.flash(hit.x, y, hit.z, COLORS.steel, 2.2, 0.14);
        this.burst(hit.x, y, hit.z, 8, COLORS.steel, 7);
        this.number(hit.x, y + 1.2, hit.z, "PARÉ", "#cfe4ff", 0.85);
        if (near) playSteel(false);
        continue;
      }
      const critical = hit.crit;
      this.flash(hit.x, y, hit.z, critical ? COLORS.crit : COLORS.blood, critical ? 4.2 : 3, critical ? 0.2 : 0.14);
      this.burst(hit.x, y, hit.z, Math.round(8 + power * 8), critical ? COLORS.crit : COLORS.spark, 6 + power * 3);
      const label = event.strike === "execute" ? "COUP DE GRÂCE" : `${formatDamage(hit.damage)}${critical ? " !" : ""}`;
      this.number(hit.x, y + (isHero ? 1.4 : 1.8), hit.z, label, critical ? "#ffcf3a" : "#fff4e0", critical ? 1.35 : 1);
    }

    // Onde de choc au sol : frappe lourde, écrasement du Warrok, coup de grâce, arrivée de la charge éclair.
    if (event.strike === "heavy" || event.strike === "smash" || event.strike === "execute" || event.strike === "dash") {
      const reach = event.strike === "dash" ? 0 : 2.6;
      const x = event.x + Math.sin(event.heading) * reach;
      const z = event.z + Math.cos(event.heading) * reach;
      const size = event.strike === "dash" ? 4.5 : event.strike === "execute" ? 6 : 7;
      this.ring(x, z, size, event.strike === "execute" ? "#ffe08a" : "#ff9a3c");
      const y = groundAt(x, z) + 0.3;
      for (let i = 0; i < 22; i++) {
        const angle = (i / 22) * Math.PI * 2;
        const speed = rand(5, 9);
        this.dust.spawn(x, y, z, { vx: Math.sin(angle) * speed, vy: rand(0.5, 1.6), vz: Math.cos(angle) * speed, life: rand(0.6, 1), size: rand(1.6, 2.6), growth: 2.5, drag: 3.2, color: COLORS.dust, alpha: 0.55 });
      }
      if (event.strike !== "dash") this.burst(x, y + 0.3, z, 18, COLORS.fire, 9);
    }

    if (near && event.hits.length > 0) playImpact(power);
    if (mine) {
      if (event.strike === "execute") {
        hitstop(150);
        shakeCamera(0.45, 420);
        useWorldStore.getState().pushToast("success", "Coup de grâce ! Vos troupes proches sont galvanisées : +20 % d'attaque pendant 10 s.");
      } else if (event.strike === "heavy") {
        hitstop(60);
        shakeCamera(0.28, 260);
      } else if (event.hits.length > 0) {
        if (event.strike === "light3" || event.strike === "dash") hitstop(45);
        shakeCamera(event.strike === "light3" || event.strike === "dash" ? 0.13 : 0.05, 160);
      }
    } else if (struckMe) {
      if (event.strike === "smash" || event.strike === "heavy") hitstop(60);
      shakeCamera(event.strike === "smash" || event.strike === "heavy" ? 0.3 : 0.16, 240);
    }
  }

  private parry(event: Extract<CombatEvent, { type: "heroParry" }>, playerId: string | null, near: boolean) {
    const y = groundAt(event.x, event.z) + HERO_HEIGHT * 0.7;
    this.flash(event.x, y, event.z, COLORS.steel, 6, 0.24);
    this.flash(event.x, y, event.z, COLORS.spark, 3, 0.12);
    this.burst(event.x, y, event.z, 30, COLORS.steel, 11);
    this.number(event.x, y + 1.5, event.z, "PARADE !", "#e6f2ff", 1.3);
    const stun = this.stuns[this.stunCursor];
    this.stunCursor = (this.stunCursor + 1) % STUNS;
    stun.targetId = event.attackerId;
    stun.until = performance.now() + event.stunMs;
    if (near) playSteel(true);
    if (event.heroId === playerId) {
      hitstop(60);
      shakeCamera(0.2, 220);
    } else if (event.attackerId === `hero:${playerId}`) {
      shakeCamera(0.15, 200);
    }
  }

  /* ------------------------------ Primitives ------------------------------ */

  private burst(x: number, y: number, z: number, count: number, color: THREE.Color, speed: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const lift = rand(0.2, 1);
      const v = rand(0.4, 1) * speed;
      this.sparks.spawn(x, y, z, { vx: Math.cos(angle) * v, vy: lift * v * 0.8, vz: Math.sin(angle) * v, life: rand(0.25, 0.5), size: rand(0.35, 0.7), gravity: 14, drag: 2, color });
    }
  }

  private flash(x: number, y: number, z: number, color: THREE.Color, size: number, life: number) {
    const flash = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % FLASHES;
    flash.object.position.set(x, y, z);
    flash.object.material.color.copy(color);
    Object.assign(flash, { age: 0, life, size });
  }

  private ring(x: number, z: number, size: number, color: string) {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % RINGS;
    ring.object.position.set(x, groundAt(x, z) + 0.35, z);
    ring.object.material.color.set(color);
    Object.assign(ring, { age: 0, life: 0.65, size });
  }

  private number(x: number, y: number, z: number, text: string, color: string, scale: number) {
    const entry = this.numbers[this.numberCursor];
    this.numberCursor = (this.numberCursor + 1) % NUMBERS;
    const ctx = entry.canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = entry.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.font = `700 ${text.length > 6 ? 54 : 72}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(20,10,4,0.9)";
    ctx.strokeText(text, width / 2, height / 2, width - 16);
    ctx.fillStyle = color;
    ctx.fillText(text, width / 2, height / 2, width - 16);
    entry.texture.needsUpdate = true;
    Object.assign(entry, { age: 0, life: 0.95, scale, x: x + rand(-0.5, 0.5), y, z: z + rand(-0.5, 0.5), drift: rand(-0.4, 0.4) });
  }

  /* ------------------------------ Image par image ------------------------------ */

  /** Poussière et étincelles sous les pas pendant une esquive ou une charge éclair. */
  private trackRushes() {
    const { snapshot, playerId, cameraMode } = useWorldStore.getState();
    if (!snapshot) return;
    const now = performance.now();
    if (localPose.seq !== this.localSeq) {
      this.localSeq = localPose.seq;
      const pose: HeroPose = localPose.pose;
      if (playerId && (pose === "dodge" || pose === "dash")) this.rushes.set(playerId, { seq: -1, until: now + localPose.durationMs, dash: pose === "dash" });
    }
    for (const hero of Object.values(snapshot.heroes)) {
      if (!hero.alive) continue;
      const known = this.rushes.get(hero.id);
      if ((hero.pose === "dodge" || hero.pose === "dash") && known?.seq !== hero.poseSeq && !(hero.id === playerId && cameraMode === "embodied")) {
        this.rushes.set(hero.id, { seq: hero.poseSeq, until: now + (hero.pose === "dash" ? 500 : 300), dash: hero.pose === "dash" });
      }
    }
    for (const [heroId, rush] of this.rushes) {
      if (now > rush.until) {
        if (rush.seq === -1 || snapshot.heroes[heroId]?.poseSeq !== rush.seq) this.rushes.delete(heroId);
        continue;
      }
      const hero = snapshot.heroes[heroId];
      if (!hero) continue;
      const own = heroId === playerId && cameraMode === "embodied" && heroControl.ready;
      const x = own ? heroControl.x : hero.x;
      const z = own ? heroControl.z : hero.z;
      const y = groundAt(x, z) + 0.2;
      for (let i = 0; i < 2; i++) {
        this.dust.spawn(x + rand(-0.6, 0.6), y, z + rand(-0.6, 0.6), { vy: rand(0.4, 1.2), life: rand(0.5, 0.9), size: rand(1.2, 2), growth: 1.8, drag: 2, color: COLORS.dust, alpha: 0.45 });
      }
      if (rush.dash) this.sparks.spawn(x + rand(-0.4, 0.4), y + 0.2, z + rand(-0.4, 0.4), { vx: rand(-2, 2), vy: rand(1, 3), vz: rand(-2, 2), life: 0.35, size: 0.4, gravity: 10, color: COLORS.spark });
    }
  }

  update(camera: THREE.Camera, dt: number) {
    this.trackRushes();
    this.sparks.update(dt);
    this.dust.update(dt);

    for (const flash of this.flashes) {
      if (flash.age >= flash.life) {
        flash.object.material.opacity = 0;
        continue;
      }
      flash.age += dt;
      const u = Math.min(1, flash.age / flash.life);
      flash.object.material.opacity = (1 - u) * 0.95;
      flash.object.scale.setScalar(flash.size * (0.6 + 0.6 * u));
    }

    for (const ring of this.rings) {
      if (ring.age >= ring.life) {
        ring.object.material.opacity = 0;
        continue;
      }
      ring.age += dt;
      const u = Math.min(1, ring.age / ring.life);
      ring.object.scale.setScalar(0.5 + ring.size * (1 - (1 - u) * (1 - u)));
      ring.object.material.opacity = (1 - u) * 0.85;
    }

    for (const entry of this.numbers) {
      if (entry.age >= entry.life) {
        entry.sprite.material.opacity = 0;
        continue;
      }
      entry.age += dt;
      const u = Math.min(1, entry.age / entry.life);
      entry.sprite.position.set(entry.x + entry.drift * u, entry.y + 1.7 * u - 0.6 * u * u, entry.z);
      const distance = camera.position.distanceTo(entry.sprite.position);
      // Petit rebond à l'apparition, taille apparente à peu près constante.
      const pop = u < 0.12 ? 0.6 + (u / 0.12) * 0.6 : 1.2 - Math.min(0.2, (u - 0.12) * 0.6);
      const height = THREE.MathUtils.clamp(distance * 0.05, 0.8, 7) * entry.scale * pop;
      entry.sprite.scale.set(height * entry.aspect, height, 1);
      entry.sprite.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
    }

    const { snapshot } = useWorldStore.getState();
    const now = performance.now();
    for (const stun of this.stuns) {
      const target = stun.targetId && now < stun.until && snapshot ? this.locate(stun.targetId) : null;
      stun.group.children.forEach((child, i) => {
        const star = child as THREE.Sprite;
        star.material.opacity = target ? 0.9 : 0;
        if (!target) return;
        const angle = now / 260 + (i / STARS_PER_STUN) * Math.PI * 2;
        star.position.set(target.x + Math.cos(angle) * target.radius, target.y + Math.sin(now / 180 + i) * 0.12, target.z + Math.sin(angle) * target.radius);
      });
    }
  }

  /** Position au-dessus d'un régiment ou d'un Seigneur étourdi. */
  private locate(id: string) {
    const snapshot = useWorldStore.getState().snapshot;
    if (!snapshot) return null;
    if (id.startsWith("hero:")) {
      const hero = snapshot.heroes[id.slice("hero:".length)];
      return hero?.alive ? { x: hero.x, y: groundAt(hero.x, hero.z) + HERO_HEIGHT + 0.5, z: hero.z, radius: 0.7 } : null;
    }
    const army = snapshot.armies[id];
    return army ? { x: army.x, y: groundAt(army.x, army.z) + 4, z: army.z, radius: 2.2 } : null;
  }

  dispose() {
    this.sparks.dispose();
    this.dust.dispose();
    this.ringGeometry.dispose();
    for (const entry of this.numbers) {
      entry.texture.dispose();
      entry.sprite.material.dispose();
    }
    for (const flash of this.flashes) flash.object.material.dispose();
    for (const ring of this.rings) ring.object.material.dispose();
    for (const stun of this.stuns) for (const child of stun.group.children) (child as THREE.Sprite).material.dispose();
  }
}

export function CombatEffects() {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const engine = useRef<CombatEngine | null>(null);

  useEffect(() => {
    const instance = new CombatEngine();
    scene.add(instance.root);
    engine.current = instance;
    const off = onCombatEvent((event) => instance.handle(event, camera));
    return () => {
      off();
      scene.remove(instance.root);
      instance.dispose();
      engine.current = null;
    };
  }, [scene, camera]);

  useFrame(({ camera: current }, delta) => engine.current?.update(current, Math.min(delta, 0.1)));
  return null;
}
