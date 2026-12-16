// Prépare trois sapins CC0 (Quaternius, Ultimate Nature Pack) pour les forêts instanciées.
// Usage : node scripts/build-trees.mjs
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "art", "source", "trees");
const OUTPUT = path.join(ROOT, "apps", "web", "public", "models", "trees");
/** Le GLB d'origine est à l'échelle 0,01, compensée par un nœud à ×100. ×4 l'amène à la taille des anciens sapins. */
const BAKED_SCALE = 400;
const FILES = ["PineTree_1.glb", "PineTree_2.glb", "PineTree_3.glb"];
const UNUSED = 0xffffffff;

function simplifyPrimitive(prim) {
  const position = prim.getAttribute("POSITION");
  const normal = prim.getAttribute("NORMAL");
  const srcIndex = prim.getIndices();
  if (!srcIndex) return;
  const srcPos = new Float32Array(position.getArray());
  for (let i = 0; i < srcPos.length; i++) srcPos[i] *= BAKED_SCALE;
  const srcNor = normal ? new Float32Array(normal.getArray()) : null;
  const indices = new Uint32Array(srcIndex.getArray());
  const foliage = prim.getMaterial()?.getName() !== "Wood";
  const target = Math.max(36, Math.floor((indices.length * (foliage ? 0.24 : 0.6)) / 3) * 3);
  const [compactIndices] = MeshoptSimplifier.simplify(indices, srcPos, 3, target, 0.05, ["Permissive"]);
  const [remap, unique] = MeshoptSimplifier.compactMesh(compactIndices);
  const nextPos = new Float32Array(unique * 3);
  const nextNor = srcNor ? new Float32Array(unique * 3) : null;
  const written = new Uint8Array(unique);
  for (let old = 0; old < remap.length; old++) {
    const neu = remap[old];
    if (neu === UNUSED || written[neu]) continue;
    written[neu] = 1;
    nextPos.set(srcPos.subarray(old * 3, old * 3 + 3), neu * 3);
    nextNor?.set(srcNor.subarray(old * 3, old * 3 + 3), neu * 3);
  }
  position.setArray(nextPos);
  normal?.setArray(nextNor);
  srcIndex.setArray(new Uint16Array(compactIndices));
}

await MeshoptSimplifier.ready;
const io = new NodeIO();
mkdirSync(OUTPUT, { recursive: true });

for (let i = 0; i < FILES.length; i++) {
  const doc = await io.read(path.join(SOURCE, FILES[i]));
  for (const node of doc.getRoot().listNodes()) node.setScale([1, 1, 1]);
  for (const material of doc.getRoot().listMaterials()) {
    const color = material.getName() === "Wood" ? [0.36, 0.24, 0.15, 1] : [0.17, 0.32, 0.15, 1];
    material.setBaseColorFactor(color).setMetallicFactor(0).setRoughnessFactor(0.92);
  }
  let verts = 0;
  let top = -Infinity;
  let bottom = Infinity;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      simplifyPrimitive(prim);
      const position = prim.getAttribute("POSITION");
      verts += position.getCount();
      top = Math.max(top, position.getMax([])[1]);
      bottom = Math.min(bottom, position.getMin([])[1]);
    }
  }
  doc.getRoot().listScenes()[0].listChildren()[0]?.setName(`pine-${i}`);
  await io.write(path.join(OUTPUT, `pine-${i}.glb`), doc);
  console.log(`pine-${i}.glb  ${verts} sommets  hauteur ${(top - bottom).toFixed(1)} m`);
}
