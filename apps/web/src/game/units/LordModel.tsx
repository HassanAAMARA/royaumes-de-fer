"use client";

import { HERO_SPEED, type HeroPose, type House, STRIKES } from "@realms/shared";
import { createPortal, useFrame, useLoader, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { getSharedCapeTexture } from "@/heraldry/bannerTexture";
import { useWorldStore } from "@/stores/worldStore";
import { SwordTrail } from "../effects/SwordTrail";
import { animationScale, localPose, onCombatEvent } from "../lord/combatFeel";
import { heroControl } from "../lord/heroControl";
import { getRadialGlowTexture } from "../textures/procedural";
import { HIT_FLASH, HIT_FLASH_MS, isStrike, poseDuration, samePoseFamily } from "./poses";

const LORD_MODEL_URL = "/models/lord.glb";
/** Le Paladin mesure 1,85 m casque compris : on l'amène à la stature du Seigneur. */
export const LORD_MODEL_SCALE = 1.72;
/**
 * Vitesse au sol des clips Mixamo (m/s), à l'échelle du modèle.
 * En dessous de la course, le Seigneur marche l'épée au poing ; à pleine allure, il court.
 */
const WALK_CLIP_SPEED = 1.51 * LORD_MODEL_SCALE;
const RUN_CLIP_SPEED = 4.13 * LORD_MODEL_SCALE;
const WALK_THRESHOLD = 0.6;
const RUN_THRESHOLD = 3.5;
const FADE = 0.25;
/** Entrée dans une frappe ou une esquive : fondu très court, le coup part tout de suite. */
const POSE_FADE = 0.07;
const FIGHT_SEQUENCE = ["attack", "attack", "block"] as const;
/** Après une action du joueur, l'attaque automatique ne reprend la main qu'après ce délai. */
const PASSIVE_RESUME_S = 1.5;

/*
 * Instant d'impact de chaque clip (bras droit au plus vite, mesuré par `npm run models`).
 * Départ et vitesse des clips sont calés pour que l'impact tombe à l'instant résolu par le serveur.
 */
const ATTACK_IMPACT_S = 0.85;
const STAB_IMPACT_S = 1.1;
const LEAP_IMPACT_S = 1.06;
const impactScale = (from: number, impact: number, windupMs: number) => (impact - from) / (windupMs / 1000);

interface PoseAnim {
  clip: string;
  /** Départ dans le clip (secondes). */
  from: number;
  scale: number;
  /** Balayage du buste : +1 de droite à gauche (coup horizontal), -1 en revers. */
  twist?: number;
}

const POSE_ANIMS: Partial<Record<HeroPose, PoseAnim>> = {
  light1: { clip: "attack", from: 0.55, scale: impactScale(0.55, ATTACK_IMPACT_S, STRIKES.light1.windupMs), twist: 1 },
  light2: { clip: "attack", from: 0.62, scale: impactScale(0.62, ATTACK_IMPACT_S, STRIKES.light2.windupMs), twist: -1 },
  light3: { clip: "stab", from: 0.75, scale: impactScale(0.75, STAB_IMPACT_S, STRIKES.light3.windupMs) },
  heavy: { clip: "attack", from: 0.05, scale: impactScale(0.05, ATTACK_IMPACT_S, STRIKES.heavy.windupMs) },
  execute: { clip: "leap", from: 0.3, scale: impactScale(0.3, LEAP_IMPACT_S, STRIKES.execute.windupMs) },
  dash: { clip: "run", from: 0, scale: 2.4 },
  dodge: { clip: "dodge", from: 0.08, scale: 2.4 },
  guard: { clip: "block", from: 0, scale: 1.8 },
  parry: { clip: "parry", from: 0, scale: 1.5 },
  hit: { clip: "hit", from: 0, scale: 1.7 },
  stagger: { clip: "hit", from: 0, scale: 0.9 },
  stun: { clip: "hit", from: 0.15, scale: 0.55 },
};
/** Deux actions sur le même clip d'attaque : deux coups enchaînés se fondent au lieu de sauter. */
const CLIP_TWIN: Record<string, string> = { attack: "attack2", attack2: "attack" };
/** Amplitude du balayage du buste (radians), répartie sur deux vertèbres. */
const TWIST = 0.55;
const UP = new THREE.Vector3(0, 1, 0);

/** Traînée de lame : couleur de la Maison mêlée d'or ; frappe lourde et coup de grâce en or rouge. */
const TRAIL_GOLD = new THREE.Color("#ffd98a");
const TRAIL_FIRE = new THREE.Color("#ff8a3a");
const BLADE_AURA_SPRITES = 4;

const CAPE_WIDTH = 0.42;
const CAPE_HEIGHT = 0.86;
/** Ancrage de la cape entre les omoplates, dans le repère du torse au repos (mètres). */
const CAPE_ANCHOR: [number, number, number] = [0, 0.16, -0.17];
/** Couronne posée sur le heaume, dans le repère de la tête au repos (mètres). */
const CROWN_OFFSET: [number, number, number] = [0, 0.19, 0.0];
const CROWN_SCALE = 0.68;
/** L'acier sombre du Paladin réfléchit davantage le ciel que le décor (0,45). */
const ARMOR_ENV_INTENSITY = 1.6;
const ARMOR_METAL_LIFT = 2.5;

const configureLoader = (loader: GLTFLoader) => {
  loader.setMeshoptDecoder(MeshoptDecoder);
};

export function preloadLordModel() {
  useLoader.preload(GLTFLoader, LORD_MODEL_URL, configureLoader);
}

const gold = new THREE.MeshStandardMaterial({ color: "#d9a93a", metalness: 0.85, roughness: 0.28, emissive: "#3a2806", emissiveIntensity: 0.3 });

interface ActivePose {
  name: HeroPose;
  anim: PoseAnim;
  /** Horloge des postures (secondes, ralentie par le micro-arrêt) au départ. */
  started: number;
  durationMs: number;
  local: boolean;
}

/** Garde et pointe de l'épée, dans le repère de l'os qui la porte. */
interface Blade {
  bone: THREE.Object3D;
  base: THREE.Vector3;
  tip: THREE.Vector3;
}

interface LordRig {
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  materials: THREE.MeshStandardMaterial[];
  capeMount: THREE.Object3D;
  crownMount: THREE.Object3D;
  spine: THREE.Object3D[];
  blade: Blade | null;
  current: THREE.AnimationAction | null;
  fightStep: number;
  pose: ActivePose | null;
  clock: number;
  lastPoseEnd: number;
  serverSeq: number;
  localSeq: number;
  flash: { until: number; color: { r: number; g: number; b: number } };
}

/** Repère accroché à un os mais aligné sur le modèle au repos : les décalages restent lisibles. */
function createMount(bone: THREE.Object3D | undefined, fallback: THREE.Object3D) {
  const mount = new THREE.Group();
  const parent = bone ?? fallback;
  parent.add(mount);
  mount.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert());
  return mount;
}

/** Le tissu (masque dans le canal R de la carte métal/rugosité) prend la couleur de la Maison. */
function tintMaterial(source: THREE.Material, houseColor: string) {
  const material = source.clone() as THREE.MeshStandardMaterial;
  material.envMapIntensity = ARMOR_ENV_INTENSITY;
  const tint = { value: new THREE.Color(houseColor) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHouseColor = tint;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uHouseColor;\n#define ARMOR_METAL_LIFT ${ARMOR_METAL_LIFT.toFixed(2)}`).replace(
      "#include <map_fragment>",
      `#include <map_fragment>
#ifdef USE_METALNESSMAP
      vec4 armorMasks = texture2D(metalnessMap, vMetalnessMapUv);
      // Diffuse Mixamo pensée pour du Phong : l'acier, rendu en métal, y serait presque noir.
      diffuseColor.rgb *= 1.0 + armorMasks.b * ARMOR_METAL_LIFT;
      float clothMask = armorMasks.r;
      float clothShade = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuseColor.rgb, uHouseColor * clamp(0.35 + clothShade * 9.0, 0.35, 1.15), clothMask);
#endif`,
    );
  };
  material.customProgramCacheKey = () => "lord-house-tint";
  return material;
}

/**
 * Repère la lame : sommets portés par l'os de l'épée (à défaut la main droite), la garde au plus près
 * de la main, la pointe au plus loin. Calculé une fois, pose de repos, dans le repère de l'os.
 */
function findBlade(scene: THREE.Object3D): Blade | null {
  const hand = scene.getObjectByName("mixamorigRightHand");
  const bone = scene.getObjectByName("mixamorigSword_joint") ?? hand;
  if (!bone || !hand) return null;
  const handWorld = hand.getWorldPosition(new THREE.Vector3());
  const vertex = new THREE.Vector3();
  let near: THREE.Vector3 | null = null;
  let far: THREE.Vector3 | null = null;
  let nearDistance = Infinity;
  let farDistance = -Infinity;
  scene.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const boneIndex = mesh.skeleton.bones.indexOf(bone as THREE.Bone);
    if (boneIndex < 0) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === boneIndex) weight += skinWeight.getComponent(i, k);
      if (weight < 0.5) continue;
      vertex.fromBufferAttribute(position, i);
      mesh.applyBoneTransform(i, vertex);
      vertex.applyMatrix4(mesh.matrixWorld);
      const distance = vertex.distanceTo(handWorld);
      if (distance < nearDistance) {
        nearDistance = distance;
        near = vertex.clone();
      }
      if (distance > farDistance) {
        farDistance = distance;
        far = vertex.clone();
      }
    }
  });
  if (!near || !far) return null;
  const hilt = bone.worldToLocal(near as THREE.Vector3);
  const tip = bone.worldToLocal(far as THREE.Vector3);
  // Le ruban part du talon de la lame, au-dessus de la garde.
  return { bone, base: hilt.clone().lerp(tip, 0.22), tip };
}

function createLordRig(gltf: GLTF, houseColor: string): LordRig {
  const scene = cloneSkinned(gltf.scene) as THREE.Group;
  const tinted = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  scene.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    // Les boîtes englobantes du maillage au repos ignorent l'animation.
    mesh.frustumCulled = false;
    const source = mesh.material as THREE.Material;
    if (!tinted.has(source)) tinted.set(source, tintMaterial(source, houseColor));
    mesh.material = tinted.get(source) as THREE.Material;
  });
  scene.updateMatrixWorld(true);
  const mixer = new THREE.AnimationMixer(scene);
  const actions = Object.fromEntries(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
  const attack = gltf.animations.find((clip) => clip.name === "attack");
  if (attack) actions.attack2 = mixer.clipAction(attack.clone());
  return {
    scene,
    mixer,
    actions,
    materials: [...tinted.values()],
    capeMount: createMount(scene.getObjectByName("mixamorigSpine2"), scene),
    crownMount: createMount(scene.getObjectByName("mixamorigHead"), scene),
    spine: ["mixamorigSpine1", "mixamorigSpine2"].map((name) => scene.getObjectByName(name)).filter((b): b is THREE.Object3D => !!b),
    blade: findBlade(scene),
    current: null,
    fightStep: 0,
    pose: null,
    clock: 0,
    lastPoseEnd: -Infinity,
    serverSeq: -1,
    localSeq: localPose.seq,
    flash: { until: 0, color: HIT_FLASH.hit },
  };
}

function play(rig: LordRig, name: string, once = false) {
  const next = rig.actions[name];
  if (!next) return;
  if (next === rig.current) {
    if (once) next.reset().setEffectiveTimeScale(1).play();
    return;
  }
  next.reset();
  next.setEffectiveTimeScale(1);
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = once;
  next.play();
  if (rig.current) next.crossFadeFrom(rig.current, FADE, false);
  rig.current = next;
}

/** Lance le clip d'une posture, calé sur l'instant d'impact, et le tient sur sa dernière image. */
function playPose(rig: LordRig, anim: PoseAnim) {
  let next = rig.actions[anim.clip];
  if (next && next === rig.current && CLIP_TWIN[anim.clip]) next = rig.actions[CLIP_TWIN[anim.clip]] ?? next;
  if (!next) return;
  const previous = rig.current;
  next.reset();
  next.setLoop(THREE.LoopOnce, 1);
  next.clampWhenFinished = true;
  next.time = anim.from;
  next.setEffectiveTimeScale(anim.scale);
  next.play();
  if (previous && previous !== next) next.crossFadeFrom(previous, POSE_FADE, false);
  rig.current = next;
}

function startPose(rig: LordRig, name: HeroPose, durationMs: number, local: boolean) {
  const anim = POSE_ANIMS[name];
  if (!anim || name === "guard") return;
  rig.pose = { name, anim, started: rig.clock, durationMs, local };
  playPose(rig, anim);
}

/** Postures nouvelles : jouées tout de suite pour notre Seigneur, à réception du serveur pour les autres. */
function syncPose(rig: LordRig, pose: HeroPose, poseSeq: number, own: boolean) {
  if (own && localPose.seq !== rig.localSeq) {
    rig.localSeq = localPose.seq;
    startPose(rig, localPose.pose, localPose.durationMs, true);
  }
  if (poseSeq === rig.serverSeq) return;
  const first = rig.serverSeq < 0;
  rig.serverSeq = poseSeq;
  if (first || pose === "" || pose === "guard") return;
  const current = rig.pose;
  const echo = own && current?.local && rig.clock - current.started < 0.8 && samePoseFamily(current.name, pose);
  if (!echo) startPose(rig, pose, poseDuration(pose), false);
}

function activePose(rig: LordRig) {
  const pose = rig.pose;
  if (!pose) return null;
  if ((rig.clock - pose.started) * 1000 < pose.durationMs) return pose;
  rig.pose = null;
  rig.lastPoseEnd = rig.clock;
  return null;
}

function animateLord(rig: LordRig, speed: number, fighting: boolean, guarding: boolean, dying: boolean) {
  const pose = activePose(rig);
  if (dying) {
    // Une seule chute, puis le corps reste étendu sur la dernière image.
    if (rig.current !== rig.actions.death) play(rig, "death", true);
  } else if (pose) {
    // Le clip de la posture tourne déjà (voir startPose).
  } else if (guarding) {
    const guard = POSE_ANIMS.guard;
    if (guard && rig.current !== rig.actions.block) playPose(rig, guard);
  } else if (fighting && rig.clock - rig.lastPoseEnd > PASSIVE_RESUME_S) {
    const current = rig.current;
    const inFight = current && FIGHT_SEQUENCE.some((name) => rig.actions[name] === current);
    const done = current && current.time >= current.getClip().duration - FADE;
    if (!inFight || done) {
      rig.fightStep = inFight ? (rig.fightStep + 1) % FIGHT_SEQUENCE.length : 0;
      play(rig, FIGHT_SEQUENCE[rig.fightStep], true);
    }
  } else if (speed > RUN_THRESHOLD) {
    play(rig, "run");
    rig.actions.run?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / RUN_CLIP_SPEED, 0.75, 1.6));
  } else if (speed > WALK_THRESHOLD) {
    play(rig, "walk");
    rig.actions.walk?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / WALK_CLIP_SPEED, 0.75, 1.45));
  } else {
    play(rig, "idle");
  }
}

const twistQuat = new THREE.Quaternion();

/** Balayage horizontal du buste pendant les deux premiers coups du combo (arcs opposés). */
function twistSpine(rig: LordRig, pose: ActivePose | null) {
  const direction = pose?.anim.twist;
  if (!pose || !direction || !isStrike(pose.name) || rig.spine.length === 0) return;
  const progress = ((rig.clock - pose.started) * 1000) / pose.durationMs;
  const impact = STRIKES[pose.name].windupMs / pose.durationMs;
  const swing = Math.cos(Math.PI * THREE.MathUtils.clamp(progress / (impact * 1.7), 0, 1));
  const settle = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);
  twistQuat.setFromAxisAngle(UP, (direction * TWIST * swing * settle) / rig.spine.length);
  for (const bone of rig.spine) bone.quaternion.multiply(twistQuat);
}

/** Fenêtre d'émission de la traînée : autour de l'impact (toute la ruée pour la charge éclair). */
function trailEmitting(pose: ActivePose | null, clock: number) {
  if (!pose || !isStrike(pose.name)) return false;
  const elapsed = (clock - pose.started) * 1000;
  if (pose.name === "dash") return true;
  const windup = STRIKES[pose.name].windupMs;
  return elapsed >= windup - 190 && elapsed <= windup + 170;
}

/** Réutilisable après coup : le mode strict de React rejoue les effets sur le même rig. */
function disposeLordRig(rig: LordRig) {
  rig.mixer.stopAllAction();
  rig.current = null;
  for (const material of rig.materials) material.dispose();
}

function createCapeGeometry() {
  const geometry = new THREE.PlaneGeometry(CAPE_WIDTH, CAPE_HEIGHT, 6, 12).translate(0, -CAPE_HEIGHT / 2, 0);
  // Face avant tournée vers l'arrière : le blason se lit, non inversé, depuis la caméra d'épaule.
  geometry.rotateY(Math.PI);
  geometry.userData.base = Float32Array.from(geometry.attributes.position.array);
  return geometry;
}

function waveCape(mesh: THREE.Mesh, t: number, flow: number) {
  const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const base = mesh.geometry.userData.base as Float32Array;
  for (let i = 0; i < position.count; i++) {
    const x0 = base[i * 3];
    const y0 = base[i * 3 + 1];
    const v = -y0 / CAPE_HEIGHT;
    const wave = Math.sin(t * (4 + flow * 4) - v * 4.5 + x0 * 4.6) * (0.03 + 0.09 * flow) * v;
    const back = v * 0.1 + v * v * (0.18 + 0.55 * flow);
    position.setXYZ(i, x0 * (1 + 0.25 * v), y0 + flow * v * v * 0.22, -back - wave);
  }
  position.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

export interface LordMotion {
  speed: number;
}

interface LordModelProps {
  heroId: string;
  house: House;
  motion: RefObject<LordMotion>;
  /** Le Seigneur est tombé : il joue sa mort une fois et reste au sol. */
  dying?: boolean;
}

const bladeBase = new THREE.Vector3();
const bladeTip = new THREE.Vector3();

/** Le Seigneur animé (Paladin Mixamo) : tabard aux couleurs de la Maison, cape, couronne, lame lumineuse au combat. */
export function LordModel({ heroId, house, motion, dying = false }: LordModelProps) {
  const gltf = useLoader(GLTFLoader, LORD_MODEL_URL, configureLoader);
  const scene = useThree((s) => s.scene);
  const rig = useMemo(() => createLordRig(gltf, house.primaryColor), [gltf, house.primaryColor]);
  useEffect(() => () => disposeLordRig(rig), [rig]);

  const houseTrail = useMemo(() => new THREE.Color(house.primaryColor).lerp(TRAIL_GOLD, 0.55).multiplyScalar(1.3), [house.primaryColor]);
  const trail = useMemo(() => new SwordTrail(houseTrail), [houseTrail]);
  useEffect(() => () => trail.dispose(), [trail]);
  const aura = useRef<(THREE.Sprite | null)[]>([]);

  const capeGeometry = useMemo(() => createCapeGeometry(), []);
  useEffect(() => () => capeGeometry.dispose(), [capeGeometry]);
  const cape = useRef<THREE.Mesh>(null);

  // Éclat de l'armure sous les coups et lors d'une parade parfaite.
  useEffect(
    () =>
      onCombatEvent((event) => {
        const now = performance.now();
        if (event.type === "heroParry" && event.heroId === heroId) {
          rig.flash = { until: now + HIT_FLASH_MS * 1.6, color: HIT_FLASH.parry };
        } else if (event.type === "heroStrike") {
          const hit = event.hits.find((h) => h.id === `hero:${heroId}`);
          if (hit) rig.flash = { until: now + HIT_FLASH_MS, color: hit.blocked ? HIT_FLASH.blocked : HIT_FLASH.hit };
        }
      }),
    [heroId, rig],
  );

  const live = useRef(rig);
  useLayoutEffect(() => {
    live.current = rig;
  }, [rig]);

  useFrame(({ clock }, delta) => {
    const rig = live.current;
    const store = useWorldStore.getState();
    const hero = store.snapshot?.heroes[heroId];
    const own = store.playerId === heroId && store.cameraMode === "embodied";
    const speed = motion.current?.speed ?? 0;
    const scaled = delta * animationScale();
    rig.clock += scaled;

    if (hero && !dying) syncPose(rig, hero.pose, hero.poseSeq, own);
    const guarding = !dying && (own ? heroControl.guarding : Boolean(hero?.guarding));
    animateLord(rig, speed, Boolean(hero?.fighting), guarding, dying);
    rig.mixer.update(scaled);
    const pose = rig.pose;
    twistSpine(rig, pose);
    if (cape.current) waveCape(cape.current, clock.elapsedTime, dying ? 0 : Math.min(1, speed / HERO_SPEED));

    // Éclat de l'armure.
    const now = performance.now();
    const flash = Math.max(0, (rig.flash.until - now) / HIT_FLASH_MS);
    for (const material of rig.materials) material.emissive.setRGB(rig.flash.color.r * flash, rig.flash.color.g * flash, rig.flash.color.b * flash);

    // Traînée de lame et aura de la frappe lourde.
    const blade = rig.blade;
    if (!blade) return;
    blade.bone.updateWorldMatrix(true, false);
    blade.bone.localToWorld(bladeBase.copy(blade.base));
    blade.bone.localToWorld(bladeTip.copy(blade.tip));
    const fiery = pose?.name === "heavy" || pose?.name === "execute";
    if (pose) trail.setColor(fiery ? TRAIL_FIRE : pose.name === "light3" ? TRAIL_GOLD : houseTrail, fiery ? 1.5 : 1.15);
    trail.update(bladeBase, bladeTip, trailEmitting(pose, rig.clock), scaled);

    const charging = pose?.name === "heavy" ? ((rig.clock - pose.started) * 1000) / STRIKES.heavy.windupMs : 0;
    const glow = charging <= 0 ? 0 : charging < 1 ? charging : Math.max(0, 1 - (charging - 1) * 2.5);
    aura.current.forEach((sprite, i) => {
      if (!sprite) return;
      const t = (i + 0.5) / BLADE_AURA_SPRITES;
      sprite.position.lerpVectors(bladeBase, bladeTip, t);
      const flicker = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 38 + i * 1.7);
      sprite.scale.setScalar((0.45 + 0.5 * glow) * flicker * (1.1 - t * 0.3));
      sprite.material.opacity = glow * 0.9;
    });
  });

  return (
    <>
      <primitive object={rig.scene} scale={LORD_MODEL_SCALE} />
      {createPortal(
        <mesh ref={cape} geometry={capeGeometry} position={CAPE_ANCHOR} castShadow>
          <meshStandardMaterial map={getSharedCapeTexture(house)} side={THREE.DoubleSide} roughness={0.85} />
        </mesh>,
        rig.capeMount,
      )}
      {createPortal(<Crown />, rig.crownMount)}
      {createPortal(
        <>
          <primitive object={trail.mesh} />
          {Array.from({ length: BLADE_AURA_SPRITES }, (_, i) => (
            <sprite
              key={i}
              ref={(sprite) => {
                aura.current[i] = sprite;
              }}
              renderOrder={7}
            >
              <spriteMaterial map={getRadialGlowTexture()} color={i % 2 ? "#ffcf6a" : "#ff5a24"} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </sprite>
          ))}
        </>,
        scene,
      )}
    </>
  );
}

function Crown() {
  return (
    <group position={CROWN_OFFSET} scale={CROWN_SCALE}>
      <mesh material={gold} castShadow>
        <cylinderGeometry args={[0.19, 0.19, 0.07, 16, 1, true]} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => {
        const angle = (i / 7) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.sin(angle) * 0.18, 0.08, Math.cos(angle) * 0.18]} material={gold}>
            <coneGeometry args={[0.035, 0.14, 4]} />
          </mesh>
        );
      })}
      <mesh position={[0, 0.02, 0.19]}>
        <sphereGeometry args={[0.03, 8, 6]} />
        <meshStandardMaterial color="#b3182b" emissive="#5a0812" roughness={0.3} />
      </mesh>
    </group>
  );
}
