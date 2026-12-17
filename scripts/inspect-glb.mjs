// Affiche la structure d'un GLB : nœuds (avec transformations), maillages, matériaux, animations.
// Usage : node scripts/inspect-glb.mjs fichier.glb [profondeur]
import { NodeIO } from "@gltf-transform/core";

const file = process.argv[2];
const maxDepth = Number(process.argv[3] ?? 3);
const doc = await new NodeIO().read(file);
const root = doc.getRoot();
const f = (v) => v.map((x) => x.toFixed(3)).join(",");
console.log("Matériaux:", root.listMaterials().map((m) => `${m.getName()} ${f(m.getBaseColorFactor())} tex=${!!m.getBaseColorTexture()}`));
for (const mesh of root.listMeshes()) {
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute("POSITION");
    console.log(`Mesh ${mesh.getName()} sommets=${pos.getCount()} tris=${(p.getIndices()?.getCount() ?? 0) / 3} mat=${p.getMaterial()?.getName()} attrs=${p.listSemantics()} min=${f(pos.getMin([]))} max=${f(pos.getMax([]))}`);
  }
}
console.log("Skins:", root.listSkins().map((s) => `${s.getName()} joints=${s.listJoints().length}`));
function walk(n, d) {
  console.log(`${"  ".repeat(d)}${n.getName()} t=${f(n.getTranslation())} s=${f(n.getScale())}${n.getMesh() ? " [mesh " + n.getMesh().getName() + "]" : ""}${n.getSkin() ? " [skin]" : ""}`);
  if (d < maxDepth) n.listChildren().forEach((c) => walk(c, d + 1));
}
root.listScenes()[0].listChildren().forEach((n) => walk(n, 0));
console.log("Animations:");
for (const a of root.listAnimations()) {
  let maxT = 0;
  for (const s of a.listSamplers()) maxT = Math.max(maxT, s.getInput().getMax([])[0]);
  console.log(`  ${a.getName()} ${maxT.toFixed(2)}s channels=${a.listChannels().length}`);
}
