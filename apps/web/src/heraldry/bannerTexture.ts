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

/** Texture de cape (portrait) : fond principal, orle et franges de la secondaire, meuble au dos. */
export function createCapeTexture({ primaryColor, secondaryColor, sigil }: Heraldry) {
  const width = 256;
  const height = 384;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D indisponible");

  const fabric = ctx.createLinearGradient(0, 0, width, 0);
  fabric.addColorStop(0, "rgba(0,0,0,0.28)");
  fabric.addColorStop(0.5, "rgba(255,255,255,0.06)");
  fabric.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = fabric;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = secondaryColor;
  ctx.fillRect(0, 0, 12, height);
  ctx.fillRect(width - 12, 0, 12, height);
  ctx.fillRect(0, height - 26, width, 14);
  for (let x = 6; x < width; x += 14) ctx.fillRect(x, height - 12, 6, 12);

  const size = 150;
  ctx.save();
  ctx.translate(width / 2 - size / 2, height * 0.42 - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.fill(new Path2D(SIGIL_PATHS[sigil]), "evenodd");
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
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
