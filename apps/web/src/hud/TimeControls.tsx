"use client";

import { useWorldStore } from "@/stores/worldStore";
import { ForgedPanel } from "./ui/ForgedPanel";

const SPEEDS = [1, 10, 60];

/** Outil de développement : accélère le temps de jeu (celui du monde entier en ligne). */
export function TimeControls() {
  const timeScale = useWorldStore((s) => s.snapshot?.timeScale ?? 1);
  const send = useWorldStore((s) => s.send);

  return (
    <div className="absolute bottom-4 left-16 z-50">
      <ForgedPanel className="pointer-events-auto flex items-center gap-1 px-3 py-2">
        <span className="mr-1 font-display text-[10px] tracking-widest text-stone-400">TEMPS</span>
        {SPEEDS.map((speed) => (
          <button
            key={speed}
            type="button"
            onClick={() => send({ type: "setTimeScale", timeScale: speed })}
            className={`rounded-sm px-2 py-0.5 text-xs tabular-nums transition ${
              timeScale === speed ? "bg-amber-700 text-amber-50" : "text-stone-300 hover:bg-stone-700"
            }`}
          >
            ×{speed}
          </button>
        ))}
      </ForgedPanel>
    </div>
  );
}
