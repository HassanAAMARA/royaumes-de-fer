"use client";

import {
  CONQUEST_PRODUCTION_BONUS,
  getWinterFoodMalus,
  productionMultiplier,
  RESOURCE_IDS,
  RESOURCES,
  TICKS_PER_MINUTE,
  type House,
  type ResourceAmounts,
  type ResourceId,
  type SeasonState,
} from "@realms/shared";
import Link from "next/link";
import { HouseShield } from "@/heraldry/HouseShield";
import { selectMe, useWorldStore } from "@/stores/worldStore";
import { formatAmount, formatRate } from "./format";
import { ResourceIcon, SnowflakeIcon } from "./icons";
import { SeasonIndicator } from "./SeasonIndicator";
import { ForgedPanel } from "./ui/ForgedPanel";

function HousePlate({ house, castleCount }: { house: House; castleCount: number }) {
  const multiplier = productionMultiplier(castleCount);
  const bonus = Math.round((multiplier - 1) * 100);
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <HouseShield heraldry={house} title={`Blason de la Maison ${house.name}`} className="h-12 w-12 drop-shadow-[0_2px_3px_rgba(0,0,0,0.8)]" />
      <div className="leading-tight">
        <div className="font-display text-sm tracking-widest text-amber-100">Maison {house.name}</div>
        <div className="text-[11px] italic text-stone-400">« {house.motto} »</div>
        <div
          className={`text-[10px] tabular-nums ${castleCount === 0 ? "text-orange-300" : bonus > 0 ? "text-emerald-300" : "text-stone-400"}`}
          title={`Chaque château conquis augmente la production de ${Math.round(CONQUEST_PRODUCTION_BONUS * 100)} %. Sans château, l'exil la réduit de moitié.`}
        >
          {castleCount === 0
            ? `En exil · production ${bonus} %`
            : `${castleCount} château${castleCount > 1 ? "x" : ""}${bonus > 0 ? ` · production +${bonus} %` : ""}`}
        </div>
        <Link href="/house/create" className="text-[10px] tracking-wide text-amber-600 hover:text-amber-400">
          Changer de Maison
        </Link>
      </div>
    </div>
  );
}

interface ResourcePlateProps {
  id: ResourceId;
  perMinute: number;
  /** Vivres consommés par l'armée, par minute (Vivres uniquement). */
  upkeepPerMinute?: number;
  /** Malus hivernal appliqué (0.4 = -40 %), ou null. */
  winterMalus: number | null;
}

function ResourcePlate({ id, perMinute, upkeepPerMinute = 0, winterMalus }: ResourcePlateProps) {
  const amount = useWorldStore((s) => Math.floor(selectMe(s)?.resources[id] ?? 0));
  const def = RESOURCES[id];
  const net = perMinute - upkeepPerMinute;
  const rateColor = net < 0 ? "text-red-400" : winterMalus ? "text-sky-300" : "text-emerald-400/90";
  const title =
    upkeepPerMinute > 0
      ? `${def.description}\nProduction : +${formatRate(perMinute)}/min · Entretien de l'armée : −${formatRate(upkeepPerMinute)}/min`
      : def.description;

  return (
    <div className="flex min-w-32 items-center gap-2.5 px-4 py-2" title={title}>
      <ResourceIcon id={id} className="h-8 w-8 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
      <div className="leading-tight">
        <div className="font-display text-[10px] uppercase tracking-[0.2em] text-stone-400">{def.label}</div>
        <div className="font-display text-lg tabular-nums text-amber-50">{formatAmount(amount)}</div>
        <div className={`flex items-center gap-1 text-[11px] tabular-nums ${rateColor}`}>
          {net >= 0 ? "+" : "−"}
          {formatRate(Math.abs(net))}/min
          {winterMalus !== null && (
            <span className="flex items-center gap-0.5 rounded-sm bg-sky-950/80 px-1 text-[10px] text-sky-200">
              <SnowflakeIcon className="h-2.5 w-2.5" />-{Math.round(winterMalus * 100)} %
            </span>
          )}
        </div>
        {upkeepPerMinute > 0 && (
          <div className="text-[10px] tabular-nums text-stone-500">dont entretien −{formatRate(upkeepPerMinute)}</div>
        )}
      </div>
    </div>
  );
}

interface ResourceBarProps {
  house: House;
  production: ResourceAmounts;
  upkeepPerTick: number;
  season: SeasonState;
  castleCount: number;
}

export function ResourceBar({ house, production, upkeepPerTick, season, castleCount }: ResourceBarProps) {
  const winterMalus = season.season === "winter" ? getWinterFoodMalus(house) : null;

  return (
    <ForgedPanel className="pointer-events-auto flex flex-wrap items-stretch justify-center divide-x divide-[#4a3b26]/80">
      <HousePlate house={house} castleCount={castleCount} />
      {RESOURCE_IDS.map((id) => (
        <ResourcePlate
          key={id}
          id={id}
          perMinute={production[id] * TICKS_PER_MINUTE}
          upkeepPerMinute={id === "food" ? upkeepPerTick * TICKS_PER_MINUTE : 0}
          winterMalus={id === "food" ? winterMalus : null}
        />
      ))}
      <SeasonIndicator season={season} />
    </ForgedPanel>
  );
}
