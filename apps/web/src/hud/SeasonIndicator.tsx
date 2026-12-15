import { SEASON_LABELS, SEASONS, type Season, type SeasonState } from "@realms/shared";
import { formatDuration } from "./format";
import { SeasonIcon } from "./icons";

const SEASON_STYLE: Record<Season, { icon: string; bar: string }> = {
  summer: { icon: "text-amber-300", bar: "bg-gradient-to-r from-amber-600 to-amber-300" },
  autumn: { icon: "text-orange-500", bar: "bg-gradient-to-r from-orange-800 to-orange-400" },
  winter: { icon: "text-sky-200", bar: "bg-gradient-to-r from-sky-700 to-sky-200" },
};

export function SeasonIndicator({ season }: { season: SeasonState }) {
  const style = SEASON_STYLE[season.season];
  const next = SEASONS[(SEASONS.indexOf(season.season) + 1) % SEASONS.length];

  return (
    <div className="flex min-w-48 items-center gap-3 px-4 py-2">
      <SeasonIcon season={season.season} className={`h-8 w-8 shrink-0 ${style.icon} drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]`} />
      <div className="flex-1 leading-tight">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-display text-sm tracking-widest text-amber-50">{SEASON_LABELS[season.season]}</span>
          <span className="font-display text-[10px] tracking-widest text-stone-400">An {season.year}</span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-sm border border-[#4a3b26] bg-black/60">
          <div className={`h-full ${style.bar}`} style={{ width: `${season.progress * 100}%` }} />
        </div>
        <div className="mt-0.5 text-[10px] tabular-nums text-stone-400">
          {SEASON_LABELS[next]} dans {formatDuration(season.remainingMs)}
        </div>
      </div>
    </div>
  );
}
