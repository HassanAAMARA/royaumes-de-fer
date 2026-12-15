"use client";

import { useEffect } from "react";
import { useWorldStore } from "@/stores/worldStore";
import { playBetrayalSound } from "./betrayalSound";

const OVERLAY_MS = 4_500;

/** Alerte plein écran : voile rouge, secousse et glas, visible de tous les seigneurs. */
export function BetrayalOverlay() {
  const betrayal = useWorldStore((s) => s.betrayal);
  const playerId = useWorldStore((s) => s.playerId);
  const clearBetrayal = useWorldStore((s) => s.clearBetrayal);

  useEffect(() => {
    if (!betrayal) return;
    playBetrayalSound();
    const timer = setTimeout(clearBetrayal, OVERLAY_MS);
    return () => clearTimeout(timer);
  }, [betrayal, clearBetrayal]);

  if (!betrayal) return null;

  const subtitle =
    betrayal.betrayerId === playerId
      ? `Vous avez rompu le Pacte de Sang avec la Maison ${betrayal.victimName}.`
      : betrayal.victimId === playerId
        ? `La Maison ${betrayal.betrayerName} a rompu son serment envers vous !`
        : `La Maison ${betrayal.betrayerName} a trahi la Maison ${betrayal.victimName}.`;

  return (
    <div key={betrayal.id} className="pointer-events-none absolute inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 animate-betrayal-flash bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(150,0,0,0.85)_100%)]" />
      <div className="relative animate-betrayal-shake text-center">
        <div className="font-display text-6xl font-bold tracking-[0.35em] text-red-500 [text-shadow:0_0_24px_rgba(255,0,0,0.8),0_3px_4px_#000]">
          TRAHISON
        </div>
        <div className="mt-3 font-display text-lg tracking-widest text-red-100 [text-shadow:0_2px_4px_#000]">{subtitle}</div>
      </div>
    </div>
  );
}
