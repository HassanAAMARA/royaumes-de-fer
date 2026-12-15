import { getWinterFoodMalus, type House, type SeasonState } from "@realms/shared";
import { formatDuration } from "./format";
import { SnowflakeIcon } from "./icons";

export function WinterAlert({ house, season }: { house: House; season: SeasonState }) {
  const malus = Math.round(getWinterFoodMalus(house) * 100);

  if (season.season === "winter") {
    return (
      <div
        role="alert"
        className="pointer-events-auto flex items-center gap-3 rounded-[3px] border border-sky-300/60 bg-[linear-gradient(180deg,rgba(30,52,74,0.92),rgba(12,22,34,0.92))] px-5 py-2 text-sky-100 animate-frost"
      >
        <SnowflakeIcon className="h-6 w-6 text-sky-200" />
        <div className="leading-tight">
          <div className="font-display text-sm tracking-[0.3em]">L&apos;HIVER EST LÀ</div>
          <div className="text-xs text-sky-200/90">
            Production de Vivres −{malus} % · Dégel dans {formatDuration(season.remainingMs)}
          </div>
        </div>
      </div>
    );
  }

  if (season.winterImminent) {
    return (
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-3 rounded-[3px] border border-[#8a6a3a] bg-[linear-gradient(180deg,#e9dcb8,#cdb88a)] px-5 py-2 text-stone-900 shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
      >
        <SnowflakeIcon className="h-6 w-6 text-sky-900" />
        <div className="leading-tight">
          <div className="font-display text-sm font-bold tracking-[0.3em]">L&apos;HIVER APPROCHE</div>
          <div className="text-xs text-stone-800">
            Dans {formatDuration(season.remainingMs)} · Stockez des Vivres : leur production chutera de {malus} %.
          </div>
        </div>
      </div>
    );
  }

  return null;
}
