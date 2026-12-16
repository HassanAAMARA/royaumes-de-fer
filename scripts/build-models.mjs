// Construit les modèles animés du jeu à partir des sources Mixamo (FBX) rangées dans art/source.
// Usage : node scripts/build-models.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { mergeDocuments, meshopt, prune, resample, textureCompress, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "art", "source");
const OUTPUT = path.join(ROOT, "apps", "web", "public", "models");
const FBX2GLTF = path.join(ROOT, "node_modules", "fbx2gltf", "bin", process.platform === "win32" ? "Windows_NT" : process.platform === "darwin" ? "Darwin" : "Linux", process.platform === "win32" ? "FBX2glTF.exe" : "FBX2glTF");
const TEXTURE_SIZE = 1024;

/**
 * Chaque modèle : un FBX avec maillage, une carte spéculaire facultative (masque de métal),
 * et des clips nommés pris dans le dossier anims. `loop` retire la dérive du bassin pour que la
 * boucle reste sur place ; les clips non bouclés gardent leur forme mais sans avancer non plus.
 */
const MODELS = [
  {
    name: "lord",
    model: "lord/paladin.fbx",
    specular: "lord/paladin.fbm/Paladin_specular.png",
    diffuse: "lord/paladin.fbm/Paladin_diffuse.png",
    /** Le tabard bleu nuit : bleu nettement au-dessus du rouge et du vert. */
    cloth: { ratio: 1.2, softness: 0.35 },
    clips: {
      idle: "Sword And Shield Idle",
      walk: "Sword And Shield Walk",
      run: "Sword And Shield Run",
      attack: "Standing Melee Attack Downward",
      stab: "Double Dagger Stab",
      leap: "Great Sword Jump Attack",
      block: "Sword And Shield Block",
      parry: "Standing Block React Large",
      dodge: "Sword And Shield Jump",
      hit: "Head Hit",
      death: "Sword And Shield Death",
    },
  },
  {
    // Corps des Seigneurs IA.
    name: "warrok",
    model: "wildling/warrok.fbx",
    clips: {
      idle: "Mutant Idle",
      walk: "Mutant Walking",
      run: "Mutant Run",
      attack: "Mutant Swiping",
      death: "Mutant Dying",
    },
  },
];

function convert(fbx, out) {
  execFileSync(FBX2GLTF, ["--binary", "--input", fbx, "--output", out], { stdio: "pipe" });
  return `${out}.glb`;
}

/** Avance du bassin avant correction : vitesse au sol du clip, utile si « In Place » n'était pas coché. */
function rootTravel(animation) {
  for (const channel of animation.listChannels()) {
    if (channel.getTargetPath() !== "translation" || !/Hips$/.test(channel.getTargetNode()?.getName() ?? "")) continue;
    const sampler = channel.getSampler();
    const times = sampler.getInput().getArray();
    const values = sampler.getOutput().getArray();
    const last = times.length - 1;
    const duration = times[last] - times[0];
    if (duration <= 0) return null;
    const dx = values[last * 3] - values[0];
    const dz = values[last * 3 + 2] - values[2];
    return { duration, speed: Math.hypot(dx, dz) / duration };
  }
  return null;
}

/**
 * Instant où le bras droit tourne le plus vite : l'impact d'une frappe. Sert à caler la vitesse
 * des clips d'attaque sur le temps d'armé de la simulation (voir LordModel.tsx).
 */
function swingPeak(animation) {
  const channels = animation
    .listChannels()
    .filter((c) => c.getTargetPath() === "rotation" && /Right(Arm|ForeArm|Hand)$/.test(c.getTargetNode()?.getName() ?? ""));
  if (channels.length === 0) return null;
  const times = channels[0].getSampler().getInput().getArray();
  let best = { time: 0, speed: 0 };
  for (let i = 1; i < times.length; i++) {
    let speed = 0;
    for (const channel of channels) {
      const q = channel.getSampler().getOutput().getArray();
      if (q.length < (i + 1) * 4) continue;
      const dot = Math.abs(q[i * 4] * q[i * 4 - 4] + q[i * 4 + 1] * q[i * 4 - 3] + q[i * 4 + 2] * q[i * 4 - 2] + q[i * 4 + 3] * q[i * 4 - 1]);
      speed += (2 * Math.acos(Math.min(1, dot))) / (times[i] - times[i - 1]);
    }
    if (speed > best.speed) best = { time: (times[i] + times[i - 1]) / 2 - times[0], speed };
  }
  return { ...best, duration: times[times.length - 1] - times[0] };
}

/** Retire l'avance du bassin (Mixamo « In Place ») en gardant le balancement latéral et vertical. */
function stripRootMotion(animation) {
  for (const channel of animation.listChannels()) {
    if (channel.getTargetPath() !== "translation" || !/Hips$/.test(channel.getTargetNode()?.getName() ?? "")) continue;
    const sampler = channel.getSampler();
    const times = sampler.getInput().getArray();
    const output = sampler.getOutput();
    const values = output.getArray().slice();
    const last = times.length - 1;
    const span = times[last] - times[0] || 1;
    for (const axis of [0, 2]) {
      const start = values[axis];
      const drift = values[last * 3 + axis] - start;
      for (let i = 0; i <= last; i++) values[i * 3 + axis] -= drift * ((times[i] - times[0]) / span);
    }
    output.setArray(values);
  }
}

/**
 * Masque de métal Mixamo → texture glTF métal/rugosité (G = rugosité, B = métal).
 * Le canal R, ignoré par three.js, porte le masque de tissu teint aux couleurs de la Maison.
 */
async function metalRoughnessFromSpecular(specularFile, diffuseFile, cloth) {
  const read = (file, grey) => {
    const image = sharp(file).resize(TEXTURE_SIZE, TEXTURE_SIZE).removeAlpha();
    return (grey ? image.greyscale() : image).raw().toBuffer();
  };
  const specular = await read(specularFile, true);
  const diffuse = diffuseFile ? await read(diffuseFile, false) : null;
  const pixels = TEXTURE_SIZE * TEXTURE_SIZE;
  const out = Buffer.alloc(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    const s = specular[i] / 255;
    let mask = 0;
    if (diffuse && cloth) {
      const [r, g, b] = [diffuse[i * 3], diffuse[i * 3 + 1], diffuse[i * 3 + 2]];
      const ratio = b / (Math.max(r, g) + 4);
      mask = Math.min(1, Math.max(0, (ratio - cloth.ratio) / cloth.softness)) * (b > 14 && s < 0.35 ? 1 : 0);
    }
    out[i * 3] = Math.round(mask * 255);
    out[i * 3 + 1] = Math.round((0.88 - 0.6 * s) * 255);
    out[i * 3 + 2] = Math.round(Math.min(1, s * 1.25) * 255);
  }
  return sharp(out, { raw: { width: TEXTURE_SIZE, height: TEXTURE_SIZE, channels: 3 } }).png().toBuffer();
}

async function build(io, spec, work) {
  const doc = await io.read(convert(path.join(SOURCE, spec.model), path.join(work, spec.name)));
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const nodesByName = new Map();
  scene.traverse((node) => nodesByName.set(node.getName(), node));
  // Le FBX du personnage porte sa propre pose figée (« mixamo.com ») : on ne garde que les clips nommés.
  for (const animation of root.listAnimations()) animation.dispose();

  for (const [clipName, file] of Object.entries(spec.clips)) {
    const animPath = convert(path.join(SOURCE, path.dirname(spec.model), "anims", `${file}.fbx`), path.join(work, `${spec.name}-${clipName}`));
    const animDoc = await io.read(animPath);
    const map = mergeDocuments(doc, animDoc);
    for (const animation of animDoc.getRoot().listAnimations()) {
      const merged = map.get(animation);
      merged.setName(clipName);
      for (const channel of merged.listChannels()) {
        const target = nodesByName.get(channel.getTargetNode()?.getName());
        const keep = target && (channel.getTargetPath() === "rotation" || (channel.getTargetPath() === "translation" && /Hips$/.test(target.getName())));
        if (keep) channel.setTargetNode(target);
        else channel.dispose();
      }
      const travel = rootTravel(merged);
      if (travel) console.log(`  ${clipName}: ${travel.speed.toFixed(2)} m/s sur ${travel.duration.toFixed(2)} s`);
      const swing = swingPeak(merged);
      if (swing) console.log(`  ${clipName}: bras droit au plus vite à ${swing.time.toFixed(2)} s / ${swing.duration.toFixed(2)} s`);
      stripRootMotion(merged);
    }
    for (const s of animDoc.getRoot().listScenes()) map.get(s)?.dispose();
    for (const n of animDoc.getRoot().listNodes()) map.get(n)?.dispose();
  }

  if (spec.specular) {
    const image = await metalRoughnessFromSpecular(path.join(SOURCE, spec.specular), spec.diffuse && path.join(SOURCE, spec.diffuse), spec.cloth);
    const texture = doc.createTexture("metalRoughness").setImage(image).setMimeType("image/png");
    for (const material of root.listMaterials()) material.setMetallicRoughnessTexture(texture).setMetallicFactor(1).setRoughnessFactor(1);
  }

  await doc.transform(
    prune(),
    unpartition(),
    resample(),
    // Le sous-échantillonnage des couleurs du WebP avec perte mélangerait les canaux métal, rugosité et tissu.
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [TEXTURE_SIZE, TEXTURE_SIZE], slots: /metallicRoughness/, lossless: true }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [TEXTURE_SIZE, TEXTURE_SIZE], slots: /baseColor|normal/, quality: 88 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );

  const out = path.join(OUTPUT, `${spec.name}.glb`);
  await io.write(out, doc);
  console.log(`${spec.name}.glb  ${(statSync(out).size / 1024).toFixed(0)} Ko  clips: ${root.listAnimations().map((a) => a.getName()).join(", ")}`);
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
mkdirSync(OUTPUT, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "realms-models-"));
try {
  for (const spec of MODELS) {
    if (!existsSync(path.join(SOURCE, spec.model))) {
      console.warn(`${spec.name} : source absente (${spec.model}), ignoré`);
      continue;
    }
    await build(io, spec, work);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
