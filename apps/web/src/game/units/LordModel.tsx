"use client";

import { HERO_SPEED, type House } from "@realms/shared";
import { createPortal, useFrame, useLoader } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { getSharedCapeTexture } from "@/heraldry/bannerTexture";
import { useWorldStore } from "@/stores/worldStore";

const LORD_MODEL_URL = "/models/lord.glb";
/** Le Paladin mesure 1,85 m casque compris : on l'amène à la stature du Seigneur. */
export const LORD_MODEL_SCALE = 1.72;
/** Vitesse propre du clip de course Mixamo (2,55 m/s), à l'échelle du modèle. */
const RUN_CLIP_SPEED = 2.55 * LORD_MODEL_SCALE;
const RUN_THRESHOLD = 0.6;
const FADE = 0.25;
const FIGHT_SEQUENCE = ["attack", "attack", "block"] as const;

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

interface LordRig {
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  materials: THREE.Material[];
  capeMount: THREE.Object3D;
  crownMount: THREE.Object3D;
  current: THREE.AnimationAction | null;
  fightStep: number;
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

function createLordRig(gltf: GLTF, houseColor: string): LordRig {
  const scene = cloneSkinned(gltf.scene) as THREE.Group;
  const tinted = new Map<THREE.Material, THREE.Material>();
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
  return {
    scene,
    mixer,
    actions,
    materials: [...tinted.values()],
    capeMount: createMount(scene.getObjectByName("mixamorigSpine2"), scene),
    crownMount: createMount(scene.getObjectByName("mixamorigHead"), scene),
    current: null,
    fightStep: 0,
  };
}

function play(rig: LordRig, name: string, once = false) {
  const next = rig.actions[name];
  if (!next) return;
  if (next === rig.current) {
    if (once) next.reset().play();
    return;
  }
  next.reset();
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = once;
  next.play();
  if (rig.current) next.crossFadeFrom(rig.current, FADE, false);
  rig.current = next;
}

function animateLord(rig: LordRig, speed: number, fighting: boolean, dying: boolean, delta: number) {
  if (dying) {
    // Une seule chute, puis le corps reste étendu sur la dernière image.
    if (rig.current !== rig.actions.death) play(rig, "death", true);
  } else if (fighting) {
    const current = rig.current;
    const inFight = current && FIGHT_SEQUENCE.some((name) => rig.actions[name] === current);
    const done = current && current.time >= current.getClip().duration - FADE;
    if (!inFight || done) {
      rig.fightStep = inFight ? (rig.fightStep + 1) % FIGHT_SEQUENCE.length : 0;
      play(rig, FIGHT_SEQUENCE[rig.fightStep], true);
    }
  } else if (speed > RUN_THRESHOLD) {
    play(rig, "run");
    rig.actions.run?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / RUN_CLIP_SPEED, 0.6, 1.7));
  } else {
    play(rig, "idle");
  }
  rig.mixer.update(delta);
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

/** Le Seigneur animé (Paladin Mixamo) : tabard aux couleurs de la Maison, cape et couronne. */
export function LordModel({ heroId, house, motion, dying = false }: LordModelProps) {
  const gltf = useLoader(GLTFLoader, LORD_MODEL_URL, configureLoader);
  const rig = useMemo(() => createLordRig(gltf, house.primaryColor), [gltf, house.primaryColor]);
  useEffect(() => () => disposeLordRig(rig), [rig]);

  const capeGeometry = useMemo(() => createCapeGeometry(), []);
  useEffect(() => () => capeGeometry.dispose(), [capeGeometry]);
  const cape = useRef<THREE.Mesh>(null);

  useFrame(({ clock }, delta) => {
    const hero = useWorldStore.getState().snapshot?.heroes[heroId];
    const speed = motion.current?.speed ?? 0;
    animateLord(rig, speed, Boolean(hero?.fighting), dying, delta);
    if (cape.current) waveCape(cape.current, clock.elapsedTime, dying ? 0 : Math.min(1, speed / HERO_SPEED));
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
