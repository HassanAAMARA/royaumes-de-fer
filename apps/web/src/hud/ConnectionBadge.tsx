"use client";

import { useWorldStore } from "@/stores/worldStore";

export function ConnectionBadge() {
  const status = useWorldStore((s) => s.status);
  const reason = useWorldStore((s) => s.offlineReason);
  const players = useWorldStore((s) =>
    s.snapshot ? Object.values(s.snapshot.lords).filter((l) => l.kind === "player").length : 0,
  );

  const look = {
    connecting: { dot: "bg-stone-400 animate-pulse", label: "Connexion…", detail: null },
    online: { dot: "bg-emerald-400", label: "En ligne", detail: `${players} seigneur${players > 1 ? "s" : ""} connecté${players > 1 ? "s" : ""}` },
    offline: { dot: "bg-amber-400", label: "Hors-ligne · Solo local", detail: "Seigneurs IA uniquement" },
  }[status];

  return (
    <div
      className="pointer-events-auto absolute left-4 top-3 z-50 flex items-center gap-2 rounded-sm border border-[#6b5434]/70 bg-black/70 px-3 py-1.5 text-[11px] text-stone-200"
      title={status === "offline" && reason ? `${reason} : la partie se poursuit en solo contre les seigneurs IA.` : undefined}
    >
      <span className={`h-2 w-2 rounded-full ${look.dot}`} />
      <span className="font-display tracking-widest">{look.label}</span>
      {look.detail && <span className="text-stone-400">· {look.detail}</span>}
    </div>
  );
}
