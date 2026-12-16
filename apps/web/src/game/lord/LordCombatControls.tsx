"use client";

import {
  ARMY_STRIKE_RADIUS,
  COMBO_CANCEL_RATIO,
  COMBO_WINDOW_MS,
  DASH_COOLDOWN_MS,
  DASH_MAX_DISTANCE,
  DASH_SPEED,
  DASH_STOP_SHORT,
  DODGE_COOLDOWN_MS,
  DODGE_COST,
  DODGE_DISTANCE,
  DODGE_DURATION_MS,
  EXECUTE_COOLDOWN_MS,
  EXECUTE_RANGE,
  EXECUTE_THRESHOLD,
  HERO_STRIKE_RADIUS,
  type HeroActionId,
  nextComboStep,
  planDash,
  STRIKES,
  type StrikeKind,
  UNITS,
} from "@realms/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useWorldStore } from "@/stores/worldStore";
import { combatUi, onCombatEvent, playLocalPose } from "./combatFeel";
import { playSwoosh } from "./combatSound";
import { BACK_KEYS, FORWARD_KEYS, heroControl, LEFT_KEYS, MOVEMENT_KEYS, RIGHT_KEYS } from "./heroControl";
import { lockOn } from "./lockOn";

/** Clic gauche maintenu au-delà : frappe lourde. */
const HOLD_HEAVY_MS = 400;
const CLICK_TOLERANCE_PX = 8;
/** Une frappe demandée un peu tôt est gardée en réserve et part dès que le coup précédent le permet. */
const BUFFER_MS = 350;

const combo = { step: 0, landed: false, until: 0 };
const timing = { readyAt: 0, lightCancelAt: 0 };
let buffered: { kind: "light" | "heavy"; at: number } | null = null;
/** Sources de garde actives : clic droit maintenu, touche C. */
const guardSources = new Set<"mouse" | "key">();
let guardRaisedAt = 0;
/** Délai laissé au serveur pour confirmer la garde avant de la croire rompue. */
const GUARD_SYNC_MS = 600;

interface CombatTarget {
  id: string;
  kind: "army" | "hero";
  x: number;
  z: number;
  radius: number;
  vitality: number;
}

function send(action: HeroActionId, extra: { targetId?: string; dx?: number; dz?: number } = {}) {
  useWorldStore.getState().send({ type: "heroAction", action, targetId: extra.targetId ?? "", dx: extra.dx ?? 0, dz: extra.dz ?? 0 });
}

function myHero() {
  const { snapshot, playerId } = useWorldStore.getState();
  return playerId ? snapshot?.heroes[playerId] : undefined;
}

/** Le Seigneur peut-il agir (vivant, ni étourdi ni déséquilibré) ? */
function canAct() {
  const hero = myHero();
  return !!hero?.alive && heroControl.ready && hero.pose !== "stun" && hero.pose !== "stagger";
}

/** Cible verrouillée (Tab), si c'est un régiment ou un Seigneur ennemi encore debout. */
function lockedTarget(): CombatTarget | null {
  const id = lockOn.targetId;
  const snapshot = useWorldStore.getState().snapshot;
  if (!id || !snapshot) return null;
  if (id.startsWith("hero:")) {
    const hero = snapshot.heroes[id.slice("hero:".length)];
    return hero?.alive ? { id, kind: "hero", x: hero.x, z: hero.z, radius: HERO_STRIKE_RADIUS, vitality: hero.hp / hero.maxHp } : null;
  }
  const army = snapshot.armies[id];
  return army ? { id, kind: "army", x: army.x, z: army.z, radius: ARMY_STRIKE_RADIUS, vitality: army.count / UNITS[army.unit].size } : null;
}

/** Direction du coup : la cible verrouillée si elle est à portée de lame, sinon droit devant la caméra. */
function aim(reach: number) {
  const target = lockedTarget();
  if (target && Math.hypot(target.x - heroControl.x, target.z - heroControl.z) - target.radius <= reach) {
    const dx = target.x - heroControl.x;
    const dz = target.z - heroControl.z;
    const length = Math.hypot(dx, dz) || 1;
    return { targetId: target.id, dx: dx / length, dz: dz / length };
  }
  return { targetId: target?.id ?? "", dx: Math.sin(heroControl.yaw), dz: Math.cos(heroControl.yaw) };
}

/** Direction des touches de marche, relative à la caméra (0, 0 si aucune). */
function movementDirection() {
  const pressed = (codes: string[]) => codes.some((code) => heroControl.keys.has(code));
  const forward = (pressed(FORWARD_KEYS) ? 1 : 0) - (pressed(BACK_KEYS) ? 1 : 0);
  const strafe = (pressed(RIGHT_KEYS) ? 1 : 0) - (pressed(LEFT_KEYS) ? 1 : 0);
  const yaw = heroControl.yaw;
  const dx = Math.sin(yaw) * forward - Math.cos(yaw) * strafe;
  const dz = Math.cos(yaw) * forward + Math.sin(yaw) * strafe;
  const length = Math.hypot(dx, dz);
  return length > 0 ? { dx: dx / length, dz: dz / length } : { dx: 0, dz: 0 };
}

function warnStamina() {
  combatUi.staminaWarnAt = performance.now();
}

/** Frappe légère (combo) ou lourde ; faux si le coup précédent n'est pas encore fini. */
function strike(kind: "light" | "heavy") {
  if (!canAct()) return true;
  const now = performance.now();
  if (now < (kind === "light" ? timing.lightCancelAt : timing.readyAt)) return false;
  const hero = myHero();
  if (kind === "heavy" && (hero?.stamina ?? 0) < STRIKES.heavy.staminaCost) {
    warnStamina();
    return true;
  }
  const step = nextComboStep(combo.step, combo.landed, now <= combo.until);
  const strikeKind: StrikeKind = kind === "light" ? `light${step}` : "heavy";
  const spec = STRIKES[strikeKind];
  const direction = aim(spec.range + 4);
  send(kind, direction);
  if (kind === "heavy") window.setTimeout(() => playSwoosh(true), Math.max(0, spec.windupMs - 140));
  else playSwoosh();
  releaseGuard();
  heroControl.heading = Math.atan2(direction.dx, direction.dz);
  heroControl.strikeUntil = now + spec.durationMs;
  playLocalPose(strikeKind, spec.durationMs);
  timing.readyAt = now + spec.durationMs;
  timing.lightCancelAt = kind === "light" ? now + spec.durationMs * COMBO_CANCEL_RATIO : now + spec.durationMs;
  if (kind === "light") Object.assign(combo, { step, landed: false, until: now + spec.durationMs + COMBO_WINDOW_MS });
  return true;
}

function requestStrike(kind: "light" | "heavy") {
  if (!strike(kind)) buffered = { kind, at: performance.now() };
}

/** Esquive dans la direction de marche (en arrière à l'arrêt). */
function dodge() {
  if (!canAct()) return;
  const now = performance.now();
  const hero = myHero();
  if (now < combatUi.dodgeReadyAt || (heroControl.dash && now < heroControl.dash.until)) return;
  if ((hero?.stamina ?? 0) < DODGE_COST) return warnStamina();
  let { dx, dz } = movementDirection();
  if (dx === 0 && dz === 0) {
    dx = -Math.sin(heroControl.heading);
    dz = -Math.cos(heroControl.heading);
  }
  send("dodge", { dx, dz });
  releaseGuard(false);
  buffered = null;
  heroControl.strikeUntil = 0;
  heroControl.dash = { dx, dz, speed: DODGE_DISTANCE / (DODGE_DURATION_MS / 1000), until: now + DODGE_DURATION_MS, face: false };
  playLocalPose("dodge", DODGE_DURATION_MS + 120);
  combatUi.dodgeReadyAt = now + DODGE_COOLDOWN_MS;
  timing.readyAt = timing.lightCancelAt = now + DODGE_DURATION_MS;
}

function raiseGuard(source: "mouse" | "key") {
  guardSources.add(source);
  if (heroControl.guarding || !canAct()) return;
  heroControl.guarding = true;
  guardRaisedAt = performance.now();
  buffered = null;
  send("guard");
  playLocalPose("guard", 0);
}

function lowerGuard(source: "mouse" | "key") {
  guardSources.delete(source);
  if (guardSources.size === 0) releaseGuard();
}

/** Baisse la garde (une frappe ou une esquive la rompt d'elle-même côté serveur). */
function releaseGuard(notify = true) {
  if (!heroControl.guarding) return;
  heroControl.guarding = false;
  guardSources.clear();
  if (notify) send("guardEnd");
}

/** Charge éclair sur la cible verrouillée ; un château (ou la recharge) donne une charge au pas de course. */
function flashCharge() {
  const targetId = lockOn.targetId;
  if (!targetId || !canAct()) return;
  Object.assign(lockOn, { charging: true, manual: true });
  const target = lockedTarget();
  const now = performance.now();
  if (!target) {
    useWorldStore.getState().send({ type: "heroCharge", targetId });
    return;
  }
  send("dash", { targetId });
  const stamina = myHero()?.stamina ?? 0;
  if (now < combatUi.dashReadyAt || stamina < STRIKES.dash.staminaCost || now < timing.readyAt) return;
  const plan = planDash(heroControl.x, heroControl.z, target.x, target.z, target.kind === "army" ? DASH_STOP_SHORT : 1.6, DASH_MAX_DISTANCE, DASH_SPEED);
  if (!plan || plan.distance < 1.5) return;
  releaseGuard(false);
  heroControl.dash = { dx: plan.dx, dz: plan.dz, speed: DASH_SPEED, until: now + plan.durationMs, face: true };
  playLocalPose("dash", plan.durationMs + STRIKES.dash.durationMs);
  combatUi.dashReadyAt = now + DASH_COOLDOWN_MS;
  timing.readyAt = timing.lightCancelAt = now + plan.durationMs;
}

/** Coup de grâce : bond sur une cible verrouillée à moins de 25 %. */
function execute() {
  if (!canAct()) return;
  const store = useWorldStore.getState();
  const now = performance.now();
  const target = lockedTarget();
  if (!target) return store.pushToast("error", "Coup de grâce : verrouillez d'abord un ennemi (Tab).");
  if (target.vitality > EXECUTE_THRESHOLD) return store.pushToast("error", "La cible n'est pas assez affaiblie : moins de 25 % de ses forces.");
  const distance = Math.hypot(target.x - heroControl.x, target.z - heroControl.z);
  if (distance > EXECUTE_RANGE + target.radius) return store.pushToast("error", "Trop loin pour le coup de grâce : approchez-vous.");
  if (now < combatUi.executeReadyAt || now < timing.lightCancelAt) return;
  send("execute", { targetId: target.id });
  releaseGuard(false);
  const spec = STRIKES.execute;
  const leapMs = spec.windupMs - 60;
  const plan = planDash(heroControl.x, heroControl.z, target.x, target.z, target.kind === "army" ? 2.2 : 1.4, EXECUTE_RANGE + target.radius, 1);
  if (plan && plan.distance > 0.2) heroControl.dash = { dx: plan.dx, dz: plan.dz, speed: plan.distance / (leapMs / 1000), until: now + leapMs, face: true };
  heroControl.heading = Math.atan2(target.x - heroControl.x, target.z - heroControl.z);
  heroControl.strikeUntil = now + spec.durationMs;
  playLocalPose("execute", spec.durationMs);
  combatUi.executeReadyAt = now + EXECUTE_COOLDOWN_MS;
  timing.readyAt = timing.lightCancelAt = now + spec.durationMs;
}

const isTyping = (target: EventTarget | null) => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/**
 * Vue Incarnée : combat d'action du Seigneur.
 * Clic gauche : combo léger (maintenu 0,4 s ou A : frappe lourde). R : coup de grâce. Espace : esquive.
 * Clic droit maintenu ou C : garde (parade parfaite dans les 0,4 premières secondes). F : charge éclair.
 */
export function LordCombatControls() {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const element = get().gl.domElement;
    let press: { x: number; y: number; at: number; heavy: boolean; timer: number } | null = null;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 2) return raiseGuard("mouse");
      if (event.button !== 0) return;
      const timer = window.setTimeout(() => {
        if (!press || press.heavy) return;
        press.heavy = true;
        requestStrike("heavy");
      }, HOLD_HEAVY_MS);
      press = { x: event.clientX, y: event.clientY, at: performance.now(), heavy: false, timer };
    };
    const onPointerMove = (event: PointerEvent) => {
      // Un glisser oriente la caméra : ce n'est plus une frappe.
      if (press && !press.heavy && Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_TOLERANCE_PX) {
        window.clearTimeout(press.timer);
        press = null;
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.button === 2) return lowerGuard("mouse");
      if (event.button !== 0 || !press) return;
      window.clearTimeout(press.timer);
      if (!press.heavy) requestStrike("light");
      press = null;
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) dodge();
      } else if (event.repeat) {
        return;
      } else if (event.code === "KeyC") {
        raiseGuard("key");
      } else if (event.code === "KeyF") {
        flashCharge();
      } else if (event.code === "KeyR") {
        execute();
      } else if (event.key.toLowerCase() === "a" && !MOVEMENT_KEYS.has(event.code)) {
        // A sur AZERTY (Q physique) ; sur QWERTY, A sert à marcher : le clic maintenu reste disponible.
        requestStrike("heavy");
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "KeyC") lowerGuard("key");
    };
    const onBlur = () => {
      guardSources.clear();
      releaseGuard();
    };

    const offCombat = onCombatEvent((event) => {
      const playerId = useWorldStore.getState().playerId;
      if (event.type !== "heroStrike" || event.heroId !== playerId) return;
      if (event.strike === `light${combo.step}`) combo.landed = event.hits.length > 0;
    });

    element.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    element.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      offCombat();
      if (press) window.clearTimeout(press.timer);
      onBlur();
      buffered = null;
      heroControl.dash = null;
      heroControl.strikeUntil = 0;
    };
  }, [get]);

  useFrame(() => {
    const now = performance.now();
    // Garde brisée ou rompue côté serveur : on cesse de la prédire.
    if (heroControl.guarding && now - guardRaisedAt > GUARD_SYNC_MS && !myHero()?.guarding) {
      heroControl.guarding = false;
      guardSources.clear();
    }
    if (!buffered) return;
    if (now - buffered.at > BUFFER_MS) buffered = null;
    else if (strike(buffered.kind)) buffered = null;
  });

  return null;
}
