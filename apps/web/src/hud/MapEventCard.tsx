"use client";

import { MAP_EVENT_HOLD_MS, MAP_EVENTS, type MapEvent } from "@realms/shared";
import { useWorldStore } from "@/stores/worldStore";
import { formatAmount, formatDuration } from "./format";

/** Événement de carte en cours : butin, qui tient la zone, progression des 15 s. Un clic centre la vue. */
export function MapEventCard({ meId, gameTimeMs }: { meId: string; gameTimeMs: number }) {
  const event = useWorldStore((s): MapEvent | undefined => Object.values(s.snapshot?.mapEvents ?? {})[0]);
  const claimant = useWorldStore((s) => (event?.claimantId ? s.snapshot?.lords[event.claimantId]?.house.name : undefined));
  const focusCamera = useWorldStore((s) => s.focusCamera);
  if (!event) return null;

  const spec = MAP_EVENTS[event.kind];
  const mine = event.claimantId === meId;
  const ratio = Math.min(1, event.progressMs / MAP_EVENT_HOLD_MS);
  const status = event.contested
    ? "CONTESTÉ : chassez le rival de la zone"
    : event.claimantId
      ? `${mine ? "Vous tenez" : `Maison ${claimant ?? "rivale"} tient`} la zone`
      : `Amenez un régiment ou votre Seigneur : tenez ${MAP_EVENT_HOLD_MS / 1000} s`;
  const tone = event.contested
    ? "border-red-500/80 bg-[linear-gradient(180deg,rgba(100,14,10,0.95),rgba(42,6,4,0.95))] text-red-100"
    : mine
      ? "border-emerald-400/70 bg-[linear-gradient(180deg,rgba(10,70,40,0.95),rgba(4,32,18,0.95))] text-emerald-100"
      : "border-amber-400/70 bg-[linear-gradient(180deg,rgba(90,64,14,0.95),rgba(40,28,6,0.95))] text-amber-100";
  const bar = event.contested ? "bg-red-400" : mine ? "bg-emerald-300" : "bg-amber-300";

  return (
    <button
      type="button"
      onClick={() => focusCamera(event.x, event.z)}
      title="Cliquez pour centrer la vue sur le butin."
      className={`pointer-events-auto w-[22rem] max-w-full rounded-[3px] border px-3 py-1.5 text-left shadow-[0_4px_12px_rgba(0,0,0,0.5)] hover:brightness-125 ${tone}`}
    >
      <div className="flex items-baseline justify-between gap-2 font-display text-xs tracking-[0.2em]">
        <span>{spec.label.toUpperCase()}</span>
        <span className="text-[10px] tracking-widest opacity-80">s&apos;évanouit dans {formatDuration(event.expiresMs - gameTimeMs)}</span>
      </div>
      <div className="mt-0.5 text-[11px]">
        {formatAmount(event.gold)} Or
        {event.steel > 0 && ` · ${formatAmount(event.steel)} Acier`}
        {event.food > 0 && ` · ${formatAmount(event.food)} Vivres`}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/55">
        <div className={`h-full ${bar} transition-[width] duration-1000 ease-linear`} style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="mt-0.5 text-[10px] opacity-90">{status}</div>
    </button>
  );
}
