"use client";

import {
  ESCORT_CALL_RADIUS,
  heroDisplayName,
  LORD_AURA_ATTACK_BONUS,
  LORD_AURA_RADIUS,
  LORD_TRAITS,
  maxEscortArmies,
  RELICS,
  type Lord,
} from "@realms/shared";
import { focusMyCastle } from "@/game/camera/focusHome";
import { toggleEscort } from "@/game/lord/escort";
import { HouseShield } from "@/heraldry/HouseShield";
import { selectEscortCount, selectMyHero, useWorldStore } from "@/stores/worldStore";
import { CombatGauges } from "./CombatGauges";
import { formatDuration } from "./format";
import { ForgedPanel } from "./ui/ForgedPanel";

/** Suite du Seigneur : compteur et bascule « appeler » / « renvoyer au château » (touche G). */
function EscortRow({ alive, max }: { alive: boolean; max: number }) {
  const count = useWorldStore(selectEscortCount);
  const calling = count === 0;
  return (
    <div className="flex items-center justify-between gap-2 rounded-sm border border-[#4a3b26] bg-black/30 px-2 py-1">
      <span
        title={`Jusqu'à ${max} régiments suivent le Seigneur en formation et attaquent la même cible que lui. Les autres gardent le château.`}
        className="cursor-help text-[11px] text-stone-300"
      >
        <span className="text-yellow-300">♛</span> Suite :{" "}
        <span className={`tabular-nums ${count > 0 ? "text-amber-100" : "text-stone-400"}`}>
          {count} / {max}
        </span>
      </span>
      <button
        type="button"
        onClick={toggleEscort}
        disabled={!alive}
        title={calling ? `Appelle en escorte les régiments à moins de ${ESCORT_CALL_RADIUS} pas du Seigneur.` : "Renvoie toute la suite défendre le château."}
        className="flex items-center gap-1.5 rounded-sm border border-amber-700/70 bg-amber-950/40 px-2 py-0.5 text-[10px] text-amber-100 transition hover:border-amber-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {calling ? "Appeler la suite" : "Renvoyer au château"}
        <kbd className="rounded-sm border border-amber-700/80 bg-black/40 px-1 text-[9px] text-amber-300">G</kbd>
      </button>
    </div>
  );
}

/** Portrait du Seigneur incarné : traits, santé, et bascule Vue Stratégique ↔ Vue Incarnée (V). */
export function LordPanel({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const hero = useWorldStore(selectMyHero);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const heroSelected = useWorldStore((s) => s.heroSelected);
  const toggleCameraMode = useWorldStore((s) => s.toggleCameraMode);
  const selectHero = useWorldStore((s) => s.selectHero);
  const focusCamera = useWorldStore((s) => s.focusCamera);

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
            {embodied && hero.alive && <CombatGauges stamina={hero.stamina} />}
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

        {me.relics.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {me.relics.map((relic) => (
              <span
                key={relic}
                title={`Relique : ${RELICS[relic].effect}, jusqu'à la fin de la partie.`}
                className="cursor-help rounded-sm border border-fuchsia-400/60 bg-fuchsia-950/40 px-1.5 py-0.5 text-[10px] text-fuchsia-100 shadow-[0_0_6px_rgba(217,70,239,0.35)]"
              >
                ✦ {RELICS[relic].label}
              </span>
            ))}
          </div>
        )}

        <EscortRow alive={hero.alive} max={maxEscortArmies(me)} />

        <button
          type="button"
          onClick={focusMyCastle}
          title={me.exiled ? "Relever la vue et la ramener sur votre campement d'exil." : "Relever la vue et la ramener sur votre château, au-dessus des arbres."}
          className="flex items-center justify-between rounded-sm border border-sky-700/60 bg-sky-950/40 px-3 py-1.5 text-[11px] text-sky-100 transition hover:border-sky-400 hover:text-white"
        >
          <span>{me.exiled ? "Mon campement" : "Mon château"}</span>
          {/* En Vue Incarnée, C lève la garde. */}
          {!embodied && <kbd className="rounded-sm border border-sky-700/80 bg-black/40 px-1.5 text-[10px] text-sky-300">C</kbd>}
        </button>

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
