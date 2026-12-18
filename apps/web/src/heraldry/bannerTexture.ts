import type { Heraldry } from "@realms/shared";
import * as THREE from "three";
import { SIGIL_PATHS } from "./sigils";

const WIDTH = 320;
const HEIGHT = 192;

/** Texture d'étendard : fond de la couleur principale, bordure et meuble de la secondaire. */
export function createBannerTexture({ primaryColor, secondaryColor, sigil }: Heraldry) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");

  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = secondaryColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, WIDTH - 28, HEIGHT - 28);

  const size = 136;
  ctx.save();
  ctx.translate(WIDTH / 2 - size / 2, HEIGHT / 2 - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = secondaryColor;
  ctx.fill(new Path2D(SIGIL_PATHS[sigil]), "evenodd");
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function capeRandom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Texture de cape (laine) : drap de la couleur principale, trame visible, col plus sombre,
 * galon cousu de la secondaire, franges et meuble. L'envers est assombri dans le shader.
 */
export function createCapeTexture({ primaryColor, secondaryColor, sigil }: Heraldry) {
  const width = 512;
  const height = 768;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");
  const random = capeRandom(width * 13 + primaryColor.length * 17 + secondaryColor.charCodeAt(1));

  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, width, height);

  // Chute de lumière : les bords et le col sont plus sombres, le milieu du dos accroche le jour.
  const falloff = ctx.createLinearGradient(0, 0, width, 0);
  falloff.addColorStop(0, "rgba(0,0,0,0.38)");
  falloff.addColorStop(0.5, "rgba(255,255,255,0.05)");
  falloff.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, width, height);
  const collar = ctx.createLinearGradient(0, 0, 0, 90);
  collar.addColorStop(0, "rgba(0,0,0,0.4)");
  collar.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = collar;
  ctx.fillRect(0, 0, width, 90);

  // Trame de laine : fils de chaîne et de trame, plus quelques duvets.
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 3) {
    ctx.strokeStyle = random() < 0.5 ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.04)";
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 3) {
    ctx.strokeStyle = random() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.035)";
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
    ctx.stroke();
  }
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = random() < 0.55 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
    ctx.fillRect(random() * width, random() * height, 1 + random() * 4, 1 + random() * 2);
  }

  // Galon de la couleur secondaire, avec une couture en pointillés.
  ctx.fillStyle = secondaryColor;
  ctx.fillRect(0, 0, 16, height);
  ctx.fillRect(width - 16, 0, 16, height);
  ctx.fillRect(0, height - 36, width, 16);
  ctx.strokeStyle = "rgba(20,12,4,0.6)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(10, 8, width - 20, height - 46);
  ctx.setLineDash([]);

  // Franges sous l'ourlet.
  for (let x = 8; x < width - 4; x += 10) {
    const length = 14 + random() * 8;
    ctx.fillStyle = secondaryColor;
    ctx.fillRect(x, height - 22, 5, length);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(x + 3, height - 20, 2, length - 2);
  }

  const size = 250;
  ctx.save();
  ctx.translate(width / 2 - size / 2, height * 0.4 - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = secondaryColor;
  ctx.fill(new Path2D(SIGIL_PATHS[sigil]), "evenodd");
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const capes = new Map<string, THREE.Texture>();

export function getSharedCapeTexture(heraldry: Heraldry) {
  const key = `${heraldry.primaryColor}|${heraldry.secondaryColor}|${heraldry.sigil}`;
  let texture = capes.get(key);
  if (!texture) {
    texture = createCapeTexture(heraldry);
    capes.set(key, texture);
  }
  return texture;
}

const shared = new Map<string, THREE.Texture>();

/** Texture mise en cache par blason, partagée entre tous les régiments d'une Maison. */
export function getSharedBannerTexture(heraldry: Heraldry) {
  const key = `${heraldry.primaryColor}|${heraldry.secondaryColor}|${heraldry.sigil}`;
  let texture = shared.get(key);
  if (!texture) {
    texture = createBannerTexture(heraldry);
    shared.set(key, texture);
  }
  return texture;
}
