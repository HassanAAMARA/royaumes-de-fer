import type { ArmyRole } from "@realms/shared";
import * as THREE from "three";

const textures = new Map<ArmyRole, THREE.CanvasTexture>();

/** Médaillon rond sombre portant une couronne dorée (suite du Seigneur) ou un bouclier d'acier (garde du château). */
export function getRoleTexture(role: ArmyRole): THREE.CanvasTexture {
  const cached = textures.get(role);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const accent = role === "escort" ? "#ffd166" : "#b9c7d8";

  ctx.fillStyle = "rgba(10,10,10,0.88)";
  ctx.beginPath();
  ctx.arc(c, c, c - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (role === "escort") {
    // Couronne à trois pointes.
    ctx.moveTo(30, 88);
    ctx.lineTo(24, 44);
    ctx.lineTo(48, 62);
    ctx.lineTo(64, 36);
    ctx.lineTo(80, 62);
    ctx.lineTo(104, 44);
    ctx.lineTo(98, 88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(30, 93, 68, 9);
  } else {
    // Écu pointu.
    ctx.moveTo(64, 26);
    ctx.lineTo(96, 38);
    ctx.lineTo(96, 66);
    ctx.quadraticCurveTo(96, 92, 64, 106);
    ctx.quadraticCurveTo(32, 92, 32, 66);
    ctx.lineTo(32, 38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(20,30,45,0.55)";
    ctx.fillRect(61, 34, 6, 62);
    ctx.fillRect(40, 52, 48, 6);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textures.set(role, texture);
  return texture;
}
