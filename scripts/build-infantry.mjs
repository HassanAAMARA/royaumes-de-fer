// Prépare les fantassins : Chevalier animé de Quaternius (CC0) + casque, épée et bouclier du pack d'armes (CC0),
// plus un tabard généré, le tout simplifié et dont les clips sont « cuits » en texture.
// Usage : node scripts/build-infantry.mjs [infantry|archer]  (npm run soldiers fabrique les deux)
// Archers : même corps, capuche, arc, carquois ; le tir (arc levé, corde tendue, lâcher) est synthétisé par cinématique inverse sur le clip « Idle ».
//
// Sortie (apps/web/public/models/soldiers/) :
//   infantry.json : métadonnées (sommets, clips, boîte de quantification)
//   infantry.bin  : couleur par sommet (u8 ×4 : rgb sRGB + masque de Maison) · indices (u16) ·
//                   animation (u16 ×4 par sommet et par image : x, y, z quantifiés dans la boîte, normale octaédrale 2×8 bits)
//
// L'animation est « cuite » : pour chaque image de chaque clip, la position et la normale de chaque sommet sont
// stockées dans une texture (une ligne par image). Le vertex shader lit deux lignes et les mélange.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "art", "source", "soldiers2");
const OUTPUT = path.join(ROOT, "apps", "web", "public", "models", "soldiers");

/** Hauteur d'un fantassin (casque compris), en mètres, avant FIGURE_SCALE. */
const HEIGHT = 1.85;
const DEG = Math.PI / 180;
/** Échelle de la tête et du casque autour de l'os de la tête (le joueur voulait -15 %). */
const HEAD_SCALE = Number(process.env.HEAD ?? 0.85);
const HELMET = process.env.HELMET ?? "Helmet2";
const HELMET_DROP = Number(process.env.DROP ?? 0);
const HELMET_SCALE = Number(process.env.HSCALE ?? 1.1);

/** Unité fabriquée : « infantry » (défaut) ou « archer » (node scripts/build-infantry.mjs archer). */
const UNIT = process.argv[2] ?? "infantry";
const ARCHER = UNIT === "archer";
if (!["infantry", "archer"].includes(UNIT)) throw new Error(`Unité inconnue : ${UNIT}`);

/**
 * Clips cuits : l'indice sert de numéro de clip dans le shader (attaque = 3 ou 4, selon le soldat).
 * `alias` : le clip réutilise les images d'un autre (aucun coût). `shoot` : l'animation de base est complétée par un arc tendu (cinématique inverse).
 */
const CLIPS = ARCHER
  ? [
      { name: "idle", source: "HumanArmature|Idle", fps: 10 },
      { name: "walk", source: "HumanArmature|Walking", fps: 15 },
      { name: "unused", source: "HumanArmature|Idle", fps: 1, frames: 2 },
      { name: "shoot", source: "HumanArmature|Idle", fps: 12, shoot: true },
      { name: "shoot2", alias: "shoot" },
      { name: "flinch", alias: "idle" },
    ]
  : [
      { name: "idle", source: "HumanArmature|Idle_swordRight", fps: 10 },
      { name: "walk", source: "HumanArmature|Walking", fps: 15 },
      { name: "unused", source: "HumanArmature|Idle_swordRight", fps: 1, frames: 2 },
      { name: "chop", source: "HumanArmature|Run_swordAttack", fps: 15 },
      { name: "slice", source: "HumanArmature|swordAttackJump", fps: 15 },
      { name: "block", source: "HumanArmature|Idle_swordLeft", fps: 4 },
    ];

/** Budget de triangles par pièce après simplification. */
/** (nombre de triangles visé ; absent = pièce conservée telle quelle). */
const TRIANGLES = ARCHER ? { helmet: 160, bow: 170 } : { helmet: 420, sword: 110, shield: 260 };

/** Bois de l'arc : l'arc repose à plat dans XZ (corde du côté +x) ; on le redresse (z -> haut, +x -> vers l'archer, soit -z). */
const BOW_BASIS = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));

/** Position de l'arrimage (monde, pose de liaison) : poignée dans la paume, orientation de la pièce. */
const ATTACH = ARCHER
  ? {
      // Capuche de couleur de Maison : le bonnet simple convient à un archer.
      helmet: { file: "Helmet1.glb", node: "Helmet", bone: "Head", at: () => new THREE.Vector3(0, 4.92, -0.08), rot: [0, 0, 0], scale: 0.96, skip: ["DarkGrey"], part: "helmet" },
      bow: { file: "Bow_Wooden.glb", node: "Bow_Wooden", bone: "Palm.L", at: (b) => b.clone().add(new THREE.Vector3(0, 0.35, 0.02)), quat: BOW_BASIS, scale: 0.6, part: "bow" },
    }
  : {
      helmet: { file: `${HELMET}.glb`, node: HELMET, bone: "Head", at: () => new THREE.Vector3(0, 4.92 - HELMET_DROP, -0.08), rot: [0, Number(process.env.HROT ?? 0) * DEG, 0], scale: HELMET_SCALE, part: "helmet" },
      sword: { file: "Sword.glb", node: "Sword", bone: "Palm.R", at: (b) => b.clone().add(new THREE.Vector3(0, -0.1, 0.05)), rot: [0, -35 * DEG, 0], scale: 0.62, part: "sword" },
      shield: { file: "Shield_Heater.glb", node: "Shield_Heater", bone: "LowerArm.L", at: (b) => b.clone().add(new THREE.Vector3(0.38, -0.5, 0.05)), rot: [0, 0, 90 * DEG], scale: 0.9, part: "shield" },
    };

const lin2srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Couleur (linéaire) et masque de Maison d'un matériau d'origine. mask : 0 neutre, 1 principale, 2 secondaire. */
function styleOf(part, material, factor, worldY) {
  const [r, g, b] = factor;
  if (part === "knight") {
    // Avant-bras nus -> cuir sombre ; visage conservé.
    if (ARCHER) {
      // Archer : visage découvert, gants et gilet de cuir brun.
      if (material === "Skin") return worldY < 3.6 ? { rgb: [0.04, 0.026, 0.017], mask: 0 } : { rgb: [0.3, 0.19, 0.115], mask: 0 };
      if (material === "Armor") return { rgb: [0.05, 0.034, 0.022], mask: 0 };
    }
    if (material === "Skin") return worldY < 3.6 ? { rgb: [0.02, 0.017, 0.015], mask: 0 } : { rgb: [0.07, 0.074, 0.084], mask: 0 };
    if (material === "Armor") return { rgb: [0.034, 0.036, 0.042], mask: 0 };
  }
  if (part === "helmet" && ARCHER) return material === "Grey" ? { rgb: [0.55, 0.55, 0.55], mask: 1 } : { rgb: [0.045, 0.03, 0.02], mask: 0 };
  if (part === "bow") {
    if (material === "White") return { rgb: [0.5, 0.48, 0.42], mask: 0 };
    return { rgb: [r * 0.9, g * 0.9, b * 0.9], mask: 0 };
  }
  if (part === "quiver") {
    if (material === "Fletch") return { rgb: [0.9, 0.9, 0.9], mask: 2 };
    if (material === "Shaft") return { rgb: [0.2, 0.12, 0.06], mask: 0 };
    if (material === "Inside") return { rgb: [0.004, 0.003, 0.003], mask: 0 };
    return { rgb: [0.05, 0.028, 0.014], mask: 0 };
  }
  if (part === "helmet") {
    if (material === "Grey") return { rgb: [0.075, 0.08, 0.09], mask: 0 };
    if (material === "Black" || material === "Visor") return { rgb: [0.003, 0.003, 0.004], mask: 0 };
    return { rgb: [0.1, 0.07, 0.03], mask: 0 };
  }
  if (part === "shield") {
    // Face et bordure d'acier : couleur de la Maison, avec un peu de relief ; le bois reste brun sombre.
    if (material === "Steel") return { rgb: [0.9, 0.9, 0.9], mask: 2 };
    if (material === "LightSteel") return { rgb: [1, 1, 1], mask: 1 };
    return { rgb: [0.045, 0.022, 0.012], mask: 0 };
  }
  if (part === "sword") return { rgb: [r * 0.5, g * 0.5, b * 0.5], mask: 0 };
  return { rgb: [r, g, b], mask: 0 };
}

await MeshoptSimplifier.ready;
const io = new NodeIO();
const knightDoc = await io.read(path.join(SOURCE, "KnightCharacter.glb"));
const root = knightDoc.getRoot();
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const inverseBind = skin.getInverseBindMatrices().getArray();
const allNodes = root.listNodes();
const parentOf = new Map();
for (const n of allNodes) for (const c of n.listChildren()) parentOf.set(c, n);

/* ---------------------------- Animation (échantillonnage) ---------------------------- */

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
  const from = output.slice(i * size, i * size + size);
  const to = output.slice((i + 1) * size, (i + 1) * size + size);
  if (size === 4) {
    const q = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(...from), new THREE.Quaternion(...to), a);
    return [q.x, q.y, q.z, q.w];
  }
  return from.map((v, k) => v + (to[k] - v) * a);
}

/** Matrices monde de tous les nœuds à l'instant t du clip (ou au repos si clip nul). */
function worldMatrices(animation, t, post = null) {
  const local = new Map();
  for (const n of allNodes) local.set(n, { t: n.getTranslation(), r: n.getRotation(), s: n.getScale() });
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
      const parent = parentOf.get(n);
      if (parent) m.premultiply(resolve(parent));
      world.set(n, m);
      return m;
    };
    for (const n of allNodes) resolve(n);
  };
  resolveAll();
  if (post) {
    // Correction de pose (cinématique inverse) : `post` modifie les rotations locales à partir des matrices monde de la pose de base.
    post(local, world);
    resolveAll();
  }
  return world;
}

/* ---------------------------- Pièces ---------------------------- */

/** parts[nom] = { verts: [...], tris: [...] } ; chaque sommet porte tout ce qu'il faut pour être posé. */
const parts = {};
const restWorld = worldMatrices(null, 0);
const boneNode = (name) => joints.find((j) => j.getName() === name);
const bonePos = (name) => new THREE.Vector3().setFromMatrixPosition(restWorld.get(boneNode(name)));

function readNode(doc, nodeName, scale = 1) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === nodeName);
  const out = [];
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const nor = prim.getAttribute("NORMAL");
    out.push({
      material: prim.getMaterial()?.getName() ?? "",
      factor: prim.getMaterial()?.getBaseColorFactor() ?? [0.5, 0.5, 0.5, 1],
      positions: Array.from({ length: pos.getCount() }, (_, i) => new THREE.Vector3(...pos.getElement(i, [])).multiplyScalar(scale)),
      normals: Array.from({ length: pos.getCount() }, (_, i) => new THREE.Vector3(...nor.getElement(i, []))),
      indices: Array.from(prim.getIndices().getArray()),
      joints: prim.getAttribute("JOINTS_0"),
      weights: prim.getAttribute("WEIGHTS_0"),
    });
  }
  return out;
}

// Chevalier : maillage animé par les os (échelle du nœud ignorée par glTF pour un maillage « skinné »).
{
  const part = (parts.knight = { verts: [], tris: [] });
  for (const prim of readNode(knightDoc, "Knight")) {
    const base = part.verts.length;
    prim.positions.forEach((pos, i) => {
      part.verts.push({ pos, nor: prim.normals[i], joints: prim.joints.getElement(i, []), weights: prim.weights.getElement(i, []), bone: null, material: prim.material, factor: prim.factor, part: "knight" });
    });
    for (const i of prim.indices) part.tris.push(base + i);
  }
}

// Pièces rigides : placées dans le monde en pose de liaison, puis ramenées dans le repère local de l'os.
for (const [name, spec] of Object.entries(ATTACH)) {
  const doc = await io.read(path.join(SOURCE, spec.file));
  const scaleOfNode = doc.getRoot().listNodes().find((n) => n.getName() === spec.node).getScale()[0];
  const bone = boneNode(spec.bone);
  const boneWorld = restWorld.get(bone);
  const place = new THREE.Matrix4().compose(spec.at(bonePos(spec.bone)), spec.quat ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.rot)), new THREE.Vector3(spec.scale, spec.scale, spec.scale));
  const local = new THREE.Matrix4().copy(boneWorld).invert().multiply(place);
  const part = (parts[name] = { verts: [], tris: [] });
  for (const prim of readNode(doc, spec.node, scaleOfNode).filter((p) => !spec.skip?.includes(p.material))) {
    const base = part.verts.length;
    prim.positions.forEach((pos, i) => part.verts.push({ pos, nor: prim.normals[i], bone, local, material: prim.material, factor: prim.factor, part: spec.part }));
    for (const i of prim.indices) part.tris.push(base + i);
  }
}

/* ---------------------------- Pose d'un sommet ---------------------------- */

const headBone = boneNode("Head");
const headPivot = new THREE.Vector3();
function posedVertex(v, world, out, outNormal) {
  posedRaw(v, world, out, outNormal);
  if (v.part === "helmet" || v.head) {
    headPivot.setFromMatrixPosition(world.get(headBone));
    out.sub(headPivot).multiplyScalar(HEAD_SCALE).add(headPivot);
  }
}
function posedRaw(v, world, out, outNormal) {
  if (v.bone) {
    const m = new THREE.Matrix4().multiplyMatrices(world.get(v.bone), v.local);
    out.copy(v.pos).applyMatrix4(m);
    outNormal.copy(v.nor).transformDirection(m);
    return;
  }
  out.set(0, 0, 0);
  outNormal.set(0, 0, 0);
  const tmp = new THREE.Vector3();
  const skinM = new THREE.Matrix4();
  const ibm = new THREE.Matrix4();
  for (let k = 0; k < 4; k++) {
    const w = v.weights[k];
    if (w === 0) continue;
    const j = v.joints[k];
    ibm.fromArray(inverseBind, j * 16);
    skinM.multiplyMatrices(world.get(joints[j]), ibm);
    out.add(tmp.copy(v.pos).applyMatrix4(skinM).multiplyScalar(w));
    outNormal.add(tmp.copy(v.nor).transformDirection(skinM).multiplyScalar(w));
  }
  outNormal.normalize();
}

/* ---------------------------- Tête ---------------------------- */

// Les sommets de peau au-dessus du cou (pose de liaison) forment la tête : ils seront réduits avec le casque.
for (const v of parts.knight.verts) {
  if (v.material !== "Skin") continue;
  const q = new THREE.Vector3();
  posedRaw(v, restWorld, q, new THREE.Vector3());
  v.head = q.y > 3.95;
}

/* ---------------------------- Tabard généré ---------------------------- */

let tabardSilhouette = null;
{
  // Silhouette du buste mesurée sur le chevalier lui-même (pose de liaison), tranche par tranche.
  const rest = parts.knight.verts.map((v) => {
    const p = new THREE.Vector3();
    posedVertex(v, restWorld, p, new THREE.Vector3());
    return p;
  });
  const top = 3.55;
  const bottom = ARCHER ? 1.7 : 1.15;
  const rows = 7;
  const half = 0.5;
  const cols = 4;
  const front = [];
  const back = [];
  for (let r = 0; r <= rows; r++) {
    const y = top + ((bottom - top) * r) / rows;
    let zf = -Infinity;
    let zb = Infinity;
    for (const p of rest) {
      if (Math.abs(p.y - y) < 0.2 && Math.abs(p.x) < half) {
        zf = Math.max(zf, p.z);
        zb = Math.min(zb, p.z);
      }
    }
    front.push(zf + 0.04);
    back.push(zb - 0.04);
  }
  const smooth = (arr, f) => arr.map((v, i) => f(arr.slice(Math.max(0, i - 1), i + 2)));
  const frontZ = smooth(front, (a) => Math.max(...a));
  const backZ = smooth(back, (a) => Math.min(...a));
  tabardSilhouette = { frontZ, backZ, top, bottom, rows };
  const part = (parts.tabard = { verts: [], tris: [] });
  const nearest = (p) => {
    let best = 0;
    let bd = Infinity;
    rest.forEach((q, i) => {
      const d = q.distanceToSquared(p);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return parts.knight.verts[best];
  };
  for (const side of [1, -1]) {
    const base = part.verts.length;
    for (let r = 0; r <= rows; r++) {
      const y = top + ((bottom - top) * r) / rows;
      const z = side > 0 ? frontZ[r] : backZ[r];
      // L'ourlet s'évase un peu.
      const flare = 1 + 0.1 * (r / rows);
      for (let c = 0; c <= cols; c++) {
        const x = (-half + (2 * half * c) / cols) * flare;
        const p = new THREE.Vector3(x, y, z);
        const src = nearest(p);
        // Le maillage d'origine est en Z haut et à l'échelle 1/100 : on remonte au repère local en inversant la matrice de peau au repos.
        const blend = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        const skinM = new THREE.Matrix4();
        const ibm = new THREE.Matrix4();
        src.weights.forEach((w, k) => {
          if (!w) return;
          ibm.fromArray(inverseBind, src.joints[k] * 16);
          skinM.multiplyMatrices(restWorld.get(joints[src.joints[k]]), ibm);
          blend.elements.forEach((_, e) => (blend.elements[e] += skinM.elements[e] * w));
        });
        part.verts.push({
          pos: p.clone().applyMatrix4(blend.invert()),
          nor: new THREE.Vector3(0, 0, side).transformDirection(blend),
          joints: src.joints,
          weights: src.weights,
          bone: null,
          material: "Tabard",
          factor: [1, 1, 1, 1],
          part: "tabard",
          shade: 1 - 0.35 * (r / rows),
        });
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = base + r * (cols + 1) + c;
        const b = a + 1;
        const d = a + cols + 1;
        const e = d + 1;
        if (side > 0) part.tris.push(a, d, b, b, d, e);
        else part.tris.push(a, b, d, b, e, d);
      }
    }
  }
}

/* ---------------------------- Ceinture générée ---------------------------- */

{
  // Anneau fin autour de la taille, juste au-dessus du tabard : couleur secondaire de la Maison.
  const rest = parts.knight.verts.map((v) => {
    const p = new THREE.Vector3();
    posedVertex(v, restWorld, p, new THREE.Vector3());
    return p;
  });
  const yMid = Number(process.env.BELT_Y ?? 2.4);
  const height = Number(process.env.BELT_H ?? 0.15);
  const slice = rest.filter((p) => Math.abs(p.y - yMid) < 0.12 && Math.abs(p.x) < 0.75);
  // La ceinture passe juste devant et derrière le tabard (même silhouette, un peu plus large).
  const at = (arr) => {
    const t = ((tabardSilhouette.top - yMid) / (tabardSilhouette.top - tabardSilhouette.bottom)) * tabardSilhouette.rows;
    const i = Math.min(tabardSilhouette.rows - 1, Math.max(0, Math.floor(t)));
    return arr[i] + (arr[i + 1] - arr[i]) * (t - i);
  };
  const zf = Math.max(at(tabardSilhouette.frontZ), Math.max(...slice.map((p) => p.z))) + 0.05;
  const zb = Math.min(at(tabardSilhouette.backZ), Math.min(...slice.map((p) => p.z))) - 0.05;
  const xr = Math.max(0.56, Math.max(...slice.map((p) => Math.abs(p.x)))) + 0.05;
  const cz = (zf + zb) / 2;
  const rz = (zf - zb) / 2;
  const segments = 16;
  const part = (parts.belt = { verts: [], tris: [] });
  const skinM = new THREE.Matrix4();
  const ibm = new THREE.Matrix4();
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.sin(a) * xr, 0, Math.cos(a) * rz);
    const normal = new THREE.Vector3(Math.sin(a) / xr, 0, Math.cos(a) / rz).normalize();
    for (const y of [yMid + height / 2, yMid - height / 2]) {
      const p = new THREE.Vector3(dir.x, y, cz + dir.z);
      let best = 0;
      let bd = Infinity;
      rest.forEach((q, i) => {
        const d = q.distanceToSquared(p);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      const src = parts.knight.verts[best];
      const blend = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      src.weights.forEach((w, k) => {
        if (!w) return;
        ibm.fromArray(inverseBind, src.joints[k] * 16);
        skinM.multiplyMatrices(restWorld.get(joints[src.joints[k]]), ibm);
        blend.elements.forEach((_, e) => (blend.elements[e] += skinM.elements[e] * w));
      });
      part.verts.push({ pos: p.clone().applyMatrix4(blend.invert()), nor: normal.clone().transformDirection(blend), joints: src.joints, weights: src.weights, bone: null, material: "Belt", factor: [1, 1, 1, 1], part: "belt", shade: 0.9 });
    }
  }
  for (let s = 0; s < segments; s++) {
    const a = s * 2;
    const b = ((s + 1) % segments) * 2;
    part.tris.push(a, a + 1, b, b, a + 1, b + 1);
  }
}

/* ---------------------------- Fente de visière ---------------------------- */

if (!ARCHER) {
  // Le casque est un dôme fermé : une bande sombre sur le devant (+z) figure la fente des yeux.
  const q = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const pts = parts.helmet.verts.map((v) => {
    posedRaw(v, restWorld, q, nrm);
    return q.clone();
  });
  const ye = Number(process.env.VISOR_Y ?? 4.8);
  const cz = Number(process.env.VISOR_CZ ?? -0.09);
  const halfH = Number(process.env.VISOR_H ?? 0.06);
  const arc = 58 * DEG;
  const steps = 10;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3));
  geometry.setIndex(parts.helmet.tris);
  const helmetMesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  helmetMesh.updateMatrixWorld(true);
  const caster = new THREE.Raycaster();
  const radiusAt = (theta, y) => {
    caster.set(new THREE.Vector3(Math.sin(theta) * 3, y, cz + Math.cos(theta) * 3), new THREE.Vector3(-Math.sin(theta), 0, -Math.cos(theta)));
    const hit = caster.intersectObject(helmetMesh)[0];
    return hit ? 3 - hit.distance : 0;
  };
  const bone = boneNode("Head");
  const local = new THREE.Matrix4().copy(restWorld.get(bone)).invert();
  const part = (parts.visor = { verts: [], tris: [] });
  for (let s = 0; s <= steps; s++) {
    const theta = -arc + (2 * arc * s) / steps;
    for (const y of [ye + halfH, ye - halfH]) {
      const r = radiusAt(theta, y) + 0.012;
      if (r < 0.2) throw new Error(`visière : le casque est ouvert à ${(theta / DEG).toFixed(0)}° (y ${y})`);
      part.verts.push({ pos: new THREE.Vector3(Math.sin(theta) * r, y, cz + Math.cos(theta) * r), nor: new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta)), bone, local, material: "Visor", factor: [0, 0, 0, 1], part: "helmet" });
    }
  }
  for (let s = 0; s < steps; s++) {
    const a = s * 2;
    part.tris.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  console.log(`visière : rayon centre ${radiusAt(0, ye).toFixed(2)}`);
}

/* ---------------------------- Carquois généré ---------------------------- */

if (ARCHER) {
  // Carquois de cuir en biais dans le dos, flèches empennées à la couleur secondaire. Pièce rigide posée sur le torse.
  const bone = boneNode("Torso");
  const local = new THREE.Matrix4().copy(restWorld.get(bone)).invert();
  const part = (parts.quiver = { verts: [], tris: [] });
  const quiverBase = new THREE.Vector3(0.3, 2.55, -0.82);
  const quiverTop = new THREE.Vector3(0.62, 4.1, -0.96);
  const axis = quiverTop.clone().sub(quiverBase);
  const length = axis.length();
  axis.normalize();
  const sideA = new THREE.Vector3(0, 0, 1).cross(axis).normalize();
  const sideB = axis.clone().cross(sideA).normalize();

  const push = (pos, nor, material, shade = 1) => {
    part.verts.push({ pos: pos.clone(), nor: nor.clone().normalize(), bone, local, material, factor: [1, 1, 1, 1], part: "quiver", shade });
    return part.verts.length - 1;
  };
  /** Triangle orienté vers `outward` (on inverse l'ordre au besoin). */
  const tri = (a, b, c, outward) => {
    const pa = part.verts[a].pos;
    const normal = part.verts[b].pos.clone().sub(pa).cross(part.verts[c].pos.clone().sub(pa));
    if (normal.dot(outward) >= 0) part.tris.push(a, b, c);
    else part.tris.push(a, c, b);
  };

  // Tube : 8 pans, évasé vers l'ouverture.
  const sides = 8;
  const rBottom = 0.15;
  const rTop = 0.22;
  const ring = (t, r, material) =>
    Array.from({ length: sides }, (_, s) => {
      const angle = (s / sides) * Math.PI * 2;
      const radial = sideA.clone().multiplyScalar(Math.cos(angle)).add(sideB.clone().multiplyScalar(Math.sin(angle)));
      return { radial, index: push(quiverBase.clone().add(axis.clone().multiplyScalar(t * length)).add(radial.clone().multiplyScalar(r)), radial, material) };
    });
  const bottom = ring(0, rBottom, "Leather");
  const top = ring(1, rTop, "Leather");
  for (let s = 0; s < sides; s++) {
    const n = (s + 1) % sides;
    tri(bottom[s].index, top[s].index, bottom[n].index, bottom[s].radial);
    tri(bottom[n].index, top[s].index, top[n].index, bottom[s].radial);
  }
  // Fond et intérieur sombre (vu de l'ouverture).
  const floor = push(quiverBase, axis.clone().negate(), "Leather");
  for (let s = 0; s < sides; s++) tri(floor, bottom[s].index, bottom[(s + 1) % sides].index, axis.clone().negate());
  const inner = ring(0.97, rTop - 0.015, "Inside");
  const innerCenter = push(quiverBase.clone().add(axis.clone().multiplyScalar(0.97 * length)), axis, "Inside");
  for (let s = 0; s < sides; s++) tri(innerCenter, inner[s].index, inner[(s + 1) % sides].index, axis);
  // Bague de cuir plus claire au bord de l'ouverture : donne du volume.
  const rimTop = ring(1.0, rTop + 0.02, "Leather");
  const rimLow = ring(0.9, rTop + 0.02, "Leather");
  for (let s = 0; s < sides; s++) {
    const n = (s + 1) % sides;
    tri(rimLow[s].index, rimTop[s].index, rimLow[n].index, rimLow[s].radial);
    tri(rimLow[n].index, rimTop[s].index, rimTop[n].index, rimLow[s].radial);
  }

  // Flèches : fût fin à quatre pans + deux plumes croisées.
  const arrows = [
    { offset: [0.07, 0.03], tilt: [0.1, 0.05], up: 1.05 },
    { offset: [-0.06, 0.05], tilt: [-0.12, 0.02], up: 0.9 },
    { offset: [0.0, -0.08], tilt: [0.02, -0.12], up: 1.2 },
    { offset: [-0.09, -0.04], tilt: [-0.2, -0.08], up: 0.8 },
  ];
  for (const arrow of arrows) {
    const mouth = quiverBase.clone().add(axis.clone().multiplyScalar(length)).add(sideA.clone().multiplyScalar(arrow.offset[0])).add(sideB.clone().multiplyScalar(arrow.offset[1]));
    const direction = axis.clone().add(sideA.clone().multiplyScalar(arrow.tilt[0])).add(sideB.clone().multiplyScalar(arrow.tilt[1])).normalize();
    const lowEnd = mouth.clone().add(direction.clone().multiplyScalar(-0.3));
    const highEnd = mouth.clone().add(direction.clone().multiplyScalar(arrow.up));
    const u1 = new THREE.Vector3(0, 0, 1).cross(direction).normalize();
    const u2 = direction.clone().cross(u1).normalize();
    const radius = 0.022;
    const corners = [u1, u2, u1.clone().negate(), u2.clone().negate()];
    const lowRing = corners.map((c) => push(lowEnd.clone().add(c.clone().multiplyScalar(radius)), c, "Shaft"));
    const highRing = corners.map((c) => push(highEnd.clone().add(c.clone().multiplyScalar(radius)), c, "Shaft"));
    for (let s = 0; s < 4; s++) {
      const n = (s + 1) % 4;
      tri(lowRing[s], highRing[s], lowRing[n], corners[s]);
      tri(lowRing[n], highRing[s], highRing[n], corners[s]);
    }
    const cap = push(highEnd, direction, "Shaft");
    for (let s = 0; s < 4; s++) tri(cap, highRing[s], highRing[(s + 1) % 4], direction);
    // Plumes : deux plans croisés vers le haut de la flèche.
    for (const blade of [u1, u2]) {
      const feather = 0.4;
      const wide = 0.07;
      const a = push(highEnd.clone().add(blade.clone().multiplyScalar(wide)), blade.clone().cross(direction), "Fletch");
      const b = push(highEnd.clone().add(direction.clone().multiplyScalar(-feather)).add(blade.clone().multiplyScalar(wide)), blade.clone().cross(direction), "Fletch");
      const c = push(highEnd.clone().add(blade.clone().multiplyScalar(-wide)), blade.clone().cross(direction), "Fletch");
      const d = push(highEnd.clone().add(direction.clone().multiplyScalar(-feather)).add(blade.clone().multiplyScalar(-wide)), blade.clone().cross(direction), "Fletch");
      const facing = blade.clone().cross(direction);
      tri(a, b, c, facing);
      tri(c, b, d, facing);
      tri(a, b, c, facing.clone().negate());
      tri(c, b, d, facing.clone().negate());
    }
  }
}

/* ---------------------------- Soudure des sommets dupliqués ---------------------------- */

// Les sources sont ombrées à plat : chaque facette duplique ses sommets. On refusionne ceux qui partagent position,
// matériau et normales proches (moins de ~40°) : la surface reste facettée aux vraies arêtes, mais coûte 2 à 3 fois moins de sommets.
const SMOOTH_DOT = Math.cos(40 * DEG);
for (const part of Object.values(parts)) {
  const clusters = new Map();
  const remap = new Array(part.verts.length);
  const kept = [];
  part.verts.forEach((v, i) => {
    const key = `${Math.round(v.pos.x * 1e7)},${Math.round(v.pos.y * 1e7)},${Math.round(v.pos.z * 1e7)},${v.material}`;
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
  const tris = part.tris.map((i) => remap[i]).filter((_, k, all) => true);
  // Triangles dégénérés après fusion : on les retire.
  const clean = [];
  for (let k = 0; k < tris.length; k += 3) if (tris[k] !== tris[k + 1] && tris[k + 1] !== tris[k + 2] && tris[k] !== tris[k + 2]) clean.push(tris[k], tris[k + 1], tris[k + 2]);
  console.log(`soudure ${part.verts.length} -> ${kept.length} sommets`);
  part.verts = kept;
  part.tris = clean;
}

/* ---------------------------- Échelle, simplification, assemblage ---------------------------- */

let minY = Infinity;
let maxY = -Infinity;
{
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const part of Object.values(parts)) {
    for (const v of part.verts) {
      posedVertex(v, restWorld, p, n);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
}
// Les archers gardent l'échelle du fantassin (même corps), pas la hauteur de leur capuche.
const SCALE = ARCHER ? 0.333 : HEIGHT / (maxY - minY);
console.log(`Hauteur d'origine ${(maxY - minY).toFixed(2)} -> échelle ${SCALE.toFixed(3)}`);

const verts = [];
const tris = [];
for (const [name, part] of Object.entries(parts)) {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const rest = new Float32Array(part.verts.length * 3);
  const attrs = new Float32Array(part.verts.length * 3);
  part.verts.forEach((v, i) => {
    posedVertex(v, restWorld, p, n);
    rest.set([p.x * SCALE, (p.y - minY) * SCALE, p.z * SCALE], i * 3);
    attrs.set([v.nor.x, v.nor.y, v.nor.z], i * 3);
  });
  let indices = new Uint32Array(part.tris);
  const budget = TRIANGLES[name];
  if (budget && indices.length / 3 > budget) {
    // Les sources sont ombrées à plat (sommets dupliqués) : on soude les positions pour que les arêtes puissent s'effondrer.
    const remap = MeshoptSimplifier.generatePositionRemap(rest, 3);
    const welded = indices.map((i) => remap[i]);
    [indices] = MeshoptSimplifier.simplify(welded, rest, 3, budget * 3, 0.2, ["Permissive"]);
  }
  // Ne garder que les sommets utilisés.
  const used = new Map();
  const base = verts.length;
  for (const i of indices) {
    if (!used.has(i)) {
      used.set(i, verts.length);
      const v = part.verts[i];
      // Couleur : la hauteur du sommet au repos décide des avant-bras (cuir) et du visage.
      verts.push({ ...v, style: styleOf(v.part, v.material, v.factor, rest[i * 3 + 1] / SCALE + minY) });
    }
    tris.push(used.get(i));
  }
  console.log(`${name.padEnd(7)} ${part.verts.length} -> ${verts.length - base} sommets, ${indices.length / 3} triangles`);
}
console.log(`Total : ${verts.length} sommets, ${tris.length / 3} triangles`);
if (verts.length > 4096) throw new Error("Trop de sommets pour une texture de 4096 de large");

/* ---------------------------- Cuisson des clips ---------------------------- */

const animations = root.listAnimations();
const clipInfo = [];
const frames = [];
const bounds = new THREE.Box3();
const p = new THREE.Vector3();
const n = new THREE.Vector3();
/* ---------------------------- Tir à l'arc (cinématique inverse à deux os) ---------------------------- */

const armChain = (side) => ({
  upper: boneNode(`UpperArm.${side}`),
  lower: boneNode(`LowerArm.${side}`),
  palm: boneNode(`Palm.${side}`),
});
const bind = {};
for (const side of ["L", "R"]) {
  const chain = armChain(side);
  const pos = (node) => new THREE.Vector3().setFromMatrixPosition(restWorld.get(node));
  const rot = (node) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(restWorld.get(node)));
  bind[side] = {
    ...chain,
    pU: pos(chain.upper),
    pL: pos(chain.lower),
    pP: pos(chain.palm),
    qU: rot(chain.upper),
    qL: rot(chain.lower),
    qP: rot(chain.palm),
  };
  bind[side].l1 = bind[side].pU.distanceTo(bind[side].pL);
  bind[side].l2 = bind[side].pL.distanceTo(bind[side].pP);
}
const smooth01 = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const worldQuat = (m) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m));
const aim = (from, to) => new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());

/** Place le bras : le poignet vise `target`, le coude part vers `pole`. `palmWorld` impose l'orientation de la main (sinon elle suit l'avant-bras). */
function solveArm(side, local, world, target, pole, palmWorld = null) {
  const b = bind[side];
  const pU = new THREE.Vector3().setFromMatrixPosition(world.get(b.upper));
  const toTarget = target.clone().sub(pU);
  const d = Math.min(toTarget.length(), (b.l1 + b.l2) * 0.995);
  const dir = toTarget.normalize();
  const a = (b.l1 * b.l1 - b.l2 * b.l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, b.l1 * b.l1 - a * a));
  const side2 = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  const elbow = pU.clone().add(dir.clone().multiplyScalar(a)).add(side2.multiplyScalar(h));
  const wrist = pU.clone().add(dir.clone().multiplyScalar(d));

  const parentOfUpper = parentOf.get(b.upper);
  const qParent = worldQuat(world.get(parentOfUpper));
  const qUpper = aim(b.pL.clone().sub(b.pU), elbow.clone().sub(pU)).multiply(b.qU);
  const qLower = aim(b.pP.clone().sub(b.pL), wrist.clone().sub(elbow)).multiply(b.qL);
  const qPalm = palmWorld ?? qLower.clone();
  const toLocal = (qWorld, qParentWorld) => qParentWorld.clone().invert().multiply(qWorld);
  const set = (node, q) => (local.get(node).r = [q.x, q.y, q.z, q.w]);
  set(b.upper, toLocal(qUpper, qParent));
  set(b.lower, toLocal(qLower, qUpper));
  set(b.palm, toLocal(qPalm, qLower));
}

/**
 * Cycle de tir de 0 à 1 : lever l'arc, bander, tenir, lâcher, rabaisser. Le bras de l'arc reste tendu vers l'avant (+z),
 * la main de corde va de l'arc jusqu'au menton ; la main de l'arc garde l'orientation de repos pour que l'arc reste vertical.
 */
function shootPose(u) {
  return (local, world) => {
    const shoulderL = new THREE.Vector3().setFromMatrixPosition(world.get(bind.L.upper));
    const shoulderR = new THREE.Vector3().setFromMatrixPosition(world.get(bind.R.upper));
    const restL = new THREE.Vector3().setFromMatrixPosition(world.get(bind.L.palm));
    const restR = new THREE.Vector3().setFromMatrixPosition(world.get(bind.R.palm));
    const reach = bind.L.l1 + bind.L.l2;
    const aimL = new THREE.Vector3(shoulderL.x * 0.45, shoulderL.y - 0.05, shoulderL.z + reach * 0.96);
    const nock = aimL.clone().add(new THREE.Vector3(-0.05, -0.05, -0.5));
    const anchor = new THREE.Vector3(shoulderR.x * 0.45, shoulderR.y + 0.5, shoulderR.z + 0.75);
    const release = anchor.clone().add(new THREE.Vector3(-0.55, 0.0, -0.45));
    let l = 0; // 0 = repos, 1 = bras de l'arc levé
    let pull = 0; // 0 = main de corde à l'encoche, 1 = au menton
    let snap = 0;
    if (u < 0.12) l = smooth01(u / 0.12);
    else if (u < 0.82) l = 1;
    else if (u < 0.84) l = 1;
    else l = 1 - smooth01((u - 0.88) / 0.12);
    if (u < 0.12) pull = 0;
    else if (u < 0.62) pull = smooth01((u - 0.12) / 0.5);
    else if (u < 0.8) pull = 1;
    else if (u < 0.84) snap = (u - 0.8) / 0.04;
    const stringHand = (() => {
      if (u < 0.12) return restR.clone().lerp(nock, smooth01(u / 0.12));
      if (u < 0.8) return nock.clone().lerp(anchor, pull);
      if (u < 0.84) return anchor.clone().lerp(release, smooth01(snap));
      if (u < 0.88) return release.clone();
      return release.clone().lerp(restR, smooth01((u - 0.88) / 0.12));
    })();
    const bowHand = restL.clone().lerp(aimL, l);
    // Léger recul de la main de l'arc au lâcher.
    if (u >= 0.82 && u < 0.9) bowHand.z -= 0.12 * Math.sin(((u - 0.82) / 0.08) * Math.PI);
    solveArm("L", local, world, bowHand, new THREE.Vector3(0.4, -1, 0), bind.L.qP);
    solveArm("R", local, world, stringHand, new THREE.Vector3(-1, 0.15, -0.55));
  };
}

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
    const world = worldMatrices(animation, (f / count) * duration, clip.shoot ? shootPose(f / count) : null);
    const positions = new Float32Array(verts.length * 3);
    const normals = new Float32Array(verts.length * 3);
    verts.forEach((v, i) => {
      posedVertex(v, world, p, n);
      p.multiplyScalar(SCALE);
      p.y -= minY * SCALE;
      positions.set([p.x, p.y, p.z], i * 3);
      normals.set([n.x, n.y, n.z], i * 3);
      bounds.expandByPoint(p);
    });
    frames.push({ positions, normals });
  }
}
const totalFrames = frames.length;
// Le clip « unused » n'existe que pour garder la numérotation du shader : il ne coûte que 2 images.
console.log(`Clips : ${clipInfo.map((c) => `${c.name}=${c.frames}`).join(" ")} · ${totalFrames} images · boîte ${bounds.min.toArray().map((x) => x.toFixed(2))} -> ${bounds.max.toArray().map((x) => x.toFixed(2))}`);

/* ---------------------------- Écriture ---------------------------- */

const size = bounds.getSize(new THREE.Vector3());
const quant = (v, axis) => Math.max(0, Math.min(65535, Math.round(((v - bounds.min[axis]) / size[axis]) * 65535)));
/** Normale octaédrale sur 2×8 bits. */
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
  if (v.part === "tabard" || v.part === "belt") {
    // Tabard (masque 1) et ceinture (masque 2) : niveau de gris = relief ; la couleur de Maison est multipliée par ce gris dans le shader.
    const g = byte(lin2srgb(v.shade));
    colors.set([g, g, g, v.part === "belt" ? 2 : 1], i * 4);
    return;
  }
  const { rgb, mask } = v.style;
  colors[i * 4] = byte(lin2srgb(rgb[0]));
  colors[i * 4 + 1] = byte(lin2srgb(rgb[1]));
  colors[i * 4 + 2] = byte(lin2srgb(rgb[2]));
  colors[i * 4 + 3] = mask;
});

const vat = new Uint16Array(totalFrames * verts.length * 4);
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
writeFileSync(path.join(OUTPUT, `${UNIT}.bin`), Buffer.concat(pieces));
writeFileSync(
  path.join(OUTPUT, `${UNIT}.json`),
  JSON.stringify({
    vertices: verts.length,
    indices: indices.length,
    frames: totalFrames,
    clips: clipInfo,
    height: HEIGHT,
    boundsMin: bounds.min.toArray(),
    boundsSize: size.toArray(),
    layout,
  }),
);
console.log(`Écrit ${UNIT}.bin (${(offset / 1024).toFixed(0)} Ko)`);



































