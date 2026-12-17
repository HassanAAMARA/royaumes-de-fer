import * as THREE from "three";
import { createRoofTexture, createStoneTexture } from "../textures/procedural";
import { lerp } from "../utils/math";

/** Taille (en unités monde) couverte par une répétition de la texture de pierre. */
const STONE_TILE = 4;

export const CASTLE = {
  wallHalf: 16,
  wallHeight: 8,
  wallThickness: 2,
  towerRadius: 3.4,
  towerHeight: 13,
  gateHalf: 3,
  keep: { width: 12, height: 20, depth: 12, z: -4 },
  turret: { x: 6, z: -10, radius: 1.8, height: 26 },
} as const;

/** Box dont les UV sont proportionnels aux dimensions : pas d'étirement de texture. */
function stoneBox(w: number, h: number, d: number) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  // Ordre des faces BoxGeometry : +x, -x, +y, -y, +z, -z (4 sommets chacune).
  const faceDims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  faceDims.forEach(([su, sv], face) => {
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, (uv.getX(i) * su) / STONE_TILE, (uv.getY(i) * sv) / STONE_TILE);
    }
  });
  return geometry;
}

function stoneCylinder(radiusTop: number, radiusBottom: number, height: number, segments = 16) {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  const circumference = Math.PI * (radiusTop + radiusBottom);
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * circumference) / STONE_TILE, (uv.getY(i) * height) / STONE_TILE);
  }
  return geometry;
}

function composeMatrix(x: number, y: number, z: number, rotationY = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
    new THREE.Vector3(1, 1, 1),
  );
}

function merlonLine(
  out: THREE.Matrix4[],
  from: [number, number],
  to: [number, number],
  y: number,
  rotationY: number,
  skip: (x: number, z: number) => boolean = () => false,
  spacing = 2,
) {
  const count = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / spacing));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = lerp(from[0], to[0], t);
    const z = lerp(from[1], to[1], t);
    if (!skip(x, z)) out.push(composeMatrix(x, y, z, rotationY));
  }
}

function buildMerlonMatrices() {
  const { wallHalf: W, wallHeight, wallThickness, towerRadius, gateHalf, keep, turret } = CASTLE;
  const out: THREE.Matrix4[] = [];
  const edge = W + wallThickness / 2 - 0.35;
  const y = wallHeight + 0.7;
  const nearCornerTower = (x: number, z: number) =>
    Math.hypot(Math.abs(x) - W, Math.abs(z) - W) < towerRadius + 0.6;

  merlonLine(out, [-W, -edge], [W, -edge], y, 0, nearCornerTower);
  merlonLine(out, [-W, edge], [W, edge], y, 0, (x, z) => nearCornerTower(x, z) || Math.abs(x) < gateHalf + 4.5);
  merlonLine(out, [edge, -W], [edge, W], y, Math.PI / 2, nearCornerTower);
  merlonLine(out, [-edge, -W], [-edge, W], y, Math.PI / 2, nearCornerTower);

  // Chemin de ronde du châtelet d'entrée.
  merlonLine(out, [-gateHalf - 4, W + 2.15], [gateHalf + 4, W + 2.15], 11.7, 0);

  // Donjon.
  const kx = keep.width / 2 - 0.35;
  const kzFront = keep.z + keep.depth / 2 - 0.35;
  const kzBack = keep.z - keep.depth / 2 + 0.35;
  const ky = keep.height + 0.7;
  const nearTurret = (x: number, z: number) => Math.hypot(x - turret.x, z - turret.z) < turret.radius + 0.8;
  merlonLine(out, [-kx, kzFront], [kx, kzFront], ky, 0, nearTurret);
  merlonLine(out, [-kx, kzBack], [kx, kzBack], ky, 0, nearTurret);
  merlonLine(out, [kx, kzBack], [kx, kzFront], ky, Math.PI / 2, nearTurret);
  merlonLine(out, [-kx, kzBack], [-kx, kzFront], ky, Math.PI / 2, nearTurret);
  return out;
}

function buildWindowMatrices() {
  const { keep } = CASTLE;
  const out: THREE.Matrix4[] = [];
  const front = keep.z + keep.depth / 2 + 0.05;
  const back = keep.z - keep.depth / 2 - 0.05;
  const side = keep.width / 2 + 0.05;
  for (const y of [11, 16]) {
    for (const x of [-3, 0, 3]) {
      out.push(composeMatrix(x, y, front), composeMatrix(x, y, back));
    }
    for (const z of [keep.z - 3, keep.z, keep.z + 3]) {
      out.push(composeMatrix(side, y, z, Math.PI / 2), composeMatrix(-side, y, z, Math.PI / 2));
    }
  }
  return out;
}

function createKit() {
  const stoneTexture = createStoneTexture();
  // Un cône est large de ~30 m à la base : 5 tuiles en largeur, 2 en hauteur gardent une échelle crédible.
  const roofTexture = createRoofTexture();
  roofTexture.repeat.set(5, 2);

  const materials = {
    stone: new THREE.MeshStandardMaterial({
      color: "#cfcac2",
      map: stoneTexture,
      bumpMap: stoneTexture,
      bumpScale: 2,
      roughness: 0.92,
    }),
    foundation: new THREE.MeshStandardMaterial({
      color: "#7d786f",
      map: stoneTexture,
      bumpMap: stoneTexture,
      bumpScale: 2,
      roughness: 1,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: roofTexture,
      bumpMap: roofTexture,
      bumpScale: 1.6,
      roughness: 0.75,
      metalness: 0.08,
    }),
    wood: new THREE.MeshStandardMaterial({ color: "#3b2a1d", roughness: 0.9 }),
    plaster: new THREE.MeshStandardMaterial({ color: "#8c8170", roughness: 0.95 }),
    iron: new THREE.MeshStandardMaterial({ color: "#2a2a2a", roughness: 0.4, metalness: 0.7 }),
    window: new THREE.MeshStandardMaterial({
      color: "#1a1208",
      emissive: "#ffae42",
      emissiveIntensity: 2.4,
    }),
  };

  const { wallHalf: W, wallHeight, wallThickness, towerRadius, towerHeight, gateHalf, keep, turret } = CASTLE;
  const southSegment = W - (gateHalf + 4);

  const geometries = {
    foundation: stoneBox(2 * W + 9, 3, 2 * W + 10),
    wall: stoneBox(2 * W, wallHeight, wallThickness),
    southWall: stoneBox(southSegment, wallHeight, wallThickness),
    tower: stoneCylinder(towerRadius, towerRadius + 0.3, towerHeight),
    towerCorbel: stoneCylinder(towerRadius + 0.5, towerRadius, 1.2),
    towerRoof: new THREE.ConeGeometry(towerRadius + 0.9, 8, 16),
    keep: stoneBox(keep.width, keep.height, keep.depth),
    turret: stoneCylinder(turret.radius, turret.radius, turret.height, 12),
    turretRoof: new THREE.ConeGeometry(turret.radius + 0.6, 6, 12),
    gateTower: stoneBox(4, 11, 5),
    gateLintel: stoneBox(2 * gateHalf, 3, 5),
    gate: new THREE.BoxGeometry(2 * gateHalf, 8, 0.4),
    keepDoor: new THREE.BoxGeometry(2.4, 3.6, 0.3),
    merlon: stoneBox(1.1, 1.4, 0.7),
    window: new THREE.BoxGeometry(0.7, 1.6, 0.25),
    house: new THREE.BoxGeometry(7, 3.5, 5),
    // Cône à 4 faces de base 1×1 une fois tourné de 45° ; mis à l'échelle par maison.
    houseRoof: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
    pole: new THREE.CylinderGeometry(0.12, 0.12, 8, 6),
  };

  return {
    materials,
    geometries,
    southSegment,
    merlonMatrices: buildMerlonMatrices(),
    windowMatrices: buildWindowMatrices(),
  };
}

export type CastleKit = ReturnType<typeof createKit>;

let kit: CastleKit | null = null;

/** Créé à la demande (côté navigateur uniquement) puis partagé par tous les châteaux. */
export function getCastleKit(): CastleKit {
  kit ??= createKit();
  return kit;
}
