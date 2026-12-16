import { useSyncExternalStore } from "react";

/** Taille de fenêtre pour laquelle l'interface a été dessinée. */
const DESIGN_WIDTH = 1600;
const DESIGN_HEIGHT = 920;
const MIN_SCALE = 0.6;

function subscribe(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function readScale() {
  const fit = Math.min(window.innerWidth / DESIGN_WIDTH, window.innerHeight / DESIGN_HEIGHT);
  return Math.round(Math.min(1, Math.max(MIN_SCALE, fit)) * 50) / 50;
}

/** Facteur de zoom de l'interface : elle rétrécit sur les petites fenêtres au lieu de couvrir la carte. */
export function useHudScale() {
  return useSyncExternalStore(subscribe, readScale, () => 1);
}
