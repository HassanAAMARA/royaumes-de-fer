import { mulberry32 } from "@realms/shared";
import * as THREE from "three";

/*
 * Textures procédurales des sapins (niveaux de gris, générées une fois au premier affichage) :
 * l'écorce (sillons verticaux) et les aiguilles (touffes de brins). Le shader s'en sert à la fois
 * pour moduler la couleur et pour simuler du relief (bump) : aucun maillage supplémentaire.
 */

type Stroke = (ctx: CanvasRenderingContext2D, x: number, y: number) => void;

/** Dessine un motif en le répétant de l'autre côté des bords, pour que la texture se raccorde. */
function wrapped(ctx: CanvasRenderingContext2D, width: number, height: number, reach: number, x: number, y: number, draw: Stroke) {
  const xs = x < reach ? [x, x + width] : x > width - reach ? [x, x - width] : [x];
  const ys = y < reach ? [y, y + height] : y > height - reach ? [y, y - height] : [y];
  for (const dx of xs) for (const dy of ys) draw(ctx, dx, dy);
}

function finish(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

function gray(value: number, alpha = 1) {
  const v = Math.round(Math.max(0, Math.min(255, value * 255)));
  return `rgba(${v},${v},${v},${alpha})`;
}

/** Écorce de pin : crêtes claires séparées de sillons profonds, fissures transversales. 128 × 256. */
function createBarkTexture() {
  const width = 128;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const random = mulberry32(2718);
  ctx.fillStyle = gray(0.62);
  ctx.fillRect(0, 0, width, height);
  // Plaques d'écorce : bandes verticales irrégulières, claires au centre, sombres sur les bords.
  for (let i = 0; i < 70; i++) {
    const x = random() * width;
    const y = random() * height;
    const length = 40 + random() * 110;
    const plate = 3 + random() * 5;
    const tone = 0.55 + random() * 0.45;
    wrapped(ctx, width, height, length, x, y, (c, px, py) => {
      c.fillStyle = gray(tone, 0.85);
      c.beginPath();
      c.ellipse(px, py, plate, length / 2, 0, 0, Math.PI * 2);
      c.fill();
    });
  }
  // Sillons profonds entre les plaques.
  for (let i = 0; i < 90; i++) {
    const x = random() * width;
    const y = random() * height;
    const length = 30 + random() * 90;
    const drift = (random() - 0.5) * 5;
    const tone = 0.04 + random() * 0.12;
    const thickness = 1 + random() * 2.2;
    wrapped(ctx, width, height, length, x, y, (c, px, py) => {
      c.strokeStyle = gray(tone, 0.85);
      c.lineWidth = thickness;
      c.beginPath();
      c.moveTo(px, py);
      c.quadraticCurveTo(px + drift, py + length / 2, px + drift * 0.4, py + length);
      c.stroke();
    });
  }
  // Fissures transversales courtes.
  for (let i = 0; i < 60; i++) {
    const x = random() * width;
    const y = random() * height;
    const run = 6 + random() * 8;
    const tilt = (random() - 0.5) * 3;
    wrapped(ctx, width, height, 14, x, y, (c, px, py) => {
      c.strokeStyle = gray(0.1, 0.55);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(px + run, py + tilt);
      c.stroke();
    });
  }
  return finish(canvas);
}

/** Aiguilles : brins fins en éventail le long de la pente, touffes sombres, fond ajouré. 256 × 256. */
function createNeedleTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const random = mulberry32(1618);
  ctx.fillStyle = gray(0.36);
  ctx.fillRect(0, 0, size, size);
  // Touffes : de petites gerbes de brins qui partent d'un point, dirigées vers le bas (branches retombantes).
  for (let tuft = 0; tuft < 520; tuft++) {
    const x = random() * size;
    const y = random() * size;
    const tone = 0.45 + random() * 0.5;
    const blades = Array.from({ length: 9 + Math.floor(random() * 8) }, () => ({
      angle: Math.PI / 2 + (random() - 0.5) * 1.5,
      length: 14 + random() * 26,
      shade: Math.min(1, tone + (random() - 0.5) * 0.35),
      width: 1.2 + random() * 1.4,
    }));
    wrapped(ctx, size, size, 44, x, y, (c, px, py) => {
      for (const blade of blades) {
        c.strokeStyle = gray(blade.shade, 0.9);
        c.lineWidth = blade.width;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + Math.cos(blade.angle) * blade.length, py + Math.sin(blade.angle) * blade.length);
        c.stroke();
      }
    });
  }
  // Creux sombres : l'ombre entre les touffes, pour la profondeur.
  for (let i = 0; i < 160; i++) {
    const x = random() * size;
    const y = random() * size;
    const radius = 5 + random() * 10;
    wrapped(ctx, size, size, radius, x, y, (c, px, py) => {
      const g = c.createRadialGradient(px, py, 0, px, py, radius);
      g.addColorStop(0, gray(0.02, 0.6));
      g.addColorStop(1, gray(0.02, 0));
      c.fillStyle = g;
      c.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    });
  }
  return finish(canvas);
}

export interface TreeTextures {
  bark: THREE.Texture;
  needles: THREE.Texture;
}

let textures: TreeTextures | null = null;

export function getTreeTextures(): TreeTextures {
  if (!textures) textures = { bark: createBarkTexture(), needles: createNeedleTexture() };
  return textures;
}
