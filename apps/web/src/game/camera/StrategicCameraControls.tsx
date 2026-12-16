"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useWorldStore } from "@/stores/worldStore";
import { WORLD_SIZE } from "../config/world";
import { heroControl } from "../lord/heroControl";
import { terrain } from "../world/heightmap";

const PAN_LIMIT = WORLD_SIZE / 2 - 20;
const MIN_CAMERA_CLEARANCE = 3;
/** Vitesse du vol de caméra vers un point demandé (campement, château…). */
const FOCUS_SPEED = 3;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** En revenant de la Vue Incarnée, la caméra prend du recul derrière le Seigneur. */
const RETURN_BACK = 70;
const RETURN_HEIGHT = 55;

/**
 * Vue stratégique : orbite autour d'un point au sol, pan parallèle au terrain.
 * Remontée à chaque retour de la Vue Incarnée, elle se recentre alors sur le Seigneur.
 */
export function StrategicCameraControls({ target }: { target: [number, number, number] }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const handledFocus = useRef<number | null>(null);
  const flight = useRef<{ x: number; z: number } | null>(null);
  const get = useThree((s) => s.get);
  const [initialTarget] = useState<[number, number, number]>(() => {
    const back = heroControl.returnTo;
    return back ? [back.x, terrain.heightAt(back.x, back.z), back.z] : target;
  });

  useEffect(() => {
    const back = heroControl.returnTo;
    if (!back) return;
    heroControl.returnTo = null;
    const ground = terrain.heightAt(back.x, back.z);
    get().camera.position.set(back.x - Math.sin(back.yaw) * RETURN_BACK, ground + RETURN_HEIGHT, back.z - Math.cos(back.yaw) * RETURN_BACK);
    controls.current?.update();
  }, [get]);

  useFrame(({ camera }, delta) => {
    const c = controls.current;
    if (!c) return;

    const focus = useWorldStore.getState().cameraFocus;
    if (focus && focus.id !== handledFocus.current) {
      handledFocus.current = focus.id;
      flight.current = { x: focus.x, z: focus.z };
    }

    // On décale caméra et cible ensemble pour ne pas déformer l'orbite.
    let dx = clamp(c.target.x, -PAN_LIMIT, PAN_LIMIT) - c.target.x;
    let dz = clamp(c.target.z, -PAN_LIMIT, PAN_LIMIT) - c.target.z;
    const goal = flight.current;
    if (goal) {
      const k = Math.min(1, delta * FOCUS_SPEED);
      dx += (goal.x - c.target.x) * k;
      dz += (goal.z - c.target.z) * k;
      if (Math.hypot(goal.x - c.target.x, goal.z - c.target.z) < 0.5) flight.current = null;
    }
    if (dx !== 0 || dz !== 0) {
      c.target.x += dx;
      c.target.z += dz;
      camera.position.x += dx;
      camera.position.z += dz;
    }

    const ground = terrain.heightAt(camera.position.x, camera.position.z) + MIN_CAMERA_CLEARANCE;
    if (camera.position.y < ground) camera.position.y = ground;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={initialTarget}
      enableDamping
      dampingFactor={0.08}
      minDistance={12}
      maxDistance={420}
      maxPolarAngle={Math.PI / 2.2}
      screenSpacePanning={false}
      zoomSpeed={1.2}
      onStart={() => {
        flight.current = null;
      }}
    />
  );
}
