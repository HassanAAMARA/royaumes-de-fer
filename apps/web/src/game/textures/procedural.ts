import * as THREE from "three";
import { mulberry32 } from "../utils/math";

function createCanvas(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  return { canvas, ctx };
}

function toRepeatingTexture(canvas: HTMLCanvasElement, anisotropy = 8) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Bruit de valeur tuilable (les bords se raccordent pour le RepeatWrapping). */
function tileableValueNoise(size: number, cells: number, rng: () => number) {
  const grid = Array.from({ length: cells * cells }, rng);
  const at = (gx: number, gy: number) => grid[(gy % cells) * cells + (gx % cells)];
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
      const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
      out[y * size + x] = top * (1 - sy) + bottom * sy;
    }
  }
  return out;
}

/**
 * Texture de détail en niveaux de gris, multipliée par les couleurs de sommets
 * du terrain (herbe / roche / neige). Sert aussi de bump map.
 */
export function createGroundDetailTexture(seed = 7, size = 256) {
  const rng = mulberry32(seed);
  const { canvas, ctx } = createCanvas(size);
  const octaves = [
    { cells: 8, weight: 0.45 },
    { cells: 16, weight: 0.3 },
    { cells: 32, weight: 0.15 },
    { cells: 64, weight: 0.1 },
  ].map((o) => ({ ...o, data: tileableValueNoise(size, o.cells, rng) }));

  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    let v = 0;
    for (const o of octaves) v += o.data[i] * o.weight;
    const grain = (rng() - 0.5) * 0.12;
    const shade = Math.round(255 * Math.min(1, 0.68 + v * 0.38 + grain));
    image.data[i * 4] = shade;
    image.data[i * 4 + 1] = shade;
    image.data[i * 4 + 2] = shade;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return toRepeatingTexture(canvas);
}

let radialGlow: THREE.CanvasTexture | null = null;

/** Dégradé radial blanc → transparent, partagé par les halos au sol (feux de camp, Seigneur). */
export function getRadialGlowTexture() {
  if (radialGlow) return radialGlow;
  const { canvas, ctx } = createCanvas(128);
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  radialGlow = new THREE.CanvasTexture(canvas);
  radialGlow.colorSpace = THREE.SRGBColorSpace;
  return radialGlow;
}

/**
 * Toit d'ardoises et de tuiles : rangées décalées de teintes variées (ardoise bleutée, grise, quelques
 * tuiles brunes ou verdies de mousse), joints sombres, bord inférieur ombré. Sert aussi de bump map.
 */
export function createRoofTexture(seed = 57, size = 256) {
  const rng = mulberry32(seed);
  const { canvas, ctx } = createCanvas(size);
  const rows = 8;
  const rowHeight = size / rows;
  const palette: [number, number, number][] = [
    [78, 88, 104],
    [92, 100, 112],
    [64, 72, 88],
    [104, 96, 92],
    [112, 76, 62],
    [72, 92, 80],
  ];
  const weights = [0.3, 0.28, 0.2, 0.1, 0.07, 0.05];

  ctx.fillStyle = "#15171b";
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < rows; row++) {
    const y = row * rowHeight;
    const width = size / 8;
    let x = (row % 2) * (width / 2) - width;
    while (x < size) {
      let roll = rng();
      let pick = 0;
      for (let i = 0; i < weights.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          pick = i;
          break;
        }
      }
      const [r, g, b] = palette[pick];
      const shade = 0.82 + rng() * 0.36;
      ctx.fillStyle = `rgb(${Math.round(r * shade)}, ${Math.round(g * shade)}, ${Math.round(b * shade)})`;
      const draw = (bx: number) => ctx.fillRect(bx + 1, y + 1, width - 2, rowHeight - 1);
      draw(x);
      if (x + width > size) draw(x - size);
      // Bord bas ombré : chaque rangée recouvre la suivante.
      const edge = ctx.createLinearGradient(0, y + rowHeight * 0.55, 0, y + rowHeight);
      edge.addColorStop(0, "rgba(0,0,0,0)");
      edge.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = edge;
      ctx.fillRect(x + 1, y + rowHeight * 0.55, width - 2, rowHeight * 0.45);
      if (x + width > size) ctx.fillRect(x - size + 1, y + rowHeight * 0.55, width - 2, rowHeight * 0.45);
      x += width;
    }
  }

  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rng() - 0.5) * 18;
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + n));
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n));
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
  return toRepeatingTexture(canvas);
}

/** Appareil de pierres de taille irrégulières, joints sombres. */
export function createStoneTexture(seed = 21, size = 512) {
  const rng = mulberry32(seed);
  const { canvas, ctx } = createCanvas(size);
  const rowHeight = size / 12;
  const mortar = 3;

  ctx.fillStyle = "#34312d";
  ctx.fillRect(0, 0, size, size);

  for (let row = 0; row < 12; row++) {
    const y = row * rowHeight;
    let x = -rng() * 60;
    while (x < size) {
      const width = 40 + rng() * 60;
      const tone = 92 + Math.floor(rng() * 40);
      const warm = Math.floor(rng() * 8);
      ctx.fillStyle = `rgb(${tone + warm}, ${tone + warm / 2}, ${tone - 4})`;
      const drawBlock = (bx: number) =>
        ctx.fillRect(bx + mortar / 2, y + mortar / 2, width - mortar, rowHeight - mortar);
      drawBlock(x);
      // Raccord horizontal pour que la texture se répète sans couture.
      if (x + width > size) drawBlock(x - size);
      if (x < 0) drawBlock(x + size);

      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fillRect(x + mortar / 2, y + rowHeight - mortar - 3, width - mortar, 3);
      x += width;
    }
  }

  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rng() - 0.5) * 26;
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + n));
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n));
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
  return toRepeatingTexture(canvas);
}
