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
