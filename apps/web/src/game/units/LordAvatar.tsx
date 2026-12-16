"use client";

import { HERO_SPEED, heroDisplayName, LORD_AURA_RADIUS, type House } from "@realms/shared";
import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useShallow } from "zustand/react/shallow";
import { getSharedCapeTexture } from "@/heraldry/bannerTexture";
import { useWorldStore } from "@/stores/worldStore";
import { SEA_LEVEL } from "../config/world";
import { heroControl } from "../lord/heroControl";
import { terrain } from "../world/heightmap";
import { createClickGesture, LEFT_BUTTON, RIGHT_BUTTON } from "./clickGesture";
import { orderSelectedArmyTo } from "./orders";
import { RELATION_COLORS, relationTo } from "./relations";

/** Le Seigneur domine ses hommes d'armes (figurines à 1,15). */
export const HERO_SCALE = 1.6;
/** Hauteur du sommet de la couronne, en mètres monde. */
export const HERO_HEIGHT = 2.12 * HERO_SCALE;

const POSITION_SMOOTHING = 10;
const CAPE_WIDTH = 0.78;
const CAPE_HEIGHT = 1.12;
/** Bras d'épée levé : la grande épée repose sur l'épaule, lame vers l'arrière. */
const SWORD_ARM_REST = -0.9;const CAPE_ANCHOR: [number, number, number] = [0, 1.5, -0.24];
/** Distance parcourue avant de recaler l'anneau d'aura sur le relief. */
const AURA_REFIT_DISTANCE = 0.5;

const groundAt = (x: number, z: number) => Math.max(terrain.heightAt(x, z), SEA_LEVEL - 0.4);const shortestAngle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

const MATERIALS = {
  gold: new THREE.MeshStandardMaterial({ color: "#d9a93a", metalness: 0.85, roughness: 0.28, emissive: "#3a2806", emissiveIntensity: 0.6 }),
  // Sans carte d'environnement, un métal pur paraît noir : la lame garde une part diffuse.
  steel: new THREE.MeshStandardMaterial({ color: "#d4dae2", metalness: 0.55, roughness: 0.3 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: "#4b5158", metalness: 0.75, roughness: 0.4 }),
  leather: new THREE.MeshStandardMaterial({ color: "#3e2b1d", roughness: 0.85 }),
  visor: new THREE.MeshBasicMaterial({ color: "#0b0906" }),
};

export function LordAvatars() {
  const ids = useWorldStore(useShallow((s) => (s.snapshot ? Object.keys(s.snapshot.heroes) : [])));
  return (
    <>
      {ids.map((id) => (
        <LordAvatar key={id} heroId={id} />
      ))}
      <HeroMoveMarker />
    </>
  );
}

export function LordAvatar({ heroId }: { heroId: string }) {
  const ownerId = useWorldStore((s) => s.snapshot?.heroes[heroId]?.ownerId);
  const alive = useWorldStore((s) => s.snapshot?.heroes[heroId]?.alive ?? false);
  const generation = useWorldStore((s) => s.snapshot?.heroes[heroId]?.generation ?? 1);
  const house = useWorldStore((s) => (ownerId ? s.snapshot?.lords[ownerId]?.house : undefined));
  if (!ownerId || !house || !alive) return null;
  // Un héritier est un nouveau personnage : on repart d'une animation neuve.
  return <LordFigure key={generation} heroId={heroId} ownerId={ownerId} house={house} generation={generation} />;
}

interface LordFigureProps {
  heroId: string;
  ownerId: string;
  house: House;
  generation: number;
}

function createCapeGeometry() {
  const geometry = new THREE.PlaneGeometry(CAPE_WIDTH, CAPE_HEIGHT, 6, 12).translate(0, -CAPE_HEIGHT / 2, 0);
  // Face avant tournée vers l'arrière : le blason se lit, non inversé, depuis la caméra d'épaule.
  geometry.rotateY(Math.PI);
  geometry.userData.base = Float32Array.from(geometry.attributes.position.array);
  return geometry;
}

function createAuraGeometry() {
  const geometry = new THREE.RingGeometry(LORD_AURA_RADIUS - 0.6, LORD_AURA_RADIUS, 120, 1).rotateX(-Math.PI / 2);
  geometry.userData.base = Float32Array.from(geometry.attributes.position.array);
  return geometry;
}

function LordFigure({ heroId, ownerId, house, generation }: LordFigureProps) {
  const relation = useWorldStore((s) => relationTo(s, ownerId));
  const selected = useWorldStore((s) => s.heroSelected && s.playerId === ownerId);
  const embodiedSelf = useWorldStore((s) => s.cameraMode === "embodied" && s.playerId === ownerId);
  const name = heroDisplayName(house.lord.name, generation);

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const cape = useRef<THREE.Mesh>(null);
  const aura = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const glow = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const hpFill = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);  const motion = useRef({ ready: false, x: 0, z: 0, heading: 0, speed: 0, gait: 0, stride: 0, auraX: Infinity, auraZ: Infinity });

  const capeGeometry = useMemo(() => createCapeGeometry(), []);
  const auraGeometry = useMemo(() => createAuraGeometry(), []);
  const nameLabel = useMemo(() => createNameTexture(name), [name]);
  useEffect(
    () => () => {
      capeGeometry.dispose();
      auraGeometry.dispose();
    },
    [capeGeometry, auraGeometry],
  );
  useEffect(() => () => nameLabel.texture.dispose(), [nameLabel]);

  const primary = house.primaryColor;
  const secondary = house.secondaryColor;
  const auraColor = relation === "enemy" ? "#e2533d" : "#ffd27a";

  const gesture = useMemo(
    () =>
      createClickGesture((_, button) => {
        const store = useWorldStore.getState();
        const hero = store.snapshot?.heroes[heroId];
        if (button === LEFT_BUTTON && relation === "own") store.selectHero(true);
        if (button === RIGHT_BUTTON && hero && store.selectedArmyId) orderSelectedArmyTo(hero.x, hero.z);
      }),
    [heroId, relation],
  );

  useFrame(({ clock }, delta) => {
    const store = useWorldStore.getState();
    const hero = store.snapshot?.heroes[heroId];
    const g = root.current;
    const b = body.current;
    if (!hero || !g || !b) return;

    // Vue Incarnée : notre propre Seigneur suit la position prédite localement, sans latence.
    const predicted = store.cameraMode === "embodied" && store.playerId === ownerId && heroControl.ready;
    const tx = predicted ? heroControl.x : hero.x;
    const tz = predicted ? heroControl.z : hero.z;
    const th = predicted ? heroControl.heading : hero.heading;

    const m = motion.current;
    if (!m.ready) Object.assign(m, { ready: true, x: tx, z: tz, heading: th });
    const px = m.x;
    const pz = m.z;
    if (predicted) {
      m.x = tx;
      m.z = tz;
    } else {
      const k = Math.min(1, delta * POSITION_SMOOTHING);
      m.x += (tx - m.x) * k;
      m.z += (tz - m.z) * k;
    }
    m.heading += shortestAngle(m.heading, th) * Math.min(1, delta * (predicted ? 14 : 6));

    const moved = Math.hypot(m.x - px, m.z - pz);
    const speed = delta > 0 ? moved / delta : 0;
    m.speed += (speed - m.speed) * Math.min(1, delta * 8);
    const flow = Math.min(1, m.speed / HERO_SPEED);
    m.gait += ((m.speed > 0.4 ? 1 : 0) - m.gait) * Math.min(1, delta * 6);
    // Foulée calée sur la distance parcourue : les pieds ne glissent pas.
    m.stride += moved / (0.42 * HERO_SCALE);

    const t = clock.elapsedTime;
    const groundY = groundAt(m.x, m.z);
    g.position.set(m.x, groundY, m.z);
    b.rotation.y = m.heading;
    b.position.y = Math.abs(Math.sin(m.stride)) * 0.05 * m.gait * HERO_SCALE + Math.sin(t * 1.6) * 0.012;

    const swing = Math.sin(m.stride) * 0.6 * m.gait;
    if (legL.current) legL.current.rotation.x = swing;
    if (legR.current) legR.current.rotation.x = -swing;
    if (armL.current) armL.current.rotation.x = -swing * 0.7 - 0.08;
    if (armR.current) {
      // Au combat, la grande épée s'abat en moulinets ; sinon elle repose sur l'épaule.
      armR.current.rotation.x = hero.fighting ? -1.6 + Math.sin(t * 7.5) * 1.1 : SWORD_ARM_REST + swing * 0.08 + Math.sin(t * 1.6) * 0.02;
    }

    const capeMesh = cape.current;
    if (capeMesh) {
      const position = capeMesh.geometry.attributes.position as THREE.BufferAttribute;
      const base = capeMesh.geometry.userData.base as Float32Array;
      for (let i = 0; i < position.count; i++) {
        const x0 = base[i * 3];
        const y0 = base[i * 3 + 1];
        const v = -y0 / CAPE_HEIGHT;
        const wave = Math.sin(t * (4 + flow * 4) - v * 4.5 + x0 * 3.2) * (0.035 + 0.11 * flow) * v;
        const back = v * 0.12 + v * v * (0.25 + 0.7 * flow);
        position.setXYZ(i, x0 * (1 + 0.18 * v), y0 + flow * v * v * 0.3, -back - wave);
      }
      position.needsUpdate = true;
      capeMesh.geometry.computeVertexNormals();
    }

    const ring = aura.current;
    if (ring) {
      ring.material.opacity = (relation === "enemy" ? 0.18 : 0.26) + 0.1 * Math.sin(t * 2.2);
      if (Math.hypot(m.x - m.auraX, m.z - m.auraZ) > AURA_REFIT_DISTANCE) {
        // L'anneau épouse le relief au lieu de s'enfoncer dans les collines.
        const position = ring.geometry.attributes.position as THREE.BufferAttribute;
        const base = ring.geometry.userData.base as Float32Array;
        for (let i = 0; i < position.count; i++) {
          const x = base[i * 3];
          const z = base[i * 3 + 2];
          position.setY(i, groundAt(m.x + x, m.z + z) - groundY + 0.35);
        }
        position.needsUpdate = true;
        ring.geometry.computeBoundingSphere();
        m.auraX = m.x;
        m.auraZ = m.z;
      }
    }
    if (glow.current) glow.current.material.opacity = 0.32 + 0.12 * Math.sin(t * 3);

    if (hpFill.current) {
      hpFill.current.scale.x = Math.max(0.001, hero.hp / hero.maxHp);
      hpFill.current.material.color.set(hero.fighting && Math.sin(t * 16) > 0 ? "#fff3c4" : RELATION_COLORS[relation]);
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
        <group scale={HERO_SCALE}>
          {/* Jambes : jambières d'acier et bottes, articulées aux hanches. */}
          {([-1, 1] as const).map((side) => (
            <group key={side} ref={side < 0 ? legL : legR} position={[side * 0.13, 0.86, 0]}>
              <mesh position={[0, -0.38, 0]} material={MATERIALS.darkSteel} castShadow>
                <boxGeometry args={[0.17, 0.76, 0.19]} />
              </mesh>
              <mesh position={[0, -0.36, 0.1]} material={MATERIALS.steel} castShadow>
                <boxGeometry args={[0.12, 0.16, 0.04]} />
              </mesh>
              <mesh position={[0, -0.8, 0.05]} material={MATERIALS.leather} castShadow>
                <boxGeometry args={[0.19, 0.12, 0.32]} />
              </mesh>
            </group>
          ))}

          {/* Surcot aux couleurs de la Maison sur la cotte de plates. */}
          <mesh position={[0, 0.82, 0]} castShadow>
            <cylinderGeometry args={[0.28, 0.36, 0.56, 10]} />
            <meshStandardMaterial color={primary} roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow>
            <boxGeometry args={[0.58, 0.62, 0.36]} />
            <meshStandardMaterial color={primary} roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.24, 0.183]}>
            <boxGeometry args={[0.15, 0.52, 0.01]} />
            <meshStandardMaterial color={secondary} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.98, 0]} material={MATERIALS.leather}>
            <boxGeometry args={[0.6, 0.08, 0.38]} />
          </mesh>
          <mesh position={[0, 0.98, 0.195]} material={MATERIALS.gold}>
            <boxGeometry args={[0.1, 0.07, 0.02]} />
          </mesh>
          <mesh position={[0, 1.58, 0]} material={MATERIALS.steel} castShadow>
            <cylinderGeometry args={[0.16, 0.22, 0.12, 10]} />
          </mesh>

          {/* Épaulières à liseré d'or. */}
          {([-1, 1] as const).map((side) => (
            <group key={side} position={[side * 0.37, 1.52, 0]}>
              <mesh scale={[1.25, 0.8, 1.15]} material={MATERIALS.steel} castShadow>
                <sphereGeometry args={[0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
              </mesh>
              <mesh position={[0, -0.01, 0]} rotation-x={Math.PI / 2} material={MATERIALS.gold}>
                <torusGeometry args={[0.2, 0.018, 6, 16]} />
              </mesh>
            </group>
          ))}

          {/* Bras gauche : balancement de marche. */}
          <group ref={armL} position={[-0.38, 1.47, 0]}>
            <mesh position={[0, -0.26, 0]} material={MATERIALS.steel} castShadow>
              <boxGeometry args={[0.14, 0.5, 0.15]} />
            </mesh>
            <mesh position={[0, -0.56, 0.02]} material={MATERIALS.darkSteel} castShadow>
              <boxGeometry args={[0.15, 0.15, 0.17]} />
            </mesh>
          </group>

          {/* Bras droit et grande épée à deux mains. */}
          <group ref={armR} position={[0.38, 1.47, 0]}>
            <mesh position={[0, -0.26, 0]} material={MATERIALS.steel} castShadow>
              <boxGeometry args={[0.14, 0.5, 0.15]} />
            </mesh>
            <mesh position={[0, -0.56, 0.02]} material={MATERIALS.darkSteel} castShadow>
              <boxGeometry args={[0.15, 0.15, 0.17]} />
            </mesh>
            {/* Lame inclinée vers l'arrière : au repos, elle passe au-dessus de l'épaule. */}
            <group position={[-0.04, -0.58, 0.06]} rotation={[0.12, 0, 0.12]}>
              <mesh material={MATERIALS.leather}>
                <cylinderGeometry args={[0.032, 0.032, 0.34, 6]} />
              </mesh>
              <mesh position={[0, -0.2, 0]} material={MATERIALS.gold}>
                <sphereGeometry args={[0.06, 8, 6]} />
              </mesh>
              <mesh position={[0, 0.19, 0]} material={MATERIALS.gold} castShadow>
                <boxGeometry args={[0.5, 0.06, 0.08]} />
              </mesh>
              <mesh position={[-0.25, 0.22, 0]} material={MATERIALS.gold}>
                <sphereGeometry args={[0.04, 6, 5]} />
              </mesh>
              <mesh position={[0.25, 0.22, 0]} material={MATERIALS.gold}>
                <sphereGeometry args={[0.04, 6, 5]} />
              </mesh>
              <mesh position={[0, 0.96, 0]} material={MATERIALS.steel} castShadow>
                <boxGeometry args={[0.12, 1.45, 0.026]} />
              </mesh>
              <mesh position={[0, 0.9, 0.014]} material={MATERIALS.darkSteel}>
                <boxGeometry args={[0.025, 1.25, 0.004]} />
              </mesh>
              <mesh position={[0, 1.76, 0]} rotation-y={Math.PI / 4} material={MATERIALS.steel}>
                <coneGeometry args={[0.085, 0.18, 4]} />
              </mesh>
            </group>
          </group>

          {/* Grand heaume doré couronné. */}
          <mesh position={[0, 1.79, 0]} material={MATERIALS.gold} castShadow>
            <cylinderGeometry args={[0.165, 0.18, 0.32, 14]} />
          </mesh>
          <mesh position={[0, 1.95, 0]} material={MATERIALS.gold}>
            <sphereGeometry args={[0.165, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 1.81, 0.168]} material={MATERIALS.visor}>
            <boxGeometry args={[0.24, 0.03, 0.02]} />
          </mesh>
          <mesh position={[0, 1.72, 0.17]} material={MATERIALS.visor}>
            <boxGeometry args={[0.03, 0.12, 0.02]} />
          </mesh>
          <mesh position={[0, 1.98, 0]} material={MATERIALS.gold}>
            <cylinderGeometry args={[0.19, 0.19, 0.07, 16, 1, true]} />
          </mesh>
          {Array.from({ length: 7 }, (_, i) => {
            const angle = (i / 7) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.sin(angle) * 0.18, 2.06, Math.cos(angle) * 0.18]} material={MATERIALS.gold}>
                <coneGeometry args={[0.035, 0.14, 4]} />
              </mesh>
            );
          })}
          <mesh position={[0, 2.0, 0.19]}>
            <sphereGeometry args={[0.03, 8, 6]} />
            <meshStandardMaterial color="#b3182b" emissive="#5a0812" roughness={0.3} />
          </mesh>

          {/* Cape flottante au blason de la Maison. */}
          <mesh ref={cape} geometry={capeGeometry} position={CAPE_ANCHOR} castShadow>
            <meshStandardMaterial map={getSharedCapeTexture(house)} side={THREE.DoubleSide} roughness={0.85} />
          </mesh>
        </group>

        {/* Volume de clic invisible. */}
        <mesh position={[0, 1.7, 0]}>
          <cylinderGeometry args={[1.1, 1.1, 3.6, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* Aura de moral : +10 % d'attaque aux régiments alliés dans ce cercle. */}
      <mesh ref={aura} geometry={auraGeometry} renderOrder={4}>
        <meshBasicMaterial color={auraColor} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={glow} rotation-x={-Math.PI / 2} position-y={0.12} renderOrder={4}>
        <circleGeometry args={[2.2, 32]} />
        <meshBasicMaterial color={auraColor} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      {selected && !embodiedSelf && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.3} renderOrder={10}>
          <ringGeometry args={[1.7, 2.2, 40]} />
          <meshBasicMaterial color="#ffd166" transparent depthTest={false} toneMapped={false} />
        </mesh>
      )}

      <Billboard position={[0, HERO_HEIGHT + 1.2, 0]} visible={!embodiedSelf}>
        <mesh position={[0, 0.55, 0]} renderOrder={7}>
          <planeGeometry args={[NAME_WIDTH, NAME_WIDTH / nameLabel.aspect]} />
          <meshBasicMaterial map={nameLabel.texture} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={5}>
          <planeGeometry args={[HP_BAR_WIDTH + 0.25, 0.5]} />
          <meshBasicMaterial color="#0b0b0b" transparent opacity={0.75} depthWrite={false} />
        </mesh>
        <mesh ref={hpFill} geometry={hpBarGeometry} position={[-HP_BAR_WIDTH / 2, 0, 0.01]} renderOrder={6}>
          <meshBasicMaterial color={RELATION_COLORS[relation]} transparent toneMapped={false} />
        </mesh>
      </Billboard>
    </group>
  );
}

const NAME_WIDTH = 5.2;
const HP_BAR_WIDTH = 3.4;
const hpBarGeometry = new THREE.PlaneGeometry(HP_BAR_WIDTH, 0.3).translate(HP_BAR_WIDTH / 2, 0, 0);

/** Nom du Seigneur peint sur une texture (pas de DOM superposé au canvas). */
function createNameTexture(name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  ctx.font = '600 54px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = `♛ ${name}`;
  ctx.lineJoin = "round";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(10,8,6,0.9)";
  ctx.strokeText(label, canvas.width / 2, canvas.height / 2, canvas.width - 20);
  ctx.fillStyle = "#f6e3a8";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2, canvas.width - 20);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height };
}

/** Destination du Seigneur sélectionné (marche ordonnée en Vue Stratégique). */
function HeroMoveMarker() {
  const group = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const { snapshot, playerId, heroSelected, cameraMode } = useWorldStore.getState();
    const hero = playerId ? snapshot?.heroes[playerId] : undefined;
    const visible = Boolean(
      heroSelected && cameraMode === "strategic" && hero?.alive && hero.moving && Math.hypot(hero.targetX - hero.x, hero.targetZ - hero.z) > 3,
    );
    g.visible = visible;
    if (!visible || !hero) return;
    g.position.set(hero.targetX, groundAt(hero.targetX, hero.targetZ), hero.targetZ);
    g.scale.setScalar(1 + 0.08 * Math.sin(clock.elapsedTime * 6));
  });

  return (
    <group ref={group} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.4} renderOrder={10}>
        <ringGeometry args={[1.4, 2.0, 5]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.9} depthTest={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
