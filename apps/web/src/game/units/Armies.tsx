"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/stores/worldStore";
import { terrain } from "../world/heightmap";
import { Regiment } from "./Regiment";
import { gaitClock } from "./unitKit";

export function Armies() {
  const ids = useWorldStore(useShallow((s) => (s.snapshot ? Object.keys(s.snapshot.armies) : [])));

  useFrame(({ clock }) => {
    gaitClock.value = clock.elapsedTime;
  });

  return (
    <>
      {ids.map((id) => (
        <Regiment key={id} armyId={id} />
      ))}
      <MoveTargetMarker />
    </>
  );
}

/** Destination du régiment sélectionné : anneau au sol et flèche qui rebondit. */
function MoveTargetMarker() {
  const group = useRef<THREE.Group>(null);
  const arrow = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const { snapshot, selectedArmyId } = useWorldStore.getState();
    const army = selectedArmyId ? snapshot?.armies[selectedArmyId] : undefined;
    g.visible = Boolean(army?.moving);
    if (!army?.moving) return;

    g.position.set(army.targetX, terrain.heightAt(army.targetX, army.targetZ), army.targetZ);
    const t = clock.elapsedTime;
    g.scale.setScalar(1 + 0.08 * Math.sin(t * 6));
    if (arrow.current) arrow.current.position.y = 3 + Math.abs(Math.sin(t * 4)) * 1.2;
  });

  return (
    <group ref={group} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.4} renderOrder={10}>
        <ringGeometry args={[1.8, 2.4, 40]} />
        <meshBasicMaterial color="#ffd166" transparent opacity={0.9} depthTest={false} toneMapped={false} />
      </mesh>
      <mesh ref={arrow} rotation-x={Math.PI}>
        <coneGeometry args={[0.7, 1.6, 4]} />
        <meshBasicMaterial color="#ffd166" toneMapped={false} />
      </mesh>
    </group>
  );
}
