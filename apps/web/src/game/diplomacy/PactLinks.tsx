"use client";

import { lordAnchor, type WorldSnapshot } from "@realms/shared";
import { QuadraticBezierLine } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { type ComponentRef, useRef } from "react";
import * as THREE from "three";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/stores/worldStore";
import { CASTLE } from "../buildings/castleKit";
import { terrain } from "../world/heightmap";

type Vec3 = [number, number, number];
type LineRef = ComponentRef<typeof QuadraticBezierLine>;

const BETRAYAL_EFFECT_MS = 4_000;

/**
 * Point d'attache des faisceaux d'une Maison : sommet du donjon de son château principal,
 * ou au-dessus de son campement d'exil. Encodé en texte pour rester stable entre deux patchs.
 */
function anchorOf(snapshot: WorldSnapshot | null, lordId: string): string | null {
  const lord = snapshot?.lords[lordId];
  if (!snapshot || !lord) return null;
  const { x, z, castleId } = lordAnchor(snapshot, lord);
  const lift = castleId ? CASTLE.keep.height + 9 : 9;
  return `${x.toFixed(1)},${(terrain.heightAt(x, z) + lift).toFixed(1)},${z.toFixed(1)}`;
}

const toVec3 = (anchor: string) => anchor.split(",").map(Number) as Vec3;

function arcMid(a: Vec3, b: Vec3): Vec3 {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + span * 0.35, (a[2] + b[2]) / 2];
}

/** Liens entre Maisons : clé « ancreA|ancreB|statut ». */
function useTreatyLinks() {
  return useWorldStore(
    useShallow((s) =>
      Object.values(s.snapshot?.treaties ?? {}).flatMap((t) => {
        const a = anchorOf(s.snapshot, t.proposerId);
        const b = anchorOf(s.snapshot, t.targetId);
        return a && b ? [`${a}|${b}|${t.status}`] : [];
      }),
    ),
  );
}

export function PactLinks() {
  const links = useTreatyLinks();
  const oathbreakerAnchors = useWorldStore(
    useShallow((s) =>
      Object.values(s.snapshot?.lords ?? {})
        .filter((l) => l.oathbreakerUntilMs > (s.snapshot?.gameTimeMs ?? 0))
        .flatMap((l) => anchorOf(s.snapshot, l.id) ?? []),
    ),
  );

  return (
    <>
      {links.map((key) => {
        const [a, b, status] = key.split("|");
        return status === "active" ? <BloodPactBeam key={key} a={toVec3(a)} b={toVec3(b)} /> : <PendingLink key={key} a={toVec3(a)} b={toVec3(b)} />;
      })}
      <BetrayalRupture />
      {oathbreakerAnchors.map((anchor) => (
        <OathbreakerMarker key={anchor} anchor={toVec3(anchor)} />
      ))}
    </>
  );
}

/** Pacte de Sang : arc doré animé, doublé d'un halo. */
function BloodPactBeam({ a: start, b: end }: { a: Vec3; b: Vec3 }) {
  const core = useRef<LineRef>(null);
  const halo = useRef<LineRef>(null);
  const mid = arcMid(start, end);

  useFrame(({ clock }, delta) => {
    if (core.current) core.current.material.dashOffset -= delta * 6;
    if (halo.current) halo.current.material.opacity = 0.22 + 0.12 * Math.sin(clock.elapsedTime * 2.5);
  });

  return (
    <group>
      <QuadraticBezierLine ref={halo} start={start} end={end} mid={mid} color="#ffcf5a" lineWidth={9} transparent opacity={0.25} depthWrite={false} toneMapped={false} />
      <QuadraticBezierLine
        ref={core}
        start={start}
        end={end}
        mid={mid}
        color="#ffe08a"
        lineWidth={2.5}
        dashed
        dashSize={6}
        gapSize={2}
        toneMapped={false}
      />
    </group>
  );
}

/** Proposition en attente : fil pâle en pointillés. */
function PendingLink({ a: start, b: end }: { a: Vec3; b: Vec3 }) {
  return (
    <QuadraticBezierLine
      start={start}
      end={end}
      mid={arcMid(start, end)}
      color="#d9d4c5"
      lineWidth={1.2}
      dashed
      dashSize={2}
      gapSize={3}
      transparent
      opacity={0.55}
    />
  );
}

/** Trahison : l'arc vire au rouge, se brise en son milieu et s'efface. */
function BetrayalRupture() {
  const betrayal = useWorldStore((s) => s.betrayal);
  const anchors = useWorldStore(
    useShallow((s) => {
      if (!s.betrayal) return null;
      const a = anchorOf(s.snapshot, s.betrayal.betrayerId);
      const b = anchorOf(s.snapshot, s.betrayal.victimId);
      return a && b ? [a, b] : null;
    }),
  );
  const left = useRef<LineRef>(null);
  const right = useRef<LineRef>(null);
  const flash = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (!betrayal) return;
    const progress = Math.min(1, (performance.now() - betrayal.at) / BETRAYAL_EFFECT_MS);
    const flicker = progress < 0.3 ? (Math.sin(performance.now() / 30) > 0 ? 1 : 0.35) : 1;
    const opacity = (1 - progress) * flicker;
    for (const line of [left.current, right.current]) {
      if (line) line.material.opacity = opacity;
    }
    if (flash.current) {
      flash.current.scale.setScalar(2 + progress * 18);
      (flash.current.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.6;
    }
  });

  if (!betrayal || !anchors) return null;
  const start = toVec3(anchors[0]);
  const end = toVec3(anchors[1]);
  const mid = arcMid(start, end);
  // Les deux moitiés s'écartent du point de rupture.
  const gapLeft: Vec3 = [lerp(start[0], mid[0], 0.85), mid[1] - 6, lerp(start[2], mid[2], 0.85)];
  const gapRight: Vec3 = [lerp(end[0], mid[0], 0.85), mid[1] - 10, lerp(end[2], mid[2], 0.85)];

  return (
    <group key={betrayal.id}>
      <QuadraticBezierLine ref={left} start={start} end={gapLeft} mid={arcMid(start, gapLeft)} color="#ff2a2a" lineWidth={4} transparent toneMapped={false} />
      <QuadraticBezierLine ref={right} start={end} end={gapRight} mid={arcMid(end, gapRight)} color="#ff2a2a" lineWidth={4} transparent toneMapped={false} />
      <mesh ref={flash} position={start}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial color="#ff3b2f" transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Parjure : couronne d'épines rouge qui tourne au-dessus du château. */
function OathbreakerMarker({ anchor }: { anchor: Vec3 }) {
  const group = useRef<THREE.Group>(null);
  const [x, y, z] = anchor;

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    g.rotation.y = clock.elapsedTime * 1.2;
    g.position.y = y + 4 + Math.sin(clock.elapsedTime * 2) * 0.8;
  });

  return (
    <group ref={group} position={[x, y + 4, z]}>
      <mesh rotation-x={Math.PI / 2}>
        <torusGeometry args={[3, 0.35, 8, 32]} />
        <meshBasicMaterial color="#ff2a2a" toneMapped={false} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(angle) * 3, 0.9, Math.sin(angle) * 3]}>
            <coneGeometry args={[0.35, 1.6, 4]} />
            <meshBasicMaterial color="#ff5a3a" toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
}
