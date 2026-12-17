"use client";

import { type House, UNITS, type UnitType } from "@realms/shared";
import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getSharedBannerTexture } from "@/heraldry/bannerTexture";
import { useWorldStore } from "@/stores/worldStore";
import { SEA_LEVEL } from "../config/world";
import { onCombatEvent } from "../lord/combatFeel";
import { terrain } from "../world/heightmap";
import { createClickGesture, LEFT_BUTTON, RIGHT_BUTTON } from "./clickGesture";
import { FIGURE_SCALE, formationRadius, GAIT_FREQUENCY, getFormation } from "./formation";
import { orderSelectedArmyToChase } from "./orders";
import { RELATION_COLORS, relationTo, type Relation } from "./relations";
import { getRoleTexture } from "./roleBadge";
import { createSoldierMaterials, SOLDIER_CLIP, setSoldierState, useSoldierAssets } from "./soldierKit";
import { createNeutralMaterial, gaitUniformsOf, getHouseMaterial, getUnitKit } from "./unitKit";

/** Vitesse de convergence vers la position synchronisée (patchs à 10 Hz). */
const POSITION_SMOOTHING = 10;
const HEADING_SMOOTHING = 6;
const BAR_WIDTH = 5;
const BAR_HIDE_DISTANCE = 22;
const POLE_HEIGHT = 5.5;

/** Réaction à un coup du Seigneur : recul de la formation et éclair sur les armures. */
const RECOIL_MS = 260;
const RECOIL_DISTANCE = 0.7;
const FLASH_MS = 220;
/** Soldats animés : durée du clip « coup reçu » et fondu entre deux clips. */
const BLOCK_MS = 420;
const CLIP_BLEND_S = 0.3;
const FLASH_WHITE_MS = 60;
const FLASH_WHITE = new THREE.Color(2.6, 2.6, 2.6);
const FLASH_RED = new THREE.Color(2.4, 0.55, 0.4);
const FLASH_CRIT = new THREE.Color(2.6, 1.9, 0.6);

const dummy = new THREE.Object3D();
const white = new THREE.Color("#ffffff");
const flashColor = new THREE.Color();

const groundAt = (x: number, z: number) => Math.max(terrain.heightAt(x, z), SEA_LEVEL - 0.4);

function shortestAngle(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function Regiment({ armyId }: { armyId: string }) {
  const unit = useWorldStore((s) => s.snapshot?.armies[armyId]?.unit);
  const ownerId = useWorldStore((s) => s.snapshot?.armies[armyId]?.ownerId);
  const house = useWorldStore((s) => (ownerId ? s.snapshot?.lords[ownerId]?.house : undefined));
  if (!unit || !ownerId || !house) return null;
  return <RegimentView armyId={armyId} unit={unit} ownerId={ownerId} house={house} />;
}

interface RegimentViewProps {
  armyId: string;
  unit: UnitType;
  ownerId: string;
  house: House;
}

function RegimentView({ armyId, unit, ownerId, house }: RegimentViewProps) {
  const relation = useWorldStore((s) => relationTo(s, ownerId));
  const selected = useWorldStore((s) => s.selectedArmyId === armyId);
  const visibleCount = useWorldStore((s) => Math.ceil(s.snapshot?.armies[armyId]?.count ?? 0));

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const flag = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const bar = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const badge = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const primary = useRef<THREE.InstancedMesh>(null);
  const secondary = useRef<THREE.InstancedMesh>(null);
  const neutral = useRef<THREE.InstancedMesh>(null);
  const soldier = useRef<THREE.InstancedMesh>(null);
  const motion = useRef({
    ready: false,
    x: 0,
    z: 0,
    heading: 0,
    drawnCount: -1,
    gait: 0,
    flashed: false,
    clip: SOLDIER_CLIP.idle as number,
    previousClip: SOLDIER_CLIP.idle as number,
    blend: 0,
  });
  /** Dernier coup du Seigneur encaissé : éclair sur l'armure et recul (direction normalisée). */
  const impact = useRef({ at: -Infinity, crit: false, dx: 0, dz: 0 });

  const kit = getUnitKit()[unit];
  const slots = getFormation(unit);
  const radius = formationRadius(unit);
  const size = UNITS[unit].size;
  const rear = Math.min(...slots.map(([, z]) => z)) - 1.5;
  const phase = useMemo(() => (armyId.length * 1.37) % (Math.PI * 2), [armyId]);
  const gaitMaterial = useMemo(() => createNeutralMaterial(), []);
  useEffect(() => () => gaitMaterial.material.dispose(), [gaitMaterial]);

  // Infanterie et archers : soldats animés (clips cuits en texture) dès que le modèle est chargé, figurines simples d'ici là.
  const soldierAssets = useSoldierAssets(unit === "infantry" || unit === "archer" ? unit : null);
  const rig = useMemo(
    () => (soldierAssets ? createSoldierMaterials(soldierAssets, house.primaryColor, house.secondaryColor) : null),
    [soldierAssets, house.primaryColor, house.secondaryColor],
  );
  useEffect(() => () => rig?.dispose(), [rig]);

  // Couleur par soldat présente dès le premier rendu : l'éclair d'impact ne change jamais de shader.
  useLayoutEffect(() => {
    for (const mesh of [primary.current, secondary.current, neutral.current, soldier.current]) {
      if (mesh && !mesh.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3);
    }
    motion.current.drawnCount = -1; // nouvelle instance de maillage : matrices à réécrire
  }, [size, rig]);

  useEffect(
    () =>
      onCombatEvent((event) => {
        if (event.type !== "heroStrike") return;
        const hit = event.hits.find((h) => h.id === armyId);
        if (!hit) return;
        const dx = hit.x - event.x;
        const dz = hit.z - event.z;
        const length = Math.hypot(dx, dz) || 1;
        impact.current = { at: performance.now(), crit: hit.crit, dx: dx / length, dz: dz / length };
      }),
    [armyId],
  );

  const gesture = useMemo(
    () =>
      createClickGesture((_, button) => {
        const store = useWorldStore.getState();
        if (button === LEFT_BUTTON && relation === "own" && store.cameraMode !== "embodied") store.selectArmy(armyId);
        if (button === RIGHT_BUTTON && (store.heroSelected || (store.selectedArmyId && store.selectedArmyId !== armyId))) orderSelectedArmyToChase(armyId);
      }),
    [armyId, relation],
  );

  useFrame(({ clock, camera }, delta) => {
    const army = useWorldStore.getState().snapshot?.armies[armyId];
    const g = root.current;
    const b = body.current;
    if (!army || !g || !b) return;

    const m = motion.current;
    if (!m.ready) {
      Object.assign(m, { ready: true, x: army.x, z: army.z, heading: army.heading });
    }
    const dx = army.x - m.x;
    const dz = army.z - m.z;
    const k = Math.min(1, delta * POSITION_SMOOTHING);
    m.x += dx * k;
    m.z += dz * k;
    m.heading += shortestAngle(m.heading, army.heading) * Math.min(1, delta * HEADING_SMOOTHING);

    const groundY = groundAt(m.x, m.z);
    const since = performance.now() - impact.current.at;
    const recoil = since < RECOIL_MS ? Math.sin((Math.PI * since) / RECOIL_MS) * RECOIL_DISTANCE : 0;
    g.position.set(m.x + impact.current.dx * recoil, groundY, m.z + impact.current.dz * recoil);
    b.rotation.y = m.heading;

    const t = clock.elapsedTime;
    const settling = Math.abs(dx) + Math.abs(dz) > 0.02;
    const walking = army.moving && !(army.fighting && (army.siegeTargetId || army.chaseTargetId));
    m.gait += ((walking || settling ? 1 : 0) - m.gait) * Math.min(1, delta * 5);
    const freq = GAIT_FREQUENCY[unit];
    const gait = neutral.current ? gaitUniformsOf(neutral.current.material) : null;
    if (gait) {
      gait.uGaitAmp.value = m.gait;
      gait.uGaitFreq.value = freq;
    }
    const count = Math.min(visibleCount, slots.length);

    // Soldats animés : choix du clip (attente, marche, coup reçu, combat) et fondu entre deux clips.
    if (rig) {
      const target =
        since < BLOCK_MS
          ? SOLDIER_CLIP.block
          : army.fighting
            ? SOLDIER_CLIP.attack
            : walking || settling
              ? SOLDIER_CLIP.walk
              : SOLDIER_CLIP.idle;
      if (target !== m.clip) {
        m.previousClip = m.clip;
        m.clip = target;
        m.blend = 1;
      }
      m.blend = Math.max(0, m.blend - delta / CLIP_BLEND_S);
      setSoldierState(rig.uniforms, t, m.clip, m.previousClip, m.blend);
    }

    if (m.gait > 0.01 || army.fighting || m.drawnCount !== count) {
      const cos = Math.cos(m.heading);
      const sin = Math.sin(m.heading);
      const mounted = unit === "cavalry";
      for (let i = 0; i < count; i++) {
        const [ox, oz] = slots[i];
        const wx = m.x + ox * cos + oz * sin;
        const wz = m.z - ox * sin + oz * cos;
        if (rig) {
          // L'animation cuite porte déjà le balancement : il ne reste que la position au sol et un léger désordre de cap.
          dummy.position.set(ox, groundAt(wx, wz) - groundY, oz);
          dummy.rotation.set(0, ((i * 0.37) % 0.3) - 0.15, 0);
        } else {
          // Même phase que le balancement des jambes dans le vertex shader (gl_InstanceID × 1,93).
          const stride = Math.sin(t * freq + i * 1.93);
          const bob = Math.abs(stride) * m.gait * (mounted ? 0.16 : 0.06) * FIGURE_SCALE;
          const lunge = army.fighting ? Math.max(0, Math.sin(t * 7 + i * 2.3)) * (mounted ? 0.6 : 0.35) * FIGURE_SCALE : 0;
          dummy.position.set(ox, groundAt(wx, wz) - groundY + bob, oz + lunge);
          dummy.rotation.set(
            mounted ? stride * 0.07 * m.gait : 0,
            ((i * 0.37) % 0.3) - 0.15,
            mounted ? 0 : stride * 0.05 * m.gait,
          );
        }
        dummy.scale.setScalar(FIGURE_SCALE);
        dummy.updateMatrix();
        primary.current?.setMatrixAt(i, dummy.matrix);
        secondary.current?.setMatrixAt(i, dummy.matrix);
        neutral.current?.setMatrixAt(i, dummy.matrix);
        soldier.current?.setMatrixAt(i, dummy.matrix);
      }
      for (const mesh of [primary.current, secondary.current, neutral.current, soldier.current]) {
        if (!mesh) continue;
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      m.drawnCount = count;
    }

    // Éclair sur l'armure : blanc à l'impact, puis rouge (or pour un coup critique), qui s'éteint.
    const flash = since < FLASH_MS ? 1 - since / FLASH_MS : 0;
    if (flash > 0 || m.flashed) {
      const target = impact.current.crit ? FLASH_CRIT : since < FLASH_WHITE_MS ? FLASH_WHITE : FLASH_RED;
      flashColor.copy(white).lerp(target, flash);
      for (const mesh of [primary.current, secondary.current, neutral.current, soldier.current]) {
        if (!mesh?.instanceColor) continue;
        for (let i = 0; i < count; i++) mesh.setColorAt(i, flashColor);
        mesh.instanceColor.needsUpdate = true;
      }
      m.flashed = flash > 0;
    }

    if (flag.current) flag.current.rotation.y = Math.sin(t * 2 + phase) * 0.25;

    if (bar.current) {
      if (bar.current.parent) bar.current.parent.visible = camera.position.distanceToSquared(g.position) > BAR_HIDE_DISTANCE ** 2;
      bar.current.scale.x = Math.max(0.001, army.count / size);
      const flash = army.fighting ? 0.5 + 0.5 * Math.sin(t * 16) : 0;
      bar.current.material.color.set(RELATION_COLORS[relation]).lerp(white, flash * 0.6);
    }

    // Médaillon de mission : couronne (suite du Seigneur) ou bouclier (garde du château).
    if (badge.current) {
      const texture = getRoleTexture(army.role);
      if (badge.current.material.map !== texture) {
        badge.current.material.map = texture;
        badge.current.material.needsUpdate = true;
      }
    }

    if (ring.current) {
      const material = ring.current.material as THREE.MeshBasicMaterial;
      material.opacity = 0.65 + 0.3 * Math.sin(t * 5);
    }
  });

  return (
    <group
      ref={root}
      onPointerDown={gesture.onPointerDown}
      onPointerUp={gesture.onPointerUp}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = relation === "own" ? "pointer" : "crosshair";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <group ref={body}>
        {rig && soldierAssets ? (
          <instancedMesh
            ref={soldier}
            args={[soldierAssets.geometry, rig.material, size]}
            customDepthMaterial={rig.depth}
            castShadow
            frustumCulled={false}
          />
        ) : (
          <>
            <instancedMesh ref={primary} args={[kit.primary, getHouseMaterial(house.primaryColor), size]} castShadow frustumCulled={false} />
            <instancedMesh ref={secondary} args={[kit.secondary, getHouseMaterial(house.secondaryColor), size]} castShadow frustumCulled={false} />
            <instancedMesh ref={neutral} args={[kit.neutral, gaitMaterial.material, size]} castShadow frustumCulled={false} />
          </>
        )}

        {/* Étendard du régiment */}
        <mesh position={[0, POLE_HEIGHT / 2, rear]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, POLE_HEIGHT, 5]} />
          <meshStandardMaterial color="#3a2a1a" />
        </mesh>
        <mesh ref={flag} position={[0, POLE_HEIGHT - 0.85, rear]}>
          <planeGeometry args={[2.4, 1.5]} />
          <meshStandardMaterial map={getSharedBannerTexture(house)} side={THREE.DoubleSide} roughness={0.85} />
        </mesh>

        {/* Volume de clic invisible : plus facile à viser que les figurines. */}
        <mesh position={[0, 1.6, 0]}>
          <cylinderGeometry args={[radius, radius, 3.2, 16]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {selected && (
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.3} renderOrder={10}>
          <ringGeometry args={[radius, radius + 0.6, 48]} />
          <meshBasicMaterial color="#ffd166" transparent depthTest={false} toneMapped={false} />
        </mesh>
      )}

      <StrengthBar barRef={bar} badgeRef={badge} relation={relation} height={POLE_HEIGHT + 1.2} />
    </group>
  );
}

const barGeometry = new THREE.PlaneGeometry(BAR_WIDTH, 0.45).translate(BAR_WIDTH / 2, 0, 0);

interface StrengthBarProps {
  barRef: RefObject<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null>;
  badgeRef: RefObject<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null>;
  relation: Relation;
  height: number;
}

/** Étiquette du régiment : jauge d'effectif et, pour les nôtres, médaillon de mission à sa gauche. */
function StrengthBar({ barRef, badgeRef, relation, height }: StrengthBarProps) {
  return (
    <Billboard position={[0, height, 0]}>
      <mesh renderOrder={5}>
        <planeGeometry args={[BAR_WIDTH + 0.3, 0.75]} />
        <meshBasicMaterial color="#0b0b0b" transparent opacity={0.75} depthWrite={false} />
      </mesh>
      <mesh ref={barRef} geometry={barGeometry} position={[-BAR_WIDTH / 2, 0, 0.01]} renderOrder={6}>
        <meshBasicMaterial color={RELATION_COLORS[relation]} toneMapped={false} />
      </mesh>
      {relation === "own" && (
        <mesh ref={badgeRef} position={[-BAR_WIDTH / 2 - 0.95, 0, 0.02]} renderOrder={7}>
          <planeGeometry args={[1.35, 1.35]} />
          <meshBasicMaterial transparent toneMapped={false} depthWrite={false} />
        </mesh>
      )}
    </Billboard>
  );
}


