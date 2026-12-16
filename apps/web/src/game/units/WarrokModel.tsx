"use client";

import { type HeroPose, STRIKES } from "@realms/shared";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { useWorldStore } from "@/stores/worldStore";
import { animationScale, onCombatEvent } from "../lord/combatFeel";
import { getRadialGlowTexture } from "../textures/procedural";
import type { LordMotion } from "./LordModel";
import { HIT_FLASH, HIT_FLASH_MS, poseDuration } from "./poses";

const WARROK_URL = "/models/warrok.glb";
/** Warrok mesure environ 2,1 m : on le rend un peu plus massif que le Paladin. */
const WARROK_SCALE = 1.55;
const WALK_CLIP_SPEED = 1.33 * WARROK_SCALE;
const RUN_CLIP_SPEED = 2.4 * WARROK_SCALE;
const WALK_THRESHOLD = 0.6;
const RUN_THRESHOLD = 3.5;
const FADE = 0.25;
/** Impact de la fauche (« Mutant Swiping »), mesuré par `npm run models`. */
const SWIPE_IMPACT_S = 1.23;
/** Départ dans le clip : l'écrasement montre tout son armé (on a le temps de l'esquiver). */
const STRIKE_FROM: Partial<Record<HeroPose, number>> = { brute: 0.6, smash: 0.15 };

const configureLoader = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

export function preloadWarrokModel() {
  useLoader.preload(GLTFLoader, WARROK_URL, configureLoader);
}

interface WarrokRig {
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  materials: THREE.MeshStandardMaterial[];
  current: THREE.AnimationAction | null;
  pose: { name: HeroPose; started: number; durationMs: number } | null;
  clock: number;
  serverSeq: number;
  flash: { until: number; color: { r: number; g: number; b: number } };
}

function createRig(gltf: GLTF): WarrokRig {
  const scene = cloneSkinned(gltf.scene) as THREE.Group;
  const materials: THREE.MeshStandardMaterial[] = [];
  scene.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    materials.push(material);
    mesh.material = material;
  });
  const mixer = new THREE.AnimationMixer(scene);
  const actions = Object.fromEntries(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
  return { scene, mixer, actions, materials, current: null, pose: null, clock: 0, serverSeq: -1, flash: { until: 0, color: HIT_FLASH.hit } };
}

function play(rig: WarrokRig, name: string, once = false, from = 0, timeScale = 1) {
  const next = rig.actions[name];
  if (!next) return;
  if (next === rig.current && !once) return;
  const previous = rig.current;
  next.reset();
  next.setEffectiveTimeScale(timeScale);
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = once;
  next.time = from;
  next.play();
  if (previous && previous !== next) next.crossFadeFrom(previous, once ? 0.1 : FADE, false);
  rig.current = next;
}

function animate(rig: WarrokRig, speed: number, brawling: boolean, dying: boolean) {
  if (dying) {
    if (rig.current !== rig.actions.death) play(rig, "death", true);
    return;
  }
  const pose = rig.pose;
  if (pose && (rig.clock - pose.started) * 1000 < pose.durationMs) {
    if (pose.name === "brute" || pose.name === "smash") return;
  } else {
    rig.pose = null;
  }
  // Contre des soldats, il fauche en boucle ; face à un Seigneur, chaque coup est télégraphié (posture synchronisée).
  if (brawling) {
    const current = rig.current;
    const done = current === rig.actions.attack && current.time >= current.getClip().duration - FADE;
    if (current !== rig.actions.attack || done) play(rig, "attack", true);
    return;
  }
  if (speed > RUN_THRESHOLD) {
    play(rig, "run");
    rig.actions.run?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / RUN_CLIP_SPEED, 0.75, 1.8));
  } else if (speed > WALK_THRESHOLD) {
    play(rig, "walk");
    rig.actions.walk?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / WALK_CLIP_SPEED, 0.75, 1.45));
  } else {
    play(rig, "idle");
  }
}

function syncPose(rig: WarrokRig, pose: HeroPose, poseSeq: number) {
  if (poseSeq === rig.serverSeq) return;
  const first = rig.serverSeq < 0;
  rig.serverSeq = poseSeq;
  if (first || pose === "" || pose === "guard") return;
  rig.pose = { name: pose, started: rig.clock, durationMs: poseDuration(pose) };
  const from = STRIKE_FROM[pose];
  if (from !== undefined && (pose === "brute" || pose === "smash")) {
    play(rig, "attack", true, from, (SWIPE_IMPACT_S - from) / (STRIKES[pose].windupMs / 1000));
  }
}

/** Recul et vacillement procéduraux (Warrok n'a pas de clip de réaction). */
function react(rig: WarrokRig) {
  const pose = rig.pose;
  rig.scene.rotation.set(0, 0, 0);
  if (!pose) return;
  const t = ((rig.clock - pose.started) * 1000) / pose.durationMs;
  if (pose.name === "hit" || pose.name === "stagger") rig.scene.rotation.x = -0.22 * Math.sin(Math.PI * Math.min(1, t)) * (pose.name === "stagger" ? 1.6 : 1);
  if (pose.name === "stun") {
    rig.scene.rotation.z = 0.12 * Math.sin(rig.clock * 9);
    rig.scene.rotation.x = -0.08;
  }
}

interface WarrokModelProps {
  heroId: string;
  motion: RefObject<LordMotion>;
  dying?: boolean;
}

/** Le Seigneur ennemi (Warrok Mixamo) : ni cape ni couronne, ses propres animations et ses coups télégraphiés. */
export function WarrokModel({ heroId, motion, dying = false }: WarrokModelProps) {
  const gltf = useLoader(GLTFLoader, WARROK_URL, configureLoader);
  const rig = useMemo(() => createRig(gltf), [gltf]);
  const telegraph = useRef<THREE.Sprite>(null);
  useEffect(
    () => () => {
      rig.mixer.stopAllAction();
      for (const material of rig.materials) material.dispose();
    },
    [rig],
  );

  useEffect(
    () =>
      onCombatEvent((event) => {
        if (event.type !== "heroStrike") return;
        const hit = event.hits.find((h) => h.id === `hero:${heroId}`);
        if (hit) rig.flash = { until: performance.now() + HIT_FLASH_MS, color: HIT_FLASH.hit };
      }),
    [heroId, rig],
  );

  const live = useRef(rig);
  useLayoutEffect(() => {
    live.current = rig;
  }, [rig]);

  useFrame(({ clock }, delta) => {
    const rig = live.current;
    const hero = useWorldStore.getState().snapshot?.heroes[heroId];
    const scaled = delta * animationScale();
    rig.clock += scaled;
    if (hero && !dying) syncPose(rig, hero.pose, hero.poseSeq);
    const brawling = Boolean(hero?.fighting) && !hero?.engagedId.startsWith("hero:");
    animate(rig, motion.current?.speed ?? 0, brawling, dying);
    rig.mixer.update(scaled);
    react(rig);

    const flash = Math.max(0, (rig.flash.until - performance.now()) / HIT_FLASH_MS);
    for (const material of rig.materials) material.emissive?.setRGB(rig.flash.color.r * flash, rig.flash.color.g * flash, rig.flash.color.b * flash);

    // Avertissement de l'écrasement : une lueur rouge enfle sur son poing, à esquiver plutôt qu'à parer.
    const sprite = telegraph.current;
    if (sprite) {
      const pose = rig.pose;
      const charge = pose?.name === "smash" ? ((rig.clock - pose.started) * 1000) / STRIKES.smash.windupMs : 0;
      const glow = charge > 0 && charge < 1.1 ? Math.min(1, charge * 1.3) : 0;
      sprite.material.opacity = glow * (0.75 + 0.25 * Math.sin(clock.elapsedTime * 30));
      sprite.scale.setScalar(0.6 + 1.6 * glow);
    }
  });

  return (
    <>
      <primitive object={rig.scene} scale={WARROK_SCALE} />
      <sprite ref={telegraph} position={[0.4, 2.6, 0.5]} renderOrder={7}>
        <spriteMaterial map={getRadialGlowTexture()} color="#ff3a1a" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </>
  );
}
