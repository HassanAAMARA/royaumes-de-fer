"use client";

import {
  ARMY_ROLE_LABELS,
  getUnitCost,
  getUpkeepPerTick,
  LORD_AURA_ATTACK_BONUS,
  lordAuraCovers,
  MAX_ARMIES_PER_LORD,
  maxEscortArmies,
  reinforceCost,
  RESOURCE_IDS,
  RESOURCES,
  SEATS,
  TICKS_PER_MINUTE,
  UNIT_TYPES,
  UNITS,
  upkeepMultiplier,
  type ArmyRole,
  type Lord,
  type SeatId,
  type UnitType,
} from "@realms/shared";
import { useSettingsStore } from "@/stores/settingsStore";
import { armiesOf, selectEscortCount, useWorldStore } from "@/stores/worldStore";
import { CastleUpgrades } from "./CastleUpgrades";
import { formatRate } from "./format";
import { ResourceIcon } from "./icons";
import { UnitIcon } from "./UnitIcon";
import { ForgedPanel } from "./ui/ForgedPanel";

interface RecruitCardProps {
  unit: UnitType;
  me: Lord;
  oathbreaker: boolean;
  armyCapReached: boolean;
  hotkey: number;
}

function RecruitCard({ unit, me, oathbreaker, armyCapReached, hotkey }: RecruitCardProps) {
  const send = useWorldStore((s) => s.send);
  const def = UNITS[unit];
  const cost = getUnitCost(unit, me.house, { oathbreaker });
  const affordable = RESOURCE_IDS.every((id) => me.resources[id] >= (cost[id] ?? 0));
  const disabled = !affordable || armyCapReached;

  return (
    <button
      type="button"
      onClick={() => send({ type: "recruit", unit })}
      disabled={disabled}
      title={`${def.label} · ${def.size} soldats · Attaque ${def.attack} · Défense ${def.defense} · Portée ${def.range} · Vitesse ${def.speed}`}
      className={`group relative flex w-44 flex-col gap-1 rounded-[3px] border px-3 py-2 text-left transition ${
        disabled
          ? "cursor-not-allowed border-stone-700 bg-black/30 opacity-60"
          : "border-[#6b5434] bg-[linear-gradient(180deg,rgba(80,62,38,0.6),rgba(30,24,16,0.6))] hover:border-amber-400 hover:bg-[linear-gradient(180deg,rgba(120,90,50,0.7),rgba(40,30,18,0.7))]"
      }`}
    >
      <span className="absolute right-1.5 top-1 rounded-sm border border-stone-600 px-1 text-[9px] text-stone-400">{hotkey}</span>
      <div className="flex items-center gap-2">
        <UnitIcon unit={unit} className="h-8 w-8 shrink-0" />
        <div className="leading-tight">
          <div className="font-display text-sm tracking-wider text-amber-100">{def.label}</div>
          <div className="text-[10px] text-stone-400">{def.size} soldats</div>
        </div>
      </div>
      <div className="flex items-center gap-2 text-[11px] tabular-nums">
        {RESOURCE_IDS.filter((id) => cost[id] !== undefined).map((id) => (
          <span key={id} className={`flex items-center gap-0.5 ${me.resources[id] < (cost[id] ?? 0) ? "text-red-400" : "text-stone-200"}`}>
            <ResourceIcon id={id} className="h-3.5 w-3.5" />
            {cost[id]}
          </span>
        ))}
        {oathbreaker && <span className="text-[9px] text-red-400">+25 %</span>}
      </div>
      <div className="text-[10px] text-stone-400">
        Entretien <span className="text-amber-200/90">−{formatRate(def.upkeepPerTick * TICKS_PER_MINUTE)} Vivres/min</span>
      </div>
    </button>
  );
}

const STATUS_LABEL = { besieging: "À l'assaut", fighting: "Au combat", moving: "En marche", idle: "Au repos" };

/** Couronne (suite du Seigneur) ou bouclier (garde du château). */
function RoleIcon({ role, className }: { role: ArmyRole; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      {role === "escort" ? (
        <path d="M3 18h18l1-11-5 4-5-7-5 7-5-4 1 11Zm1 2h16v2H4v-2Z" />
      ) : (
        <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Zm0 2.2 6 2.2V11c0 3.9-2.5 7.4-6 8.8-3.5-1.4-6-4.9-6-8.8V6.4l6-2.2Z" />
      )}
    </svg>
  );
}

function SelectedArmyPanel({ me }: { me: Lord }) {
  const army = useWorldStore((s) => (s.selectedArmyId ? s.snapshot?.armies[s.selectedArmyId] : undefined));
  const chased = useWorldStore((s) => {
    const targetId = army?.chaseTargetId;
    const target = targetId ? s.snapshot?.armies[targetId] : undefined;
    return target ? `${UNITS[target.unit].label} de la Maison ${s.snapshot?.lords[target.ownerId]?.house.name ?? "inconnue"}` : null;
  });
  const selectArmy = useWorldStore((s) => s.selectArmy);
  const send = useWorldStore((s) => s.send);
  const inAura = useWorldStore((s) => (army && s.snapshot ? lordAuraCovers(s.snapshot, army.ownerId, army.x, army.z) : false));
  const escortCount = useWorldStore(selectEscortCount);
  const heroAlive = useWorldStore((s) => !!(s.playerId && s.snapshot?.heroes[s.playerId]?.alive));
  if (!army) return null;

  const escort = army.role === "escort";
  const maxEscort = maxEscortArmies(me);
  const escortFull = !escort && escortCount >= maxEscort;
  const roleBlocked = army.ownerId !== me.id || (!escort && (!heroAlive || escortFull));
  const roleTitle = escort
    ? "Renvoie ce régiment défendre le château, devant la porte."
    : !heroAlive
      ? "Votre Seigneur est tombé : nul ne peut le suivre pour l'instant."
      : escortFull
        ? `La suite du Seigneur est au complet (${maxEscort} régiments) : renvoyez-en un au château d'abord.`
        : "Ce régiment suit le Seigneur en formation et attaque la même cible que lui.";

  const def = UNITS[army.unit];
  const ratio = army.count / def.size;
  const wounded = army.ownerId === me.id && Math.ceil(army.count) < def.size;
  const refill = reinforceCost(army.unit, army.count, me.upgrades.barracks);
  const refillAffordable = RESOURCE_IDS.every((id) => me.resources[id] >= (refill[id] ?? 0));
  const status = army.besieging ? "besieging" : army.fighting ? "fighting" : army.moving ? "moving" : "idle";
  const mission = army.siegeTargetId
    ? `Siège de ${SEATS[army.siegeTargetId as SeatId]?.name ?? "?"}`
    : chased
      ? `Poursuite : ${chased}`
      : null;

  return (
    <ForgedPanel className="pointer-events-auto flex items-center gap-3 px-4 py-2">
      <UnitIcon unit={army.unit} className="h-9 w-9" />
      <div className="w-48 leading-tight">
        <div className="flex items-baseline justify-between">
          <span className="font-display text-sm tracking-wider text-amber-100">{def.label}</span>
          <span
            className={`text-[10px] ${status === "fighting" || status === "besieging" ? "text-red-400" : status === "moving" ? "text-amber-300" : "text-stone-400"}`}
          >
            {STATUS_LABEL[status]}
          </span>
        </div>
        <div className={`flex items-center gap-1 text-[10px] ${escort ? "text-yellow-300" : "text-sky-200/90"}`}>
          <RoleIcon role={army.role} className="h-3 w-3" />
          {ARMY_ROLE_LABELS[army.role]}
        </div>
        {mission && <div className="truncate text-[10px] text-orange-300">{mission}</div>}
        {inAura && <div className="text-[10px] text-yellow-300">♛ Aura du Seigneur : +{Math.round(LORD_AURA_ATTACK_BONUS * 100)} % attaque</div>}
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60">
          <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${Math.max(2, ratio * 100)}%` }} />
        </div>
        <div className="mt-0.5 text-[10px] tabular-nums text-stone-400">
          {Math.ceil(army.count)} / {def.size} soldats
        </div>
      </div>
      <div className="max-w-52 text-[10px] leading-snug text-stone-400">
        <span className="text-amber-200">Clic droit</span> sur la carte pour marcher, sur un régiment ennemi pour le poursuivre, sur un château
        ennemi pour l&apos;assiéger.
      </div>
      <button
        type="button"
        disabled={roleBlocked}
        onClick={() => send({ type: "setRole", armyId: army.id, role: escort ? "garrison" : "escort" })}
        title={roleTitle}
        className={`flex flex-col items-center gap-0.5 rounded-sm border px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
          escort
            ? "border-sky-500/70 bg-sky-950/50 text-sky-100 hover:border-sky-300 hover:bg-sky-900/60"
            : "border-yellow-500/70 bg-yellow-950/40 text-yellow-100 hover:border-yellow-300 hover:bg-yellow-900/50"
        }`}
      >
        <RoleIcon role={escort ? "garrison" : "escort"} className="h-4 w-4" />
        {escort ? "Garder le château" : "Suivre le Seigneur"}
        {!escort && (
          <span className="text-[9px] font-normal tabular-nums text-stone-400">
            Suite {escortCount} / {maxEscort}
          </span>
        )}
      </button>
      {wounded && (
        <button
          type="button"
          disabled={army.fighting || !refillAffordable}
          onClick={() => send({ type: "reinforce", armyId: army.id })}
          title={
            army.fighting
              ? "Impossible d'envoyer des renforts à un régiment au combat : dégagez-le d'abord."
              : "Complète immédiatement le régiment (amélioration Renforts du château : −15 % par niveau)."
          }
          className="flex flex-col items-center gap-0.5 rounded-sm border border-emerald-500/70 bg-emerald-950/40 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 transition hover:border-emerald-300 hover:bg-emerald-900/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Renforts
          <span className="flex items-center gap-1.5 text-[10px] font-normal tabular-nums">
            {RESOURCE_IDS.filter((id) => refill[id] !== undefined).map((id) => (
              <span key={id} className={`flex items-center gap-0.5 ${me.resources[id] < (refill[id] ?? 0) ? "text-red-400" : "text-stone-200"}`}>
                <ResourceIcon id={id} className="h-3 w-3" />
                {refill[id]}
              </span>
            ))}
          </span>
        </button>
      )}
      {me.exiled && (
        <button
          type="button"
          disabled={army.moving}
          onClick={() => send({ type: "moveCamp", armyId: army.id })}
          title="Le campement d'exil (lieu de recrutement) est déplacé à la position de ce régiment."
          className="rounded-sm border border-amber-600/70 bg-amber-900/40 px-2 py-1 text-[10px] text-amber-100 hover:bg-amber-700/60 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Déplacer le campement ici
        </button>
      )}
      <button
        type="button"
        onClick={() => selectArmy(null)}
        className="rounded-sm px-2 py-1 text-[10px] text-stone-400 hover:bg-stone-700 hover:text-stone-200"
      >
        Échap
      </button>
    </ForgedPanel>
  );
}

/** Barre repliée : un bouton par unité (touches 1 à 3), le coût détaillé en infobulle. */
function CompactRecruitButton({ unit, me, oathbreaker, armyCapReached, hotkey }: RecruitCardProps) {
  const send = useWorldStore((s) => s.send);
  const def = UNITS[unit];
  const cost = getUnitCost(unit, me.house, { oathbreaker });
  const affordable = RESOURCE_IDS.every((id) => me.resources[id] >= (cost[id] ?? 0));
  const costLabel = RESOURCE_IDS.filter((id) => cost[id] !== undefined)
    .map((id) => `${cost[id]} ${RESOURCES[id].label}`)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={() => send({ type: "recruit", unit })}
      disabled={!affordable || armyCapReached}
      title={`${def.label} (${def.size} soldats) : ${costLabel}`}
      className="relative rounded-[3px] border border-[#6b5434] bg-black/30 p-1 transition hover:border-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
    >
      <UnitIcon unit={unit} className="h-7 w-7" />
      <span className="absolute -right-1 -top-1 rounded-sm border border-stone-600 bg-black/80 px-0.5 text-[9px] leading-tight text-stone-300">{hotkey}</span>
    </button>
  );
}

export function ActionBar({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const armyCount = useWorldStore((s) => armiesOf(s.snapshot, s.playerId).length);
  const upkeepPerTick = useWorldStore((s) => getUpkeepPerTick(armiesOf(s.snapshot, s.playerId))) * upkeepMultiplier(gameTimeMs);
  const open = useSettingsStore((s) => s.recruitOpen);
  const toggle = useSettingsStore((s) => s.toggleRecruit);
  const oathbreaker = me.oathbreakerUntilMs > gameTimeMs;
  const armyCapReached = armyCount >= MAX_ARMIES_PER_LORD;
  const cards = UNIT_TYPES.map((unit, i) => ({ unit, me, oathbreaker, armyCapReached, hotkey: i + 1 }));
  const host = (
    <span>
      Ost : <span className={`tabular-nums ${armyCapReached ? "text-red-400" : "text-amber-100"}`}>{armyCount}</span> / {MAX_ARMIES_PER_LORD}
    </span>
  );

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2">
      <SelectedArmyPanel me={me} />
      <CastleUpgrades me={me} />
      {open ? (
        <>
          <ForgedPanel className="pointer-events-auto flex items-stretch gap-2 px-3 py-2.5">
            <button
              type="button"
              onClick={toggle}
              title="Replier la barre de recrutement"
              className="flex flex-col justify-center rounded-sm pr-2 text-left leading-tight hover:bg-white/5"
            >
              <span className="font-display text-[10px] tracking-[0.25em] text-stone-400">LEVER</span>
              <span className="font-display text-[10px] tracking-[0.25em] text-stone-400">UN RÉGIMENT ▾</span>
            </button>
            {cards.map((card) => (
              <RecruitCard key={card.unit} {...card} />
            ))}
            <div className="flex flex-col justify-center border-l border-[#4a3b26] pl-3 text-[11px] leading-relaxed text-stone-300">
              {host}
              <span>
                Entretien : <span className="tabular-nums text-amber-200">−{formatRate(upkeepPerTick * TICKS_PER_MINUTE)}</span> Vivres/min
              </span>
            </div>
          </ForgedPanel>
          <div className="mb-1 max-w-[min(64rem,78vw)] rounded-full border border-white/5 bg-black/60 px-4 py-1 text-center text-[11px] leading-snug tracking-wide text-stone-100/90 shadow-[0_2px_10px_rgba(0,0,0,0.6)] [text-shadow:0_1px_2px_#000]">
            Clic gauche : sélectionner · Clic droit : marcher, poursuivre ou assiéger · Glisser : pivoter ou déplacer la vue · Molette : zoom · V :
            Vue Incarnée · H : masquer l&apos;interface
          </div>
        </>
      ) : (
        <ForgedPanel className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5">
          <button
            type="button"
            onClick={toggle}
            title="Déplier la barre de recrutement"
            className="rounded-sm px-1 font-display text-[10px] tracking-[0.2em] text-stone-400 hover:bg-white/5 hover:text-stone-200"
          >
            RECRUTER ▸
          </button>
          {cards.map((card) => (
            <CompactRecruitButton key={card.unit} {...card} />
          ))}
          <span className="pl-1 text-[11px] text-stone-300">{host}</span>
        </ForgedPanel>
      )}
    </div>
  );
}
