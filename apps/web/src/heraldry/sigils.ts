import type { SigilId } from "@realms/shared";

/*
 * Chemins dans un repère 100×100, à remplir avec la règle « evenodd »
 * (les sous-chemins intérieurs comme les portes deviennent des trous).
 */

const point = (cx: number, cy: number, r: number, angle: number) =>
  `${(cx + Math.cos(angle) * r).toFixed(2)} ${(cy + Math.sin(angle) * r).toFixed(2)}`;

function sunPath() {
  let d = "M32 50 A18 18 0 1 0 68 50 A18 18 0 1 0 32 50 Z";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    d += ` M${point(50, 50, 23, a - 0.13)} L${point(50, 50, 44, a)} L${point(50, 50, 23, a + 0.13)} Z`;
  }
  return d;
}

function starPath() {
  const vertices = Array.from({ length: 10 }, (_, i) =>
    point(50, 53, i % 2 === 0 ? 42 : 17, -Math.PI / 2 + (i * Math.PI) / 5),
  );
  return `M${vertices.join(" L")} Z`;
}

export const SIGIL_PATHS: Record<SigilId, string> = {
  moon: "M54.52 14.29 A36 36 0 1 0 81.28 67.81 A30 30 0 1 1 54.52 14.29 Z",
  sun: sunPath(),
  tree:
    "M22 40 A28 28 0 1 0 78 40 A28 28 0 1 0 22 40 Z " +
    "M44 67.4 H56 V80 L64 88 H36 L44 80 Z",
  tower:
    "M24 16 H34 V24 H45 V16 H55 V24 H66 V16 H76 V40 H70 V88 H30 V40 H24 Z " +
    "M43 88 V72 A7 7 0 0 1 57 72 V88 Z M46 48 H54 V60 H46 Z",
  sword:
    "M50 8 L55 18 L54 62 H46 L45 18 Z M30 62 H70 V69 H30 Z " +
    "M46.5 69 H53.5 V83 H46.5 Z M44 89 A6 6 0 1 0 56 89 A6 6 0 1 0 44 89 Z",
  crown: "M18 72 L22 34 L38 52 L50 24 L62 52 L78 34 L82 72 Z M18 76 H82 V86 H18 Z",
  star: starPath(),
};

export const SIGIL_LABELS: Record<SigilId, string> = {
  moon: "Croissant",
  sun: "Soleil",
  tree: "Chêne",
  tower: "Tour",
  sword: "Épée",
  crown: "Couronne",
  star: "Étoile",
};

export const SHIELD_PATH = "M10 8 H90 V45 C90 72 70 88 50 96 C30 88 10 72 10 45 Z";

/** Émaux héraldiques proposés à la création d'une Maison. */
export const HERALDIC_COLORS = [
  { name: "Gueules", value: "#7a1c1c" },
  { name: "Azur", value: "#1f3a6b" },
  { name: "Nuit", value: "#1f2a44" },
  { name: "Sinople", value: "#2f5d32" },
  { name: "Sable", value: "#1a1a1a" },
  { name: "Pourpre", value: "#5b2a6b" },
  { name: "Tanné", value: "#a8541f" },
  { name: "Or", value: "#d8a93a" },
  { name: "Argent", value: "#c9ccd1" },
  { name: "Parchemin", value: "#e2d3a4" },
] as const;
