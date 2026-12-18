// Prépare la cavalerie : cheval animé Quaternius (CC0, animals pack) + cavalier (le même chevalier que l'infanterie,
// assis, casqué, avec une lance). Le cavalier est posé une fois puis suit l'os du dos : seuls les os du cheval sont animés.
// Usage : node scripts/build-cavalry.mjs
//
// Sortie : apps/web/public/models/soldiers/cavalry.{json,bin}, même format que l'infanterie.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "art", "source", "soldiers2");
const OUTPUT = path.join(ROOT, "apps", "web", "public", "models", "soldiers");

/** Hauteur sabot → casque, en mètres, avant FIGURE_SCALE. */
const HEIGHT = 2.35;
const DEG = Math.PI / 180;
/** Le cavalier est trop grand pour le cheval dans les unités d'origine : on le réduit autour des hanches. */
const RIDER_SCALE = 0.82;
const HEAD_SCALE = 0.85;

const CLIPS = [
  { name: "idle", source: "AnimalArmature|Idle", fps: 8 },
  { name: "walk", source: "AnimalArmature|Walk", fps: 12 },
  { name: "unused", source: "AnimalArmature|Idle", fps: 1, frames: 2 },
  { name: "gallop", source: "AnimalArmature|Gallop", fps: 16 },
  { name: "gallop2", alias: "gallop" },
  { name: "hit", source: "AnimalArmature|Idle_HitReact_Left", fps: 10 },
];

const TRIANGLES = { horse: 900, helmet: 280 };

const lin2srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

await MeshoptSimplifier.ready;
const io = new NodeIO();

/* ---------------------------- Squelette ---------------------------- */

const horseDoc = await io.read(path.join(SOURCE, "Horse.glb"));
const knightDoc = await io.read(path.join(SOURCE, "KnightCharacter.glb"));

function rigOf(doc) {
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const joints = skin.listJoints();
  const inverseBind = skin.getInverseBindMatrices().getArray();
  const allNodes = root.listNodes();
  const parentOf = new Map();
  for (const n of allNodes) for (const c of n.listChildren()) parentOf.set(c, n);
  const node = (name) => allNodes.find((n) => n.getName() === name);
  return { root, joints, inverseBind, allNodes, parentOf, node };
}

const horse = rigOf(horseDoc);
const knight = rigOf(knightDoc);

function sampleChannel(sampler, t) {
  const input = sampler.getInput().getArray();
  const output = sampler.getOutput().getArray();
  const size = output.length / input.length;
  const last = input.length - 1;
  if (t <= input[0]) return Array.from(output.slice(0, size));
  if (t >= input[last]) return Array.from(output.slice(last * size, last * size + size));
  let i = 0;
  while (input[i + 1] < t) i++;
  const a = (t - input[i]) / (input[i + 1] - input[i]);
  const from = Array.from(output.slice(i * size, i * size + size));
  const to = Array.from(output.slice((i + 1) * size, (i + 1) * size + size));
  if (size === 4) {
    const q = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(...from), new THREE.Quaternion(...to), a);
    return [q.x, q.y, q.z, q.w];
  }
  return from.map((v, k) => v + (to[k] - v) * a);
}

function worldMatrices(rig, animation, t, post = null) {
  const local = new Map();
  for (const n of rig.allNodes) local.set(n, { t: n.getTranslation(), r: n.getRotation(), s: n.getScale() });
  if (animation) {
    for (const channel of animation.listChannels()) {
      const target = channel.getTargetNode();
      if (!target || !local.has(target)) continue;
      const value = sampleChannel(channel.getSampler(), t);
      const p = channel.getTargetPath();
      if (p === "translation") local.get(target).t = value;
      else if (p === "rotation") local.get(target).r = value;
      else if (p === "scale") local.get(target).s = value;
    }
  }
  let world = new Map();
  const resolveAll = () => {
    world = new Map();
    const resolve = (n) => {
      if (world.has(n)) return world.get(n);
      const l = local.get(n);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...l.t), new THREE.Quaternion(...l.r), new THREE.Vector3(...l.s));
      const parent = rig.parentOf.get(n);
      if (parent) m.premultiply(resolve(parent));
      world.set(n, m);
      return m;
    };
    for (const n of rig.allNodes) resolve(n);
  };
  resolveAll();
  if (post) {
    post(local, world);
    resolveAll();
  }
  return world;
}

function skinVertex(rig, world, pos, nor, jointsIdx, weights, out, outNormal) {
  out.set(0, 0, 0);
  outNormal.set(0, 0, 0);
  const tmp = new THREE.Vector3();
  const skinM = new THREE.Matrix4();
  const ibm = new THREE.Matrix4();
  for (let k = 0; k < 4; k++) {
    const w = weights[k];
    if (!w) continue;
    ibm.fromArray(rig.inverseBind, jointsIdx[k] * 16);
    skinM.multiplyMatrices(world.get(rig.joints[jointsIdx[k]]), ibm);
    out.add(tmp.copy(pos).applyMatrix4(skinM).multiplyScalar(w));
    if (nor) outNormal.add(tmp.copy(nor).transformDirection(skinM).multiplyScalar(w));
  }
  if (nor) outNormal.normalize();
}

function readMesh(doc, nodeName, scale = 1) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === nodeName);
  const out = [];
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const nor = prim.getAttribute("NORMAL");
    out.push({
      material: prim.getMaterial()?.getName() ?? "",
      positions: Array.from({ length: pos.getCount() }, (_, i) => new THREE.Vector3(...pos.getElement(i, [])).multiplyScalar(scale)),
      normals: Array.from({ length: pos.getCount() }, (_, i) => new THREE.Vector3(...nor.getElement(i, []))),
      indices: Array.from(prim.getIndices().getArray()),
      joints: prim.getAttribute("JOINTS_0"),
      weights: prim.getAttribute("WEIGHTS_0"),
    });
  }
  return out;
}

/* ---------------------------- Pose assise du cavalier ---------------------------- */

const worldQuat = (m) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m));
const aim = (from, to) => new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
const bonePos = (world, node) => new THREE.Vector3().setFromMatrixPosition(world.get(node));

function measureLimb(rig, world, upper, mid, end) {
  const pU = bonePos(world, rig.node(upper));
  const pM = bonePos(world, rig.node(mid));
  const pE = bonePos(world, rig.node(end));
  return {
    upper: rig.node(upper),
    mid: rig.node(mid),
    end: rig.node(end),
    pU, pM, pE,
    qU: worldQuat(world.get(rig.node(upper))),
    qM: worldQuat(world.get(rig.node(mid))),
    l1: pU.distanceTo(pM),
    l2: pM.distanceTo(pE),
  };
}

const knightRest = worldMatrices(knight, null, 0);
const limbs = {
  legL: measureLimb(knight, knightRest, "UpperLeg.L", "LowerLeg.L", "LowerLeg.L_end"),
  legR: measureLimb(knight, knightRest, "UpperLeg.R", "LowerLeg.R", "LowerLeg.R_end"),
  armL: measureLimb(knight, knightRest, "UpperArm.L", "LowerArm.L", "Palm.L"),
  armR: measureLimb(knight, knightRest, "UpperArm.R", "LowerArm.R", "Palm.R"),
};

/** Deux os : l'extrémité vise `target`, l'articulation du milieu part vers `pole`. */
function solveLimb(limb, rig, local, world, target, pole) {
  const pU = bonePos(world, limb.upper);
  const toTarget = target.clone().sub(pU);
  const d = Math.min(Math.max(toTarget.length(), 0.05), (limb.l1 + limb.l2) * 0.995);
  const dir = toTarget.normalize();
  const a = (limb.l1 * limb.l1 - limb.l2 * limb.l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, limb.l1 * limb.l1 - a * a));
  const side = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
  side.normalize();
  const elbow = pU.clone().add(dir.clone().multiplyScalar(a)).add(side.multiplyScalar(h));
  const wrist = pU.clone().add(dir.clone().multiplyScalar(d));
  const qParent = worldQuat(world.get(rig.parentOf.get(limb.upper)));
  const qUpper = aim(limb.pM.clone().sub(limb.pU), elbow.clone().sub(pU)).multiply(limb.qU);
  const qMid = aim(limb.pE.clone().sub(limb.pM), wrist.clone().sub(elbow)).multiply(limb.qM);
  const toLocal = (qWorld, qParentWorld) => qParentWorld.clone().invert().multiply(qWorld);
  const set = (node, q) => (local.get(node).r = [q.x, q.y, q.z, q.w]);
  set(limb.upper, toLocal(qUpper, qParent));
  set(limb.mid, toLocal(qMid, qUpper));
}

function sitPose(local, world) {
  for (const [limb, sign] of [[limbs.legL, 1], [limbs.legR, -1]]) {
    const hip = bonePos(world, limb.upper);
    const knee = hip.clone().add(new THREE.Vector3(sign * 0.5, -0.12, -0.62));
    const ankle = hip.clone().add(new THREE.Vector3(sign * 0.42, -1.5, -0.12));
    solveLimb(limb, knight, local, world, ankle, knee.clone().sub(hip));
  }
  const shoulderL = bonePos(world, limbs.armL.upper);
  const shoulderR = bonePos(world, limbs.armR.upper);
  // Main gauche sur les rênes, main droite en avant sur la lance.
  solveLimb(limbs.armL, knight, local, world, shoulderL.clone().add(new THREE.Vector3(0.15, -0.45, -0.85)), new THREE.Vector3(-0.4, -1, -0.2));
  solveLimb(limbs.armR, knight, local, world, shoulderR.clone().add(new THREE.Vector3(-0.05, -0.15, -1.15)), new THREE.Vector3(0.6, -0.4, -0.3));
}

const sitWorld = worldMatrices(knight, null, 0, sitPose);

/* ---------------------------- Maillages ---------------------------- */

/** Sommet : soit skinné sur le cheval (`joints`), soit rigide dans le repère de l'os du dos (`rider: true`). */
const parts = {};

function pushSkinned(part, prim, rig) {
  const base = part.verts.length;
  prim.positions.forEach((pos, i) => {
    part.verts.push({
      pos, nor: prim.normals[i],
      joints: prim.joints ? prim.joints.getElement(i, []) : null,
      weights: prim.weights ? prim.weights.getElement(i, []) : null,
      material: prim.material, part: part.name, rider: false, rig,
    });
  });
  for (const i of prim.indices) part.tris.push(base + i);
}

parts.horse = { name: "horse", verts: [], tris: [] };
for (const prim of readMesh(horseDoc, "Horse")) pushSkinned(parts.horse, prim, horse);

parts.rider = { name: "rider", verts: [], tris: [] };
for (const prim of readMesh(knightDoc, "Knight")) {
  const base = parts.rider.verts.length;
  const out = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  prim.positions.forEach((pos, i) => {
    skinVertex(knight, sitWorld, pos, prim.normals[i], prim.joints.getElement(i, []), prim.weights.getElement(i, []), out, nrm);
    parts.rider.verts.push({ pos: out.clone(), nor: nrm.clone(), material: prim.material, part: "rider", rider: true, head: false });
  });
  for (const i of prim.indices) parts.rider.tris.push(base + i);
}

// Tête réduite, comme l'infanterie, autour de l'os de la tête.
const headPivot = bonePos(sitWorld, knight.node("Head"));
for (const v of parts.rider.verts) {
  if (v.material === "Skin" && v.pos.y > headPivot.y - 0.15) v.head = true;
}

async function placeRigid(file, nodeName, bone, offset, quat, scale, partName) {
  const doc = await io.read(path.join(SOURCE, file));
  const scaleOfNode = doc.getRoot().listNodes().find((n) => n.getName() === nodeName).getScale()[0];
  const boneWorld = sitWorld.get(bone);
  const place = new THREE.Matrix4().compose(bonePos(sitWorld, bone).add(offset), quat, new THREE.Vector3(scale, scale, scale));
  const local = new THREE.Matrix4().copy(boneWorld).invert().multiply(place);
  const part = (parts[partName] = { name: partName, verts: [], tris: [] });
  for (const prim of readMesh(doc, nodeName, scaleOfNode)) {
    const base = part.verts.length;
    prim.positions.forEach((pos, i) => {
      part.verts.push({
        pos: pos.clone().applyMatrix4(local).applyMatrix4(boneWorld),
        nor: prim.normals[i].clone().transformDirection(place),
        material: prim.material, part: partName, rider: true, head: partName === "helmet",
      });
    });
    for (const i of prim.indices) part.tris.push(base + i);
  }
}

const helmetQuat = new THREE.Quaternion();
await placeRigid("Helmet2.glb", "Helmet2", knight.node("Head"), new THREE.Vector3(0, 0.78, -0.06), helmetQuat, 1.05, "helmet");

// Réduction de la tête et du casque, puis du cavalier entier pour qu'il tienne sur le dos.
const hips = bonePos(sitWorld, knight.node("Hips"));
// Le chevalier d'origine regarde vers -z ; le cheval regarde vers +z. On retourne le cavalier.
const faceHorse = new THREE.Matrix4().makeRotationY(Math.PI);
for (const part of [parts.rider, parts.helmet]) {
  for (const v of part.verts) {
    if (v.head || part === parts.helmet) v.pos.sub(headPivot).multiplyScalar(HEAD_SCALE).add(headPivot);
    v.pos.sub(hips).multiplyScalar(RIDER_SCALE).applyMatrix4(faceHorse).add(hips);
    v.nor.transformDirection(faceHorse);
  }
}

// Tabard court et ceinture, dans l'espace du cavalier déjà réduit.
{
  const part = (parts.cloth = { name: "cloth", verts: [], tris: [] });
  const add = (x, y, z, mask) => {
    part.verts.push({ pos: new THREE.Vector3(hips.x + x, hips.y + y, hips.z + z), nor: new THREE.Vector3(0, 0, 1), material: mask === 2 ? "Belt" : "Tabard", part: "cloth", rider: true, shade: 0.85, mask });
    return part.verts.length - 1;
  };
  const rows = 4;
  const cols = 3;
  const k = RIDER_SCALE / 0.52;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const y = (0.05 + (0.62 * r) / rows) * k;
      const x = (-0.22 + (0.44 * c) / cols) * k;
      add(x * (1 + r * 0.04), y, (0.22 + y * 0.05) * (k > 1 ? 1 : 1), 1);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      part.tris.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  }
  // Ceinture : anneau fin.
  const beltBase = part.verts.length;
  const segments = 12;
  for (let s = 0; s <= segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    for (const y of [0.08 * k, 0.16 * k]) add(Math.sin(a) * 0.2 * k, y, Math.cos(a) * 0.16 * k, 2);
  }
  for (let s = 0; s < segments; s++) {
    const a = beltBase + s * 2;
    part.tris.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
}

/* ---------------------------- Selle : le cavalier suit le dos ---------------------------- */

const horseRest = worldMatrices(horse, null, 0);
const saddleBone = horse.node("Torso2");
const saddleWorld = horseRest.get(saddleBone);
// Le bassin (pas les pieds) se pose sur le dos, mesuré sur le maillage du cheval.
let butt = hips.y;
for (const v of parts.rider.verts) {
  if (Math.abs(v.pos.x - hips.x) < 0.16 && Math.abs(v.pos.z - hips.z) < 0.2) butt = Math.min(butt, v.pos.y);
}
let backTop = 0;
for (const v of parts.horse.verts) {
  const p = new THREE.Vector3();
  skinVertex(horse, horseRest, v.pos, null, v.joints, v.weights, p, new THREE.Vector3());
  if (Math.abs(p.z) < 0.35 && Math.abs(p.x) < 0.35) backTop = Math.max(backTop, p.y);
}
const riderShift = new THREE.Vector3(-hips.x, backTop - butt - 0.12, -hips.z);
const toSaddle = new THREE.Matrix4().copy(saddleWorld).invert();
for (const part of [parts.rider, parts.helmet, parts.cloth]) {
  for (const v of part.verts) {
    v.pos.add(riderShift).applyMatrix4(toSaddle);
    v.nor.transformDirection(toSaddle);
  }
}
const palm = bonePos(sitWorld, knight.node("Palm.R")).sub(hips).multiplyScalar(RIDER_SCALE).applyMatrix4(faceHorse).add(hips).add(riderShift);
console.log(`dos ${backTop.toFixed(2)} · main ${palm.toArray().map((x) => x.toFixed(2)).join(",")}`);

// Lance couchée : de la main droite vers l'avant, au-dessus de l'encolure.
{
  const part = (parts.lance = { name: "lance", verts: [], tris: [] });
  const grip = palm.clone();
  const dir = new THREE.Vector3(-0.08, 0.22, 1).normalize();
  const length = 4.2;
  const tip = grip.clone().add(dir.clone().multiplyScalar(length));
  const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const up = dir.clone().cross(side).normalize();
  const radius = 0.045;
  const push = (p, n, material) => {
    part.verts.push({ pos: p.clone().applyMatrix4(toSaddle), nor: n.clone().transformDirection(toSaddle), material, part: "lance", rider: true });
    return part.verts.length - 1;
  };
  const ring = (center, r, material) => [0, 1, 2, 3].map((s) => {
    const a = (s / 4) * Math.PI * 2;
    const radial = side.clone().multiplyScalar(Math.cos(a)).add(up.clone().multiplyScalar(Math.sin(a)));
    return push(center.clone().add(radial.multiplyScalar(r)), radial, material);
  });
  const a = ring(grip, radius, "Wood");
  const b = ring(tip.clone().add(dir.clone().multiplyScalar(-0.35)), radius * 0.7, "Wood");
  for (let s = 0; s < 4; s++) {
    const n = (s + 1) % 4;
    part.tris.push(a[s], b[s], a[n], a[n], b[s], b[n]);
  }
  const steel = ring(tip.clone().add(dir.clone().multiplyScalar(-0.35)), radius * 0.7, "Steel");
  const point = push(tip, dir, "Steel");
  for (let s = 0; s < 4; s++) part.tris.push(point, steel[s], steel[(s + 1) % 4]);
  // Pennon, couleur secondaire, près de la pointe.
  const flagAt = tip.clone().add(dir.clone().multiplyScalar(-0.7));
  const f0 = push(flagAt, up, "Pennon");
  const f1 = push(flagAt.clone().add(dir.clone().multiplyScalar(-0.55)), up, "Pennon");
  const f2 = push(flagAt.clone().add(up.clone().multiplyScalar(0.28)).add(dir.clone().multiplyScalar(-0.28)), up, "Pennon");
  part.tris.push(f0, f1, f2, f0, f2, f1);
}

/* ---------------------------- Caparaçon ---------------------------- */

{
  const posed = parts.horse.verts.map((v) => {
    const p = new THREE.Vector3();
    skinVertex(horse, horseRest, v.pos, null, v.joints, v.weights, p, new THREE.Vector3());
    return p;
  });
  const z0 = -1.35;
  const z1 = 1.15;
  const rows = 8;
  const part = (parts.caparison = { name: "caparison", verts: [], tris: [] });
  const blendOf = (src) => {
    const blend = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const skinM = new THREE.Matrix4();
    const ibm = new THREE.Matrix4();
    src.weights.forEach((w, k) => {
      if (!w) return;
      ibm.fromArray(horse.inverseBind, src.joints[k] * 16);
      skinM.multiplyMatrices(horseRest.get(horse.joints[src.joints[k]]), ibm);
      blend.elements.forEach((_, e) => (blend.elements[e] += skinM.elements[e] * w));
    });
    return blend;
  };
  const grid = [];
  for (let r = 0; r <= rows; r++) {
    const z = z0 + ((z1 - z0) * r) / rows;
    const slice = posed.filter((p) => Math.abs(p.z - z) < 0.35 && p.y > 2.1 && Math.abs(p.x) < 0.9);
    if (slice.length === 0) throw new Error(`caparaçon : pas de dos à z=${z.toFixed(2)}`);
    const top = Math.max(...slice.map((p) => p.y));
    const half = Math.max(...slice.map((p) => Math.abs(p.x)));
    const row = [];
    for (const side of [-1, 1]) {
      for (const [drop, out] of [[0.02, 0], [0.55, 0.16], [1.05, 0.28]]) {
        const p = new THREE.Vector3(side * (half + out), top - drop, z);
        let best = 0;
        let bd = Infinity;
        posed.forEach((q, i) => {
          const d = q.distanceToSquared(p);
          if (d < bd) { bd = d; best = i; }
        });
        const src = parts.horse.verts[best];
        const blend = blendOf(src);
        const hem = drop > 0.9;
        row.push(part.verts.length);
        part.verts.push({
          pos: p.clone().applyMatrix4(blend.clone().invert()),
          nor: new THREE.Vector3(side, 0.15, 0).transformDirection(blend),
          joints: src.joints, weights: src.weights, material: hem ? "Hem" : "Cloth",
          part: "caparison", rider: false, rig: horse, shade: hem ? 0.95 : 0.8 - drop * 0.15,
        });
      }
    }
    grid.push(row);
  }
  const cols = 3;
  for (let r = 0; r < rows; r++) {
    for (const side of [0, cols]) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r][side + c];
        const b = grid[r][side + c + 1];
        const d = grid[r + 1][side + c];
        const e = grid[r + 1][side + c + 1];
        if (side === 0) part.tris.push(a, d, b, b, d, e);
        else part.tris.push(a, b, d, b, e, d);
      }
    }
  }
}

/* ---------------------------- Soudure ---------------------------- */

const SMOOTH_DOT = Math.cos(40 * DEG);
for (const part of Object.values(parts)) {
  const clusters = new Map();
  const remap = new Array(part.verts.length);
  const kept = [];
  part.verts.forEach((v, i) => {
    const key = `${Math.round(v.pos.x * 1e5)},${Math.round(v.pos.y * 1e5)},${Math.round(v.pos.z * 1e5)},${v.material}`;
    const list = clusters.get(key) ?? [];
    let hit = list.find((c) => c.normal.clone().normalize().dot(v.nor) > SMOOTH_DOT);
    if (!hit) {
      hit = { index: kept.length, normal: new THREE.Vector3() };
      list.push(hit);
      clusters.set(key, list);
      kept.push({ ...v, nor: new THREE.Vector3() });
    }
    hit.normal.add(v.nor);
    kept[hit.index].nor.copy(hit.normal);
    remap[i] = hit.index;
  });
  kept.forEach((v) => v.nor.normalize());
  const clean = [];
  const tris = part.tris.map((i) => remap[i]);
  for (let k = 0; k < tris.length; k += 3) if (tris[k] !== tris[k + 1] && tris[k + 1] !== tris[k + 2] && tris[k] !== tris[k + 2]) clean.push(tris[k], tris[k + 1], tris[k + 2]);
  console.log(`soudure ${part.name} ${part.verts.length} -> ${kept.length}`);
  part.verts = kept;
  part.tris = clean;
}

/* ---------------------------- Pose d'un sommet ---------------------------- */

function pose(v, world, out, outNormal) {
  if (v.rider) {
    const m = world.get(saddleBone);
    out.copy(v.pos).applyMatrix4(m);
    outNormal.copy(v.nor).transformDirection(m);
    return;
  }
  skinVertex(v.rig, world, v.pos, v.nor, v.joints, v.weights, out, outNormal);
}

const HORSE_COLOR = {
  Main: [0.045, 0.024, 0.014],
  Main_Dark: [0.025, 0.014, 0.009],
  Main_Light: [0.07, 0.038, 0.02],
  Hair: [0.012, 0.01, 0.009],
  Muzzle: [0.03, 0.02, 0.014],
  Hooves: [0.015, 0.013, 0.011],
  Eye_Black: [0.01, 0.01, 0.01],
  Eye_White: [0.35, 0.32, 0.28],
  Wood: [0.12, 0.06, 0.025],
  Steel: [0.35, 0.36, 0.38],
};

function styleOf(v) {
  if (v.part === "horse") return { rgb: HORSE_COLOR[v.material] ?? [0.04, 0.02, 0.012], mask: 0 };
  if (v.part === "helmet") return { rgb: [0.075, 0.08, 0.09], mask: 0 };
  if (v.part === "lance") {
    if (v.material === "Pennon") return { rgb: [0.9, 0.9, 0.9], mask: 2 };
    return { rgb: HORSE_COLOR[v.material] ?? [0.3, 0.3, 0.3], mask: 0 };
  }
  if (v.part === "caparison" || v.part === "cloth") return { rgb: [v.shade, v.shade, v.shade], mask: v.material === "Hem" || v.material === "Belt" ? 2 : 1 };
  if (v.material === "Skin") return v.head ? { rgb: [0.07, 0.074, 0.084], mask: 0 } : { rgb: [0.02, 0.017, 0.015], mask: 0 };
  if (v.material === "Armor") return { rgb: [0.034, 0.036, 0.042], mask: 0 };
  return { rgb: [0.04, 0.04, 0.045], mask: 0 };
}

/* ---------------------------- Échelle et simplification ---------------------------- */

let minY = Infinity;
let maxY = -Infinity;
{
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const part of Object.values(parts)) {
    for (const v of part.verts) {
      pose(v, horseRest, p, n);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
}
const SCALE = HEIGHT / (maxY - minY);
console.log(`Hauteur ${(maxY - minY).toFixed(2)} -> échelle ${SCALE.toFixed(3)}`);

const verts = [];
const tris = [];
for (const part of Object.values(parts)) {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const rest = new Float32Array(part.verts.length * 3);
  part.verts.forEach((v, i) => {
    pose(v, horseRest, p, n);
    rest.set([p.x * SCALE, (p.y - minY) * SCALE, p.z * SCALE], i * 3);
  });
  let indices = new Uint32Array(part.tris);
  const budget = TRIANGLES[part.name];
  if (budget && indices.length / 3 > budget) {
    const remap = MeshoptSimplifier.generatePositionRemap(rest, 3);
    const welded = indices.map((i) => remap[i]);
    [indices] = MeshoptSimplifier.simplify(welded, rest, 3, budget * 3, 0.2, ["Permissive"]);
  }
  const used = new Map();
  const base = verts.length;
  for (const i of indices) {
    if (!used.has(i)) {
      used.set(i, verts.length);
      verts.push({ ...part.verts[i], style: styleOf(part.verts[i]) });
    }
    tris.push(used.get(i));
  }
  console.log(`${part.name.padEnd(10)} ${part.verts.length} -> ${verts.length - base} sommets, ${indices.length / 3} triangles`);
}
console.log(`Total : ${verts.length} sommets, ${tris.length / 3} triangles`);
if (verts.length > 4096) throw new Error("Trop de sommets pour une texture de 4096 de large");

/* ---------------------------- Cuisson ---------------------------- */

const animations = horse.root.listAnimations();
const clipInfo = [];
const frames = [];
const bounds = new THREE.Box3();
const p = new THREE.Vector3();
const n = new THREE.Vector3();
for (const clip of CLIPS) {
  if (clip.alias) {
    const target = clipInfo.find((c) => c.name === clip.alias);
    clipInfo.push({ ...target, name: clip.name });
    continue;
  }
  const animation = animations.find((a) => a.getName() === clip.source);
  if (!animation) throw new Error(`Clip introuvable : ${clip.source}`);
  let duration = 0;
  for (const s of animation.listSamplers()) duration = Math.max(duration, s.getInput().getMax([])[0]);
  const count = clip.frames ?? Math.max(2, Math.round(duration * clip.fps));
  clipInfo.push({ name: clip.name, start: frames.length, frames: count, duration });
  for (let f = 0; f < count; f++) {
    const world = worldMatrices(horse, animation, (f / count) * duration);
    const positions = new Float32Array(verts.length * 3);
    const normals = new Float32Array(verts.length * 3);
    verts.forEach((v, i) => {
      pose(v, world, p, n);
      p.multiplyScalar(SCALE);
      p.y -= minY * SCALE;
      positions.set([p.x, p.y, p.z], i * 3);
      normals.set([n.x, n.y, n.z], i * 3);
      bounds.expandByPoint(p);
    });
    frames.push({ positions, normals });
  }
}
console.log(`Clips : ${clipInfo.map((c) => `${c.name}=${c.frames}`).join(" ")} · ${frames.length} images`);

/* ---------------------------- Écriture ---------------------------- */

const size = bounds.getSize(new THREE.Vector3());
const quant = (v, axis) => Math.max(0, Math.min(65535, Math.round(((v - bounds.min[axis]) / size[axis]) * 65535)));
function octEncode(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let ox = x / l;
  let oy = y / l;
  if (z < 0) {
    const tx = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1);
    oy = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1);
    ox = tx;
  }
  const e = (v) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  return e(ox) | (e(oy) << 8);
}

const colors = new Uint8Array(verts.length * 4);
verts.forEach((v, i) => {
  const { rgb, mask } = v.style;
  colors[i * 4] = byte(lin2srgb(rgb[0]));
  colors[i * 4 + 1] = byte(lin2srgb(rgb[1]));
  colors[i * 4 + 2] = byte(lin2srgb(rgb[2]));
  colors[i * 4 + 3] = mask;
});
const vat = new Uint16Array(frames.length * verts.length * 4);
frames.forEach((frame, f) => {
  for (let i = 0; i < verts.length; i++) {
    const o = (f * verts.length + i) * 4;
    vat[o] = quant(frame.positions[i * 3], "x");
    vat[o + 1] = quant(frame.positions[i * 3 + 1], "y");
    vat[o + 2] = quant(frame.positions[i * 3 + 2], "z");
    vat[o + 3] = octEncode(frame.normals[i * 3], frame.normals[i * 3 + 1], frame.normals[i * 3 + 2]);
  }
});
const indices = new Uint16Array(tris);
const chunks = [
  { key: "color", data: Buffer.from(colors.buffer) },
  { key: "index", data: Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength) },
  { key: "animation", data: Buffer.from(vat.buffer) },
];
const layout = {};
let offset = 0;
const pieces = [];
for (const { key, data } of chunks) {
  const padding = (4 - (offset % 4)) % 4;
  if (padding) pieces.push(Buffer.alloc(padding));
  offset += padding;
  layout[key] = { offset, bytes: data.length };
  pieces.push(data);
  offset += data.length;
}
mkdirSync(OUTPUT, { recursive: true });
writeFileSync(path.join(OUTPUT, "cavalry.bin"), Buffer.concat(pieces));
writeFileSync(path.join(OUTPUT, "cavalry.json"), JSON.stringify({
  vertices: verts.length,
  indices: indices.length,
  frames: frames.length,
  clips: clipInfo,
  height: HEIGHT,
  boundsMin: bounds.min.toArray(),
  boundsSize: size.toArray(),
  layout,
}));
console.log(`Écrit cavalry.bin (${(offset / 1024).toFixed(0)} Ko)`);
