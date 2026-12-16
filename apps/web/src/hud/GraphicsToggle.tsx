"use client";

import { GRAPHICS_LABELS, type GraphicsQuality, useSettingsStore } from "@/stores/settingsStore";
import { ForgedPanel } from "./ui/ForgedPanel";

const LEVELS: GraphicsQuality[] = ["low", "medium", "high"];

/** Qualité graphique, mémorisée dans le navigateur. */
export function GraphicsToggle() {
  const graphics = useSettingsStore((s) => s.graphics);
  const setGraphics = useSettingsStore((s) => s.setGraphics);

  return (
    <div className="absolute right-4 bottom-4 z-50">
      <ForgedPanel className="pointer-events-auto flex items-center gap-1 px-3 py-2">
        <span className="mr-1 font-display text-[10px] tracking-widest text-stone-400">GRAPHISMES</span>
        {LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => setGraphics(level)}
            className={`rounded-sm px-2 py-0.5 text-xs transition ${
              graphics === level ? "bg-amber-700 text-amber-50" : "text-stone-300 hover:bg-stone-700"
            }`}
          >
            {GRAPHICS_LABELS[level]}
          </button>
        ))}
      </ForgedPanel>
    </div>
  );
}
