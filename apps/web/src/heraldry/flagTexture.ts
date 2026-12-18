import type { Heraldry } from "@realms/shared";
import * as THREE from "three";
import { SIGIL_PATHS } from "./sigils";

const WIDTH = 512;
const HEIGHT = 348;
/** Profondeur de la queue d'aronde (oriflamme) et hauteur des franges, en pixels. */
const NOTCH = 92;
const FRINGE = 24;
const BORDER = 22;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Contour de l'oriflamme : bord gauche à la hampe, queue d'aronde à droite, franges en bas. */
function swallowtail(ctx: CanvasRenderingContext2D, inset: number) {
  const bottom = HEIGHT - FRINGE;
  ctx.beginPath();
  ctx.moveTo(inset, inset);
  ctx.lineTo(WIDTH - inset, inset);
  ctx.lineTo(WIDTH - NOTCH - inset * 0.4, bottom / 2);
  ctx.lineTo(WIDTH - inset, bottom - inset);
  ctx.lineTo(inset, bottom - inset);
  ctx.closePath();
}

/**
 * Texture d'oriflamme (RGBA, alpha découpé) : drap tissé de la couleur principale, bordure cousue
 * de la secondaire (couture en pointillés), meuble, queue d'aronde et franges en bas.
 */
export function createFlagTexture({ primaryColor, secondaryColor, sigil }: Heraldry) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const random = mulberry32(WIDTH * 31 + primaryColor.length * 7 + secondaryColor.charCodeAt(1));
  const bottom = HEIGHT - FRINGE;

  // Franges : brins de la couleur secondaire sous l'ourlet, les vides restent transparents.
  ctx.fillStyle = secondaryColor;
  for (let x = 10; x < WIDTH - NOTCH * 0.2; x += 11) {
    const length = FRINGE - 2 - random() * 4;
    ctx.fillRect(x, bottom - 4, 6, length + 4);
  }
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  for (let x = 10; x < WIDTH - NOTCH * 0.2; x += 11) ctx.fillRect(x + 4, bottom, 2, FRINGE - 2);

  ctx.save();
  swallowtail(ctx, 0);
  ctx.clip();

  // Drap.
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Bordure de la couleur secondaire, le long de tous les bords du drap.
  ctx.lineJoin = "miter";
  ctx.strokeStyle = secondaryColor;
  ctx.lineWidth = BORDER * 2;
  swallowtail(ctx, 0);
  ctx.stroke();
  ctx.restore();

  // Trame du tissu : fils de chaîne et de trame, très discrets, plus quelques fils clairs ou sombres.
  ctx.save();
  swallowtail(ctx, 0);
  ctx.clip();
  ctx.lineWidth = 1;
  for (let x = 0; x < WIDTH; x += 3) {
    ctx.strokeStyle = random() < 0.5 ? "rgba(0,0,0,0.075)" : "rgba(255,255,255,0.035)";
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y < HEIGHT; y += 3) {
    ctx.strokeStyle = random() < 0.5 ? "rgba(0,0,0,0.075)" : "rgba(255,255,255,0.035)";
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(WIDTH, y + 0.5);
    ctx.stroke();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = random() < 0.5 ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.06)";
    ctx.fillRect(random() * WIDTH, random() * HEIGHT, 1 + random() * 5, 1);
  }
  // Ourlet : ombre fine sous la bordure, pour la lire comme un galon cousu.
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  swallowtail(ctx, BORDER);
  ctx.stroke();
  // Couture en pointillés.
  ctx.strokeStyle = "rgba(20,12,4,0.55)";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 5]);
  swallowtail(ctx, BORDER * 0.55);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Meuble héraldique, centré dans la partie pleine du drap.
  const size = 190;
  ctx.save();
  ctx.translate((WIDTH - NOTCH) / 2 - size / 2 + 4, bottom / 2 - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 5;
  ctx.fillStyle = secondaryColor;
  ctx.fill(new Path2D(SIGIL_PATHS[sigil]), "evenodd");
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const shared = new Map<string, THREE.Texture>();

/** Texture d'oriflamme mise en cache par blason, partagée entre les régiments d'une Maison. */
export function getSharedFlagTexture(heraldry: Heraldry) {
  const key = `${heraldry.primaryColor}|${heraldry.secondaryColor}|${heraldry.sigil}`;
  let texture = shared.get(key);
  if (!texture) {
    texture = createFlagTexture(heraldry);
    shared.set(key, texture);
  }
  return texture;
}

/** Fil du bois : stries sombres et claires le long de la hampe, nœuds rares. */
export function createWoodTexture() {
  const width = 64;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const random = mulberry32(90210);
  ctx.fillStyle = "#4a3320";
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 150; i++) {
    const x = random() * width;
    const dark = random() < 0.62;
    ctx.strokeStyle = dark ? `rgba(18,10,4,${0.2 + random() * 0.3})` : `rgba(130,92,58,${0.12 + random() * 0.22})`;
    ctx.lineWidth = 0.6 + random() * 1.8;
    ctx.beginPath();
    let px = x;
    ctx.moveTo(px, 0);
    for (let y = 16; y <= height; y += 16) {
      px += (random() - 0.5) * 2.4;
      ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const x = random() * width;
    const y = random() * height;
    ctx.fillStyle = "rgba(14,8,3,0.5)";
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + random() * 2, 7 + random() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
