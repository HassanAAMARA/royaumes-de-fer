"use client";

import { HERO_RESPAWN_MS, heroDisplayName, heroTargetId, LORD_AURA_RADIUS, type House } from "@realms/shared";
import { Billboard } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type RefObject, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/stores/worldStore";
import { SEA_LEVEL } from "../config/world";
import { heroControl } from "../lord/heroControl";
import { getRadialGlowTexture } from "../textures/procedural";
import { terrain } from "../world/heightmap";
import { createClickGesture, LEFT_BUTTON, RIGHT_BUTTON } from "./clickGesture";
import { type LordMotion, LordModel, preloadLordModel } from "./LordModel";
import { preloadWarrokModel, WarrokModel } from "./WarrokModel";
import { orderSelectedArmyTo } from "./orders";
import { RELATION_COLORS, relationTo } from "./relations";

/** Le Seigneur domine ses hommes d'armes (figurines à 1,15). */
export const HERO_SCALE = 1.6;
/** Hauteur du sommet de la couronne, en mètres monde. */
export const HERO_HEIGHT = 2.12 * HERO_SCALE;

const POSITION_SMOOTHING = 10;
/** Durée (temps de jeu) pendant laquelle le corps du Seigneur reste visible. */
const CORPSE_LINGER_MS = 8000;
/** Distance parcourue avant de recaler l'anneau d'aura sur le relief. */
const AURA_REFIT_DISTANCE = 0.5;

const groundAt = (x: number, z: number) => Math.max(terrain.heightAt(x, z), SEA_LEVEL - 0.4);
const shortestAngle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

preloadLordModel();
preloadWarrokModel();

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
  const kind = useWorldStore((s) => (ownerId ? s.snapshot?.lords[ownerId]?.kind : undefined));
  // Le Seigneur tombé reste quelques secondes étendu sur le champ de bataille.
  const lying = useWorldStore((s) => {
    const hero = s.snapshot?.heroes[heroId];
    return !!hero && !hero.alive && s.snapshot !== null && s.snapshot.gameTimeMs < hero.respawnAtMs - HERO_RESPAWN_MS + CORPSE_LINGER_MS;
  });
  if (!ownerId || !house) return null;
  if (!alive) return lying ? <FallenLord heroId={heroId} house={house} kind={kind} /> : null;
  // Un héritier est un nouveau personnage : on repart d'une animation neuve.
  return <LordFigure key={generation} heroId={heroId} ownerId={ownerId} house={house} generation={generation} kind={kind} />;
}

/** Le corps du Seigneur tombé : sa mort se joue une fois, sur place. */
function FallenLord({ heroId, house, kind }: { heroId: string; house: House; kind: "player" | "ai" | undefined }) {
  const x = useWorldStore((s) => s.snapshot?.heroes[heroId]?.x ?? 0);
  const z = useWorldStore((s) => s.snapshot?.heroes[heroId]?.z ?? 0);
  const heading = useWorldStore((s) => s.snapshot?.heroes[heroId]?.heading ?? 0);
  const motion = useRef({ speed: 0 });
  return (
    <group position={[x, groundAt(x, z), z]}>
      <group rotation-y={heading}>
        <Suspense fallback={null}>
          <HeroBody heroId={heroId} house={house} motion={motion} kind={kind} dying />
        </Suspense>
      </group>
    </group>
  );
}

function HeroBody({ heroId, house, motion, kind, dying = false }: { heroId: string; house: House; motion: RefObject<LordMotion>; kind: "player" | "ai" | undefined; dying?: boolean }) {
  if (kind === "ai") return <WarrokModel heroId={heroId} motion={motion} dying={dying} />;
  return <LordModel heroId={heroId} house={house} motion={motion} dying={dying} />;
}

interface LordFigureProps {
  heroId: string;
  ownerId: string;
  house: House;
  generation: number;
  kind: "player" | "ai" | undefined;
}

function createAuraGeometry() {
  const geometry = new THREE.RingGeometry(LORD_AURA_RADIUS - 0.6, LORD_AURA_RADIUS, 120, 1).rotateX(-Math.PI / 2);
  geometry.userData.base = Float32Array.from(geometry.attributes.position.array);
  return geometry;
}

function LordFigure({ heroId, ownerId, house, generation, kind }: LordFigureProps) {
  const relation = useWorldStore((s) => relationTo(s, ownerId));
  const selected = useWorldStore((s) => s.heroSelected && s.playerId === ownerId);
  const embodiedSelf = useWorldStore((s) => s.cameraMode === "embodied" && s.playerId === ownerId);
  const name = heroDisplayName(house.lord.name, generation);

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const glow = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const hpFill = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const motion = useRef({ ready: false, x: 0, z: 0, heading: 0, speed: 0, auraX: Infinity, auraZ: Infinity });

  const auraGeometry = useMemo(() => createAuraGeometry(), []);
  const nameLabel = useMemo(() => createNameTexture(name), [name]);
  useEffect(() => () => auraGeometry.dispose(), [auraGeometry]);
  useEffect(() => () => nameLabel.texture.dispose(), [nameLabel]);

  const auraColor = relation === "enemy" ? "#e2533d" : "#ffd27a";

  const gesture = useMemo(
    () =>
      createClickGesture((_, button) => {
        const store = useWorldStore.getState();
        const hero = store.snapshot?.heroes[heroId];
        if (button === LEFT_BUTTON && relation === "own") store.selectHero(true);
        if (store.cameraMode === "embodied") return;
        if (button === RIGHT_BUTTON && hero && relation === "enemy" && store.heroSelected) {
          store.send({ type: "heroCharge", targetId: heroTargetId(hero.id) });
        } else if (button === RIGHT_BUTTON && hero && store.selectedArmyId) orderSelectedArmyTo(hero.x, hero.z);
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

    const t = clock.elapsedTime;
    const groundY = groundAt(m.x, m.z);
    g.position.set(m.x, groundY, m.z);
    b.rotation.y = m.heading;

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
    if (glow.current) glow.current.material.opacity = 0.3 + 0.1 * Math.sin(t * 3);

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
        <Suspense fallback={null}>
          <HeroBody heroId={heroId} house={house} motion={motion} kind={kind} />
        </Suspense>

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
        <circleGeometry args={[2.8, 32]} />
        <meshBasicMaterial map={getRadialGlowTexture()} color={auraColor} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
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
