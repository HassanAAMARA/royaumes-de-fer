"use client";

import {
  GUARD_SPEED_FACTOR,
  HERO_SPEED,
  HERO_STEER_TIMEOUT_MS,
  insideCastleWalls,
  riversFrozen,
  soldierDiscs,
  steerHero,
  STRIKE_SPEED_FACTOR,
} from "@realms/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { cameraShakeOffset } from "../lord/combatFeel";
import { BACK_KEYS, FORWARD_KEYS, heroControl, LEFT_KEYS, MOVEMENT_KEYS, RIGHT_KEYS } from "../lord/heroControl";
import { HERO_HEIGHT } from "../units/LordAvatar";
import { terrain } from "../world/heightmap";

const FOV = 55;
const STRATEGIC_FOV = 45;
/** Décalage latéral de la caméra : le Seigneur se tient à gauche du cadre, l'horizon reste dégagé. */
const SHOULDER = 1.5;
const LOOK_AHEAD = 7;
const MIN_PITCH = 0.04;
const MAX_PITCH = 1.05;
const MIN_DISTANCE = 4;
const MAX_DISTANCE = 18;
const MIN_CLEARANCE = 1.2;
const WALL_CAMERA_MARGIN = 0.8;
/** Consigne renvoyée régulièrement pendant la marche (le serveur arrête le Seigneur sans nouvelle). */
const STEER_RESEND_MS = HERO_STEER_TIMEOUT_MS / 4;
const STEER_MIN_INTERVAL_MS = 90;
/** Au-delà de cet écart avec le serveur, la prédiction est franchement corrigée. */
const HARD_CORRECTION = 4;

const goal = new THREE.Vector3();
const shakeOffset = new THREE.Vector3();

const isTyping = (target: EventTarget | null) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
const pressed = (codes: string[]) => codes.some((code) => heroControl.keys.has(code));

/**
 * Vue Incarnée : caméra derrière l'épaule du Seigneur, déplacement direct au clavier.
 * La position est prédite localement (mêmes règles que le serveur : relief, eau, rivières gelées)
 * puis recalée en douceur sur la position autoritaire.
 */
export function ThirdPersonCamera() {
  const get = useThree((s) => s.get);
  const sent = useRef({ dx: 0, dz: 0, at: 0 });
  const smoothed = useRef({ ready: false, position: new THREE.Vector3(), look: new THREE.Vector3() });

  useEffect(() => {
    const { camera, gl } = get();
    const lens = camera as THREE.PerspectiveCamera;
    const { snapshot, playerId } = useWorldStore.getState();
    const hero = playerId ? snapshot?.heroes[playerId] : undefined;
    if (hero) {
      Object.assign(heroControl, { x: hero.x, z: hero.z, heading: hero.heading, yaw: hero.heading, ready: true });
    }
    heroControl.keys.clear();
    lens.fov = FOV;
    lens.updateProjectionMatrix();

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || !MOVEMENT_KEYS.has(event.code)) return;
      event.preventDefault();
      heroControl.keys.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent) => heroControl.keys.delete(event.code);
    const onBlur = () => heroControl.keys.clear();

    const element = gl.domElement;
    let drag: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      drag = { x: event.clientX, y: event.clientY };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) return;
      heroControl.yaw -= (event.clientX - drag.x) * 0.006;
      heroControl.pitch = THREE.MathUtils.clamp(heroControl.pitch + (event.clientY - drag.y) * 0.004, MIN_PITCH, MAX_PITCH);
      drag = { x: event.clientX, y: event.clientY };
    };
    const onPointerUp = () => {
      drag = null;
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      heroControl.distance = THREE.MathUtils.clamp(heroControl.distance * (1 + event.deltaY * 0.001), MIN_DISTANCE, MAX_DISTANCE);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    element.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    element.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      element.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("wheel", onWheel);
      heroControl.keys.clear();
      if (heroControl.steering) useWorldStore.getState().send({ type: "heroSteer", dx: 0, dz: 0 });
      heroControl.steering = false;
      heroControl.returnTo = { x: heroControl.x, z: heroControl.z, yaw: heroControl.yaw };
      heroControl.ready = false;
      lens.fov = STRATEGIC_FOV;
      lens.updateProjectionMatrix();
    };
  }, [get]);

  useFrame(({ camera }, delta) => {
    const store = useWorldStore.getState();
    const { snapshot, playerId } = store;
    const hero = playerId ? snapshot?.heroes[playerId] : undefined;
    if (!snapshot || !hero?.alive || !heroControl.ready) return;

    // 1. Intention du joueur, relative à l'orientation de la caméra.
    const now = performance.now();
    const yaw = heroControl.yaw;
    const forward = (pressed(FORWARD_KEYS) ? 1 : 0) - (pressed(BACK_KEYS) ? 1 : 0);
    const strafe = (pressed(RIGHT_KEYS) ? 1 : 0) - (pressed(LEFT_KEYS) ? 1 : 0);
    let dx = Math.sin(yaw) * forward - Math.cos(yaw) * strafe;
    let dz = Math.cos(yaw) * forward + Math.sin(yaw) * strafe;
    const length = Math.hypot(dx, dz);
    if (length > 0) {
      dx /= length;
      dz /= length;
    }

    // 2. Consigne au serveur : à chaque changement de cap, et régulièrement pendant la marche.
    const last = sent.current;
    const changed = Math.hypot(dx - last.dx, dz - last.dz) > 0.02;
    if ((changed && now - last.at > STEER_MIN_INTERVAL_MS) || (length > 0 && now - last.at > STEER_RESEND_MS) || (changed && length === 0)) {
      store.send({ type: "heroSteer", dx, dz });
      Object.assign(last, { dx, dz, at: now });
    }
    heroControl.steering = length > 0;

    // 3. Prédiction locale, mêmes règles que la simulation (ruées, garde et frappes comprises).
    const frozen = riversFrozen(snapshot.gameTimeMs);
    const discs = soldierDiscs(Object.values(snapshot.armies), store.playerId ?? undefined);
    const dash = heroControl.dash;
    const dashing = !!dash && now < dash.until;
    if (dash && dashing) {
      const result = steerHero(heroControl.x, heroControl.z, dash.dx, dash.dz, dash.speed * snapshot.timeScale * delta, frozen, discs);
      heroControl.x = result.x;
      heroControl.z = result.z;
      if (dash.face) heroControl.heading = Math.atan2(dash.dx, dash.dz);
    } else {
      heroControl.dash = null;
      const striking = now < heroControl.strikeUntil;
      const factor = heroControl.guarding ? GUARD_SPEED_FACTOR : striking ? STRIKE_SPEED_FACTOR : 1;
      if (length > 0) {
        const result = steerHero(heroControl.x, heroControl.z, dx, dz, HERO_SPEED * factor * snapshot.timeScale * delta, frozen, discs);
        heroControl.x = result.x;
        heroControl.z = result.z;
        if (!striking) heroControl.heading = Math.atan2(dx, dz);
      } else if (hero.moving && !striking) {
        // Marche ordonnée (clic droit) : on suit la simulation.
        heroControl.heading = hero.heading;
      }
    }

    // 4. Recalage sur la position autoritaire : doux à l'arrêt, franc en cas de gros écart (jamais en pleine ruée).
    const errorX = hero.x - heroControl.x;
    const errorZ = hero.z - heroControl.z;
    const error = Math.hypot(errorX, errorZ);
    const rate = dashing ? 0 : error > HARD_CORRECTION ? 6 : length > 0 ? 0 : hero.moving ? 10 : 3;
    if (rate > 0 && error > 0.01) {
      const k = Math.min(1, delta * rate);
      heroControl.x += errorX * k;
      heroControl.z += errorZ * k;
    }

    // 5. Caméra d'épaule.
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const rightX = -cosYaw;
    const rightZ = sinYaw;
    const headY = terrain.heightAt(heroControl.x, heroControl.z) + HERO_HEIGHT * 0.92;
    const { pitch } = heroControl;
    // Dos aux remparts : la caméra se rapproche au lieu de traverser les murailles.
    let distance = heroControl.distance;
    let shoulder = SHOULDER;
    const cameraX = () => heroControl.x - sinYaw * Math.cos(pitch) * distance + rightX * shoulder;
    const cameraZ = () => heroControl.z - cosYaw * Math.cos(pitch) * distance + rightZ * shoulder;
    for (let i = 0; i < 14 && insideCastleWalls(cameraX(), cameraZ(), WALL_CAMERA_MARGIN); i++) {
      distance *= 0.82;
      shoulder *= 0.82;
    }
    const cx = cameraX();
    const cz = cameraZ();
    const cy = Math.max(headY + Math.sin(pitch) * distance, terrain.heightAt(cx, cz) + MIN_CLEARANCE);
    const lookX = heroControl.x + sinYaw * LOOK_AHEAD + rightX * SHOULDER;
    const lookZ = heroControl.z + cosYaw * LOOK_AHEAD + rightZ * SHOULDER;
    const lookY = headY - 0.4 - Math.sin(pitch) * 2.5;

    const view = smoothed.current;
    if (!view.ready) {
      view.position.copy(camera.position);
      view.look.set(lookX, lookY, lookZ);
      view.ready = true;
    }
    const k = 1 - Math.exp(-delta * 9);
    view.position.lerp(goal.set(cx, cy, cz), k);
    view.look.lerp(goal.set(lookX, lookY, lookZ), Math.min(1, k * 1.6));
    cameraShakeOffset(shakeOffset, now);
    camera.position.copy(view.position).add(shakeOffset);
    camera.lookAt(goal.copy(view.look).addScaledVector(shakeOffset, 0.5));
  }, -1);

  return null;
}
