"use client";

import { heroDisplayName, LORD_AURA_ATTACK_BONUS, LORD_AURA_RADIUS, LORD_TRAITS, type Lord } from "@realms/shared";
import { useEffect } from "react";
import { HouseShield } from "@/heraldry/HouseShield";
import { selectMyHero, useWorldStore } from "@/stores/worldStore";
import { formatDuration } from "./format";
import { ForgedPanel } from "./ui/ForgedPanel";

/** Portrait du Seigneur incarné : traits, santé, et bascule Vue Stratégique ↔ Vue Incarnée (V). */
export function LordPanel({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const hero = useWorldStore(selectMyHero);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const heroSelected = useWorldStore((s) => s.heroSelected);
  const toggleCameraMode = useWorldStore((s) => s.toggleCameraMode);
  const selectHero = useWorldStore((s) => s.selectHero);
  const focusCamera = useWorldStore((s) => s.focusCamera);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.repeat) return;
      if (event.code === "KeyV") toggleCameraMode();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleCameraMode]);

  if (!hero) return null;
  const name = heroDisplayName(me.house.lord.name, hero.generation);
  const embodied = cameraMode === "embodied";
  const ratio = hero.alive ? hero.hp / hero.maxHp : 0;

  return (
    <div className="pointer-events-none absolute bottom-20 left-4 z-50 w-72">
      <ForgedPanel className="pointer-events-auto flex flex-col gap-2 px-3 py-2.5">
        <button
          type="button"
          disabled={!hero.alive}
          onClick={() => {
            selectHero(true);
            if (!embodied) focusCamera(hero.x, hero.z);
          }}
          title="Sélectionner votre Seigneur et centrer la vue (clic droit sur la carte pour le faire marcher)."
          className={`flex items-center gap-3 rounded-sm p-1 text-left transition ${heroSelected ? "bg-amber-900/30" : "hover:bg-white/5"}`}
        >
          <HouseShield heraldry={me.house} title={`Blason de ${me.house.name}`} className="h-11 w-11 shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-display text-sm tracking-wider text-amber-100">♛ {name}</div>
            <div className="text-[10px] text-stone-400">
              {hero.generation > 1 ? `Héritier · ${hero.generation}e du nom` : `Seigneur de la Maison ${me.house.name}`}
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60">
              <div
                className={`h-full transition-[width] ${hero.fighting ? "animate-pulse bg-red-500" : "bg-emerald-500"}`}
                style={{ width: `${Math.max(0, ratio * 100)}%` }}
              />
            </div>
            <div className="mt-0.5 text-[10px] tabular-nums text-stone-400">
              {hero.alive
                ? `${Math.ceil(hero.hp)} / ${hero.maxHp} PV${hero.fighting ? " · au combat !" : ""}`
                : `Tombé au combat · Héritier dans ${formatDuration(hero.respawnAtMs - gameTimeMs)}`}
            </div>
          </div>
        </button>

        <div className="flex flex-wrap gap-1">
          {me.house.lord.traits.map((trait) => (
            <span
              key={trait}
              title={LORD_TRAITS[trait].effect}
              className="cursor-help rounded-sm border border-amber-700/60 bg-amber-950/40 px-1.5 py-0.5 text-[10px] text-amber-200"
            >
              {LORD_TRAITS[trait].label}
            </span>
          ))}
          <span
            title={`Les régiments alliés à moins de ${LORD_AURA_RADIUS} pas du Seigneur frappent ${Math.round(LORD_AURA_ATTACK_BONUS * 100)} % plus fort.`}
            className="cursor-help rounded-sm border border-yellow-500/50 bg-yellow-900/20 px-1.5 py-0.5 text-[10px] text-yellow-200"
          >
            Aura +{Math.round(LORD_AURA_ATTACK_BONUS * 100)} % attaque
          </span>
        </div>

        <button
          type="button"
          onClick={toggleCameraMode}
          disabled={!hero.alive && !embodied}
          className="flex items-center justify-between rounded-sm border border-amber-600/70 bg-gradient-to-b from-amber-900/60 to-stone-900/80 px-3 py-1.5 font-display text-xs tracking-[0.2em] text-amber-100 transition hover:border-amber-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>{embodied ? "VUE STRATÉGIQUE" : "VUE INCARNÉE"}</span>
          <kbd className="rounded-sm border border-amber-700/80 bg-black/40 px-1.5 text-[10px] text-amber-300">V</kbd>
        </button>
      </ForgedPanel>
    </div>
  );
}
