"use client";

import { HEIR_RESOURCE_RATIO } from "@realms/shared";
import { useEffect } from "react";
import { useWorldStore } from "@/stores/worldStore";

const OVERLAY_MS = 6_000;

/** Chute du seigneur et avènement de l'Héritier en exil, puis son retour triomphal. */
export function SuccessionOverlay() {
  const succession = useWorldStore((s) => s.succession);
  const clearSuccession = useWorldStore((s) => s.clearSuccession);

  useEffect(() => {
    if (!succession) return;
    const timer = setTimeout(clearSuccession, OVERLAY_MS);
    return () => clearTimeout(timer);
  }, [succession, clearSuccession]);

  if (!succession) return null;
  const fallen = succession.kind === "fallen";

  return (
    <div key={succession.id} className="pointer-events-none absolute inset-0 z-[60] flex items-center justify-center">
      <div
        className={`absolute inset-0 animate-succession-veil ${
          fallen
            ? "bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15)_20%,rgba(0,0,0,0.88)_100%)]"
            : "bg-[radial-gradient(ellipse_at_center,rgba(255,200,90,0.12)_20%,rgba(60,35,0,0.75)_100%)]"
        }`}
      />
      <div className="relative animate-succession-rise text-center">
        <div
          className={`font-display text-5xl font-bold tracking-[0.3em] ${
            fallen ? "text-stone-200 [text-shadow:0_0_18px_rgba(0,0,0,0.9),0_3px_4px_#000]" : "text-amber-300 [text-shadow:0_0_24px_rgba(255,190,60,0.8),0_3px_4px_#000]"
          }`}
        >
          {fallen ? "LE SEIGNEUR EST TOMBÉ" : "LE RETOUR DE L'HÉRITIER"}
        </div>
        {fallen ? (
          <>
            <div className="mt-3 font-display text-lg tracking-widest text-stone-300 [text-shadow:0_2px_4px_#000]">
              Votre dernier château a cédé devant la Maison {succession.detail}.
            </div>
            <div className="mt-5 font-display text-3xl tracking-[0.35em] text-amber-200 [text-shadow:0_0_16px_rgba(255,190,60,0.6),0_2px_4px_#000]">
              VIVE L&apos;HÉRITIER
            </div>
            <div className="mx-auto mt-3 max-w-xl text-sm text-stone-300 [text-shadow:0_1px_3px_#000]">
              La Maison {succession.houseName} survit en exil : un campement se dresse à l&apos;orée de la forêt, avec un régiment loyaliste
              et {Math.round(HEIR_RESOURCE_RATIO * 100)} % de vos réserves. Levez une armée et reprenez votre siège !
            </div>
          </>
        ) : (
          <div className="mt-3 font-display text-lg tracking-widest text-amber-100 [text-shadow:0_2px_4px_#000]">
            La bannière de la Maison {succession.houseName} flotte de nouveau sur {succession.detail}.
          </div>
        )}
      </div>
    </div>
  );
}
