"use client";

import { SEATS, type Army, type SeatId, type WorldSnapshot } from "@realms/shared";
import { type RootState, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useWorldStore } from "@/stores/worldStore";
import { CASTLE } from "../buildings/castleKit";
import { terrain } from "../world/heightmap";

/*
 * Effets de bataille, entièrement pilotés par l'état synchronisé :
 * volées de flèches lumineuses des archers engagés, projectiles incendiaires des sièges,
 * étincelles de mêlée, poussière sous les régiments en marche, fumée des châteaux assiégés.
 * Trois objets GPU au total (deux nuages de points et un maillage instancié de flèches).
 */

const glsl = String.raw;

const PARTICLE_VERTEX = glsl`
attribute float aAlpha;
attribute float aSize;
attribute vec3 color;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vAlpha = aAlpha;
  vColor = color;
}
`;

const PARTICLE_FRAGMENT = glsl`
varying float vAlpha;
varying vec3 vColor;
uniform float uCore;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vAlpha <= 0.0) discard;
  float soft = 1.0 - smoothstep(0.0, 1.0, d);
  vec3 color = vColor + uCore * pow(1.0 - d, 3.0);
  gl_FragColor = vec4(color, soft * vAlpha);
}
`;

export interface SpawnOptions {
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  color: THREE.Color;
  alpha?: number;
  gravity?: number;
  /** Croissance de la taille, en unités par seconde. */
  growth?: number;
  drag?: number;
}

export class ParticlePool {
  readonly points: THREE.Points;
  private readonly position: Float32Array;
  private readonly color: Float32Array;
  private readonly alpha: Float32Array;
  private readonly size: Float32Array;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly baseAlpha: Float32Array;
  private readonly gravity: Float32Array;
  private readonly growth: Float32Array;
  private readonly drag: Float32Array;
  private cursor = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(private readonly capacity: number, additive: boolean) {
    this.position = new Float32Array(capacity * 3);
    this.color = new Float32Array(capacity * 3);
    this.alpha = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.velocity = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.baseAlpha = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.growth = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: { uScale: { value: 600 }, uCore: { value: additive ? 0.8 : 0 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 4 : 3;
  }

  spawn(x: number, y: number, z: number, o: SpawnOptions) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.position.set([x, y, z], i * 3);
    this.velocity.set([o.vx ?? 0, o.vy ?? 0, o.vz ?? 0], i * 3);
    o.color.toArray(this.color, i * 3);
    this.age[i] = 0;
    this.life[i] = o.life;
    this.size[i] = o.size;
    this.baseAlpha[i] = o.alpha ?? 1;
    this.gravity[i] = o.gravity ?? 0;
    this.growth[i] = o.growth ?? 0;
    this.drag[i] = o.drag ?? 0;
  }

  update(dt: number) {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      const u = this.age[i] / this.life[i];
      if (u >= 1) {
        this.life[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      const damping = Math.max(0, 1 - this.drag[i] * dt);
      const v = i * 3;
      this.velocity[v] *= damping;
      this.velocity[v + 2] *= damping;
      this.velocity[v + 1] = this.velocity[v + 1] * damping - this.gravity[i] * dt;
      this.position[v] += this.velocity[v] * dt;
      this.position[v + 1] += this.velocity[v + 1] * dt;
      this.position[v + 2] += this.velocity[v + 2] * dt;
      this.size[i] += this.growth[i] * dt;
      this.alpha[i] = this.baseAlpha[i] * (1 - u) * Math.min(1, u * 8);
    }
    const attributes = this.points.geometry.attributes;
    attributes.position.needsUpdate = true;
    attributes.color.needsUpdate = true;
    attributes.aAlpha.needsUpdate = true;
    attributes.aSize.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

type ProjectileKind = "arrow" | "fire";

interface Projectile {
  kind: ProjectileKind;
  from: THREE.Vector3;
  to: THREE.Vector3;
  arc: number;
  t: number;
  duration: number;
  /** Impact sur des remparts : fumée en plus des étincelles. */
  onCastle: boolean;
}

const MAX_ARROWS = 320;
const COLORS = {
  spark: new THREE.Color("#ffc46b"),
  ember: new THREE.Color("#ff7a2a"),
  fire: new THREE.Color("#ff9a3c"),
  arrowTrail: new THREE.Color("#ffe3a1"),
  dust: new THREE.Color("#a08a66"),
  snowDust: new THREE.Color("#dfe4ea"),
  smoke: new THREE.Color("#5e5852"),
  lightSmoke: new THREE.Color("#9a938a"),
  gold: new THREE.Color("#ffd166"),
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const groundAt = (x: number, z: number) => Math.max(terrain.heightAt(x, z), 0);

/** Régiment ou Seigneur (« hero:<id> ») frappé par un régiment. */
function engagedUnit(snapshot: WorldSnapshot, engagedId: string): { x: number; z: number } | undefined {
  if (engagedId.startsWith("hero:")) return snapshot.heroes[engagedId.slice(5)];
  return snapshot.armies[engagedId];
}

function arcPoint(p: Projectile, t: number, out: THREE.Vector3) {
  out.lerpVectors(p.from, p.to, t);
  out.y += p.arc * 4 * t * (1 - t);
  return out;
}

class EffectsEngine {
  readonly root = new THREE.Group();
  private readonly glow = new ParticlePool(2400, true);
  private readonly smoke = new ParticlePool(1600, false);
  private readonly arrows: THREE.InstancedMesh;
  private readonly projectiles: Projectile[] = [];
  private readonly volleyAt = new Map<string, number>();
  private readonly emitDebt = new Map<string, number>();
  private readonly owners = new Map<SeatId, string>();
  private readonly dummy = new THREE.Object3D();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor() {
    const arrowGeometry = new THREE.BoxGeometry(0.07, 0.07, 1.3);
    const arrowMaterial = new THREE.MeshBasicMaterial({ color: "#ffe7a8", toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.arrows = new THREE.InstancedMesh(arrowGeometry, arrowMaterial, MAX_ARROWS);
    this.arrows.count = 0;
    this.arrows.frustumCulled = false;
    this.arrows.raycast = () => {};
    this.glow.points.raycast = () => {};
    this.smoke.points.raycast = () => {};
    this.root.add(this.smoke.points, this.glow.points, this.arrows);
  }

  /** Émission continue à `rate` particules/s, indépendante de la fréquence d'images. */
  private emit(key: string, rate: number, dt: number, spawn: () => void) {
    let debt = (this.emitDebt.get(key) ?? 0) + rate * dt;
    while (debt >= 1) {
      spawn();
      debt -= 1;
    }
    this.emitDebt.set(key, debt);
  }

  update(state: RootState, dt: number) {
    const camera = state.camera as THREE.PerspectiveCamera;
    const scale = state.size.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 50) / 2));
    this.glow.material.uniforms.uScale.value = scale;
    this.smoke.material.uniforms.uScale.value = scale;

    const snapshot = useWorldStore.getState().snapshot;
    if (snapshot) this.emitFromWorld(snapshot, state.clock.elapsedTime, dt);

    this.updateProjectiles(dt);
    this.glow.update(dt);
    this.smoke.update(dt);
  }

  private targetOf(snapshot: WorldSnapshot, army: Army, out: THREE.Vector3): "army" | "castle" | null {
    if (!army.engagedId) return null;
    if (army.engagedId.startsWith("castle:")) {
      const seat = SEATS[army.engagedId.slice(7) as SeatId];
      if (!seat) return null;
      const r = CASTLE.wallHalf * 0.8;
      const x = seat.x + rand(-r, r);
      const z = seat.z + rand(-r, r);
      out.set(x, groundAt(seat.x, seat.z) + rand(4, CASTLE.wallHeight + 4), z);
      return "castle";
    }
    const target = engagedUnit(snapshot, army.engagedId);
    if (!target) return null;
    const spread = army.engagedId.startsWith("hero:") ? 1.2 : 3;
    const x = target.x + rand(-spread, spread);
    const z = target.z + rand(-spread, spread);
    out.set(x, groundAt(x, z) + 0.6, z);
    return "army";
  }

  private emitFromWorld(snapshot: WorldSnapshot, now: number, dt: number) {
    for (const army of Object.values(snapshot.armies)) {
      if (army.engagedId) {
        const kind = this.targetOf(snapshot, army, this.b);
        if (kind && army.unit === "archer") {
          if (now >= (this.volleyAt.get(army.id) ?? 0)) {
            this.volleyAt.set(army.id, now + rand(1.1, 1.6));
            const volley = Math.min(10, Math.ceil(army.count / 3));
            for (let i = 0; i < volley; i++) {
              this.targetOf(snapshot, army, this.b);
              const fx = army.x + rand(-4, 4);
              const fz = army.z + rand(-4, 4);
              const distance = Math.hypot(this.b.x - fx, this.b.z - fz);
              this.projectiles.push({
                kind: "arrow",
                from: new THREE.Vector3(fx, groundAt(fx, fz) + 1.6, fz),
                to: this.b.clone(),
                arc: 4 + distance * 0.35,
                t: -i * 0.05,
                duration: 0.7 + distance * 0.025,
                onCastle: kind === "castle",
              });
            }
          }
        } else if (kind === "castle") {
          // Assaut : pots à feu et pierres projetés par-dessus les remparts.
          if (now >= (this.volleyAt.get(army.id) ?? 0)) {
            this.volleyAt.set(army.id, now + rand(1.3, 2.2));
            const fx = army.x + rand(-3, 3);
            const fz = army.z + rand(-3, 3);
            const distance = Math.hypot(this.b.x - fx, this.b.z - fz);
            this.projectiles.push({
              kind: "fire",
              from: new THREE.Vector3(fx, groundAt(fx, fz) + 1.5, fz),
              to: this.b.clone(),
              arc: 10 + distance * 0.3,
              t: 0,
              duration: 1.2 + distance * 0.02,
              onCastle: true,
            });
          }
        } else if (kind === "army") {
          // Mêlée : étincelles au point de contact.
          const target = engagedUnit(snapshot, army.engagedId);
          if (target) {
            const mx = (army.x + target.x) / 2;
            const mz = (army.z + target.z) / 2;
            this.emit(`melee:${army.id}`, 22, dt, () => {
              const x = mx + rand(-3.5, 3.5);
              const z = mz + rand(-3.5, 3.5);
              this.glow.spawn(x, groundAt(x, z) + rand(0.8, 1.8), z, {
                vx: rand(-4, 4),
                vy: rand(2, 6),
                vz: rand(-4, 4),
                life: rand(0.25, 0.5),
                size: rand(0.35, 0.6),
                color: COLORS.spark,
                gravity: 14,
              });
            });
            this.emit(`meleeDust:${army.id}`, 3, dt, () => {
              const x = mx + rand(-4, 4);
              const z = mz + rand(-4, 4);
              this.smoke.spawn(x, groundAt(x, z) + 0.5, z, { vy: 0.6, life: 1.6, size: 2.5, color: COLORS.dust, alpha: 0.35, growth: 1.8 });
            });
          }
        }
      }

      if (army.moving && !army.fighting) {
        const mounted = army.unit === "cavalry";
        const back = mounted ? 4 : 3;
        const sin = Math.sin(army.heading);
        const cos = Math.cos(army.heading);
        this.emit(`dust:${army.id}`, mounted ? 12 : 6, dt, () => {
          const side = rand(-4, 4);
          const depth = rand(-back, back) - 1;
          const x = army.x + side * cos + depth * sin;
          const z = army.z - side * sin + depth * cos;
          const snowy = terrain.northFactor(z) > 0.75;
          this.smoke.spawn(x, groundAt(x, z) + 0.3, z, {
            vx: -sin * 0.6 + rand(-0.3, 0.3),
            vy: rand(0.3, 0.8),
            vz: -cos * 0.6 + rand(-0.3, 0.3),
            life: rand(1.2, 2),
            size: rand(1.6, 2.6),
            color: snowy ? COLORS.snowDust : COLORS.dust,
            alpha: mounted ? 0.4 : 0.28,
            growth: 1.6,
            drag: 0.8,
          });
        });
      }
    }

    for (const castle of Object.values(snapshot.castles)) {
      const seat = SEATS[castle.id];
      const base = groundAt(seat.x, seat.z);
      const previous = this.owners.get(castle.id);
      if (previous && previous !== castle.ownerId) this.captureBurst(seat.x, base, seat.z);
      this.owners.set(castle.id, castle.ownerId);

      // Plus le château est entamé, plus il brûle.
      const damage = 1 - castle.hp / castle.maxHp;
      const burning = castle.besieged ? 1 : damage > 0.35 ? damage * 0.6 : 0;
      if (burning <= 0) continue;
      const r = CASTLE.wallHalf * 0.85;
      this.emit(`smoke:${castle.id}`, 4 + 9 * burning, dt, () => {
        const x = seat.x + rand(-r, r);
        const z = seat.z + rand(-r, r);
        this.smoke.spawn(x, base + rand(4, 12), z, {
          vx: rand(0.4, 1.4),
          vy: rand(2, 3.5),
          vz: rand(-0.4, 0.4),
          life: rand(4, 6),
          size: rand(5.5, 8),
          color: Math.random() < 0.5 ? COLORS.smoke : COLORS.lightSmoke,
          alpha: 0.7,
          growth: 3.2,
          drag: 0.15,
        });
      });
      this.emit(`embers:${castle.id}`, 10 * burning, dt, () => {
        const x = seat.x + rand(-r, r);
        const z = seat.z + rand(-r, r);
        this.glow.spawn(x, base + rand(3, 10), z, {
          vx: rand(-0.5, 0.5),
          vy: rand(2, 5),
          vz: rand(-0.5, 0.5),
          life: rand(1, 2),
          size: rand(0.3, 0.6),
          color: COLORS.ember,
          gravity: -0.5,
        });
      });
    }
  }

  private updateProjectiles(dt: number) {
    let drawn = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt / p.duration;
      if (p.t < 0) continue;
      if (p.t >= 1) {
        this.impact(p);
        this.projectiles.splice(i, 1);
        continue;
      }
      const position = arcPoint(p, p.t, this.a);
      if (p.kind === "arrow") {
        if (drawn >= MAX_ARROWS) continue;
        const ahead = arcPoint(p, Math.min(1, p.t + 0.02), this.b);
        this.dummy.position.copy(position);
        this.dummy.lookAt(ahead);
        this.dummy.updateMatrix();
        this.arrows.setMatrixAt(drawn++, this.dummy.matrix);
        if (Math.random() < 0.5) this.glow.spawn(position.x, position.y, position.z, { life: 0.2, size: 0.35, color: COLORS.arrowTrail, alpha: 0.7 });
      } else {
        this.glow.spawn(position.x, position.y, position.z, { life: 0.12, size: 1.8, color: COLORS.fire });
        this.glow.spawn(position.x + rand(-0.2, 0.2), position.y, position.z + rand(-0.2, 0.2), {
          vy: 0.5,
          life: rand(0.3, 0.6),
          size: 0.7,
          color: COLORS.ember,
          alpha: 0.8,
        });
        if (Math.random() < 0.3) this.smoke.spawn(position.x, position.y, position.z, { vy: 0.4, life: 1.2, size: 1.2, color: COLORS.lightSmoke, alpha: 0.4, growth: 1.5 });
      }
    }
    this.arrows.count = drawn;
    this.arrows.instanceMatrix.needsUpdate = true;
  }

  private impact(p: Projectile) {
    const { x, y, z } = p.to;
    const sparks = p.kind === "fire" ? 16 : 2;
    for (let i = 0; i < sparks; i++) {
      this.glow.spawn(x, y, z, {
        vx: rand(-5, 5),
        vy: rand(2, 7),
        vz: rand(-5, 5),
        life: rand(0.3, 0.7),
        size: p.kind === "fire" ? rand(0.5, 0.9) : 0.35,
        color: p.kind === "fire" ? COLORS.ember : COLORS.spark,
        gravity: 12,
      });
    }
    if (p.kind === "fire") this.glow.spawn(x, y, z, { life: 0.35, size: 6, color: COLORS.fire, alpha: 0.9, growth: 6 });
    if (p.onCastle && (p.kind === "fire" || Math.random() < 0.25)) {
      for (let i = 0; i < (p.kind === "fire" ? 3 : 1); i++) {
        this.smoke.spawn(x + rand(-1, 1), y, z + rand(-1, 1), { vy: rand(1, 2.5), life: rand(2, 3), size: rand(2.5, 4), color: COLORS.smoke, alpha: 0.5, growth: 2.2 });
      }
    }
  }

  /** Prise d'un château : gerbe dorée autour du donjon. */
  private captureBurst(x: number, base: number, z: number) {
    const top = base + CASTLE.keep.height + 4;
    for (let i = 0; i < 90; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = rand(4, 11);
      this.glow.spawn(x, top, z, {
        vx: Math.cos(angle) * speed,
        vy: rand(4, 12),
        vz: Math.sin(angle) * speed,
        life: rand(1.2, 2.2),
        size: rand(0.6, 1.1),
        color: COLORS.gold,
        gravity: 7,
        drag: 0.6,
      });
    }
  }

  dispose() {
    this.glow.dispose();
    this.smoke.dispose();
    this.arrows.geometry.dispose();
    (this.arrows.material as THREE.Material).dispose();
  }
}

export function BattleEffects() {
  const scene = useThree((s) => s.scene);
  const engine = useRef<EffectsEngine | null>(null);

  useEffect(() => {
    const instance = new EffectsEngine();
    scene.add(instance.root);
    engine.current = instance;
    return () => {
      scene.remove(instance.root);
      instance.dispose();
      engine.current = null;
    };
  }, [scene]);

  useFrame((state, delta) => engine.current?.update(state, Math.min(delta, 0.1)));
  return null;
}
