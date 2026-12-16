"use client";

import { STAMINA_MAX } from "@realms/shared";
import { useEffect, useState } from "react";
import { combatUi } from "@/game/lord/combatFeel";

/** Clignotement de la jauge quand une action est refusée faute d'endurance. */
const WARN_MS = 700;

function Cooldown({ label, keyName, readyAt, now }: { label: string; keyName: string; readyAt: number; now: number }) {
  const remaining = Math.max(0, readyAt - now);
  return (
    <span
      className={`flex items-center gap-1 rounded-sm border px-1.5 py-px text-[9px] tabular-nums transition ${remaining > 0 ? "border-stone-700 text-stone-500" : "border-amber-700/70 text-amber-200"}`}
    >
      <kbd className="font-display text-[9px]">{keyName}</kbd>
      {remaining > 0 ? `${(remaining / 1000).toFixed(1)} s` : label}
    </span>
  );
}

/** Vue Incarnée : fine jauge d'endurance (esquives, frappes lourdes, coups parés) et recharges des actions. */
export function CombatGauges({ stamina }: { stamina: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, []);
  const warn = now - combatUi.staminaWarnAt < WARN_MS;
  const ratio = Math.max(0, Math.min(1, stamina / STAMINA_MAX));

  return (
    <div className="mt-1">
      <div
        title="Endurance : consommée par les esquives, les frappes lourdes et les coups parés ; elle remonte vite au repos."
        className={`h-1 overflow-hidden rounded-full bg-black/60 ${warn ? "ring-1 ring-red-500" : ""}`}
      >
        <div
          className={`h-full transition-[width] duration-100 ${warn ? "animate-pulse bg-red-500" : "bg-gradient-to-r from-amber-500 to-yellow-300"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        <Cooldown label="esquive" keyName="␣" readyAt={combatUi.dodgeReadyAt} now={now} />
        <Cooldown label="charge" keyName="F" readyAt={combatUi.dashReadyAt} now={now} />
        <Cooldown label="grâce" keyName="R" readyAt={combatUi.executeReadyAt} now={now} />
      </div>
    </div>
  );
}
