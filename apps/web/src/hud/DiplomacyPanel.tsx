"use client";

import {
  BETRAYAL_ATTACK_BONUS,
  BETRAYAL_FRENZY_MS,
  castlesOf,
  findTreatyBetween,
  OATHBREAKER_MS,
  PACT_INFLUENCE_COST,
  PACT_PROPOSAL_TTL_MS,
  pactInfluenceCost,
  SEAT_IDS,
  SEATS,
  VENDETTA_BONUS_GOLD,
  VENDETTA_BONUS_INFLUENCE,
  type Lord,
  type SeatId,
  type Treaty,
} from "@realms/shared";
import { useState } from "react";
import { HouseShield } from "@/heraldry/HouseShield";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorldStore } from "@/stores/worldStore";
import { formatDuration } from "./format";
import { ForgedPanel } from "./ui/ForgedPanel";
import { VendettaIcon } from "./VendettaIcon";

const minutes = (ms: number) => Math.round(ms / 60_000);
const seconds = (ms: number) => Math.round(ms / 1000);

interface LordRowProps {
  me: Lord;
  lord: Lord;
  treaty: Treaty | undefined;
  armyCount: number;
  castleIds: SeatId[];
  gameTimeMs: number;
}

function LordRow({ me, lord, treaty, armyCount, castleIds, gameTimeMs }: LordRowProps) {
  const focusCamera = useWorldStore((s) => s.focusCamera);
  const send = useWorldStore((s) => s.send);
  const [confirming, setConfirming] = useState(false);
  const oathbreaker = lord.oathbreakerUntilMs > gameTimeMs;
  const iAmOathbreaker = me.oathbreakerUntilMs > gameTimeMs;
  const pactCost = pactInfluenceCost(me.house);
  const canAfford = me.resources.influence >= pactCost;
  const allied = treaty?.status === "active";
  const sworn = me.swornEnemyId === lord.id;

  return (
    <li
      className={`rounded-[3px] border px-2.5 py-2 transition ${
        sworn
          ? "border-red-500/80 bg-red-950/40 shadow-[0_0_12px_rgba(220,38,38,0.35)]"
          : allied
            ? "border-amber-400/70 bg-amber-950/30 shadow-[0_0_12px_rgba(242,193,78,0.25)]"
            : "border-[#4a3b26] bg-black/25"
      }`}
    >
      <div className="flex items-center gap-2">
        <HouseShield heraldry={lord.house} title={`Blason de la Maison ${lord.house.name}`} className="h-9 w-9 shrink-0" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-display text-[13px] tracking-wide text-amber-100">{lord.house.name}</span>
            <span
              className={`rounded-sm px-1 text-[9px] uppercase tracking-wider ${
                lord.kind === "player" ? "bg-emerald-900/80 text-emerald-200" : "bg-stone-700/80 text-stone-300"
              }`}
            >
              {lord.kind === "player" ? "Joueur" : "Seigneur IA"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => (lord.exiled ? focusCamera(lord.campX, lord.campZ) : castleIds[0] && focusCamera(SEATS[castleIds[0]].x, SEATS[castleIds[0]].z))}
            title="Centrer la vue"
            className="text-left text-[10px] text-stone-400 hover:text-stone-200"
          >
            {lord.exiled ? (
              <span className="font-semibold text-orange-300">En exil</span>
            ) : (
              <>
                {castleIds.map((id) => SEATS[id].name).join(", ")}
                {castleIds.length > 1 && <span className="text-emerald-300"> ({castleIds.length} châteaux)</span>}
              </>
            )}{" "}
            · {armyCount} régiment{armyCount > 1 ? "s" : ""}
            {oathbreaker && <span className="ml-1 font-semibold text-red-400">· PARJURE</span>}
          </button>
        </div>
      </div>

      {sworn && (
        <div
          className="mt-1.5 flex items-center gap-1.5 rounded-sm border border-red-600/70 bg-red-950/70 px-2 py-1 text-[11px] text-red-100"
          title="Abattez son Seigneur, reprenez le château perdu ou anéantissez sa Maison."
        >
          <VendettaIcon className="h-5 w-5 shrink-0 animate-pulse text-red-400" />
          <span>
            <b className="font-display tracking-widest">ENNEMI JURÉ</b>
            {me.swornCastleId ? ` · reprenez ${SEATS[me.swornCastleId as SeatId].name}` : " · abattez son Seigneur"}
            <span className="text-red-300/90">
              {" "}
              (+{VENDETTA_BONUS_GOLD} Or, +{VENDETTA_BONUS_INFLUENCE} Influence)
            </span>
          </span>
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {!treaty && (
          <button
            type="button"
            disabled={!canAfford}
            onClick={() => send({ type: "proposePact", targetId: lord.id })}
            title={
              lord.kind === "ai" && iAmOathbreaker
                ? "Les seigneurs IA refusent de pactiser avec un Parjure."
                : "Alliance : vos armées cessent de s'affronter. Un faisceau doré relie vos châteaux."
            }
            className="rounded-sm border border-amber-600/70 bg-amber-900/40 px-2 py-0.5 text-[11px] text-amber-100 transition hover:bg-amber-700/60 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Proposer un Pacte de Sang{" "}
            <span className="text-amber-300/80" title={pactCost < PACT_INFLUENCE_COST ? "Charismatique : -30 % d'Influence" : undefined}>
              ({pactCost} Influence{pactCost < PACT_INFLUENCE_COST ? " ★" : ""})
            </span>
          </button>
        )}

        {treaty?.status === "pending" && treaty.proposerId === me.id && (
          <span className="text-[11px] italic text-stone-400">
            Proposition envoyée · expire dans {formatDuration(PACT_PROPOSAL_TTL_MS - (gameTimeMs - treaty.sinceMs))}
          </span>
        )}

        {treaty?.status === "pending" && treaty.targetId === me.id && (
          <>
            <span className="animate-pulse text-[11px] text-amber-200">Vous propose un Pacte de Sang</span>
            <button
              type="button"
              onClick={() => send({ type: "respondPact", treatyId: treaty.id, accept: true })}
              className="rounded-sm bg-emerald-800 px-2 py-0.5 text-[11px] text-emerald-50 hover:bg-emerald-700"
            >
              Accepter
            </button>
            <button
              type="button"
              onClick={() => send({ type: "respondPact", treatyId: treaty.id, accept: false })}
              className="rounded-sm bg-stone-700 px-2 py-0.5 text-[11px] text-stone-200 hover:bg-stone-600"
            >
              Refuser
            </button>
          </>
        )}

        {allied && !confirming && (
          <>
            <span className="font-display text-[11px] tracking-wider text-amber-300">Lié par le sang</span>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="ml-auto rounded-sm border border-red-700 bg-red-950/70 px-2 py-0.5 font-display text-[11px] tracking-widest text-red-200 hover:bg-red-800"
            >
              TRAHIR
            </button>
          </>
        )}

        {allied && confirming && (
          <div className="w-full rounded-sm border border-red-700/80 bg-red-950/60 p-2 text-[11px] text-red-100">
            <p>
              Rompre le serment ? Vos armées gagnent <b>+{Math.round(BETRAYAL_ATTACK_BONUS * 100)} % d&apos;attaque</b> pendant{" "}
              {seconds(BETRAYAL_FRENZY_MS)} s, mais vous serez <b>Parjure</b> pendant {minutes(OATHBREAKER_MS)} min.
            </p>
            <div className="mt-1.5 flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  send({ type: "betray", treatyId: treaty.id });
                  setConfirming(false);
                }}
                className="rounded-sm bg-red-700 px-2 py-0.5 font-display tracking-widest text-white hover:bg-red-600"
              >
                TRAHIR
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-sm bg-stone-700 px-2 py-0.5 text-stone-200 hover:bg-stone-600"
              >
                Garder la foi
              </button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

export function DiplomacyPanel({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const open = useSettingsStore((s) => s.diplomacyOpen);
  const toggle = useSettingsStore((s) => s.toggleDiplomacy);
  const lords = useWorldStore((s) => s.snapshot?.lords);
  const treaties = useWorldStore((s) => s.snapshot?.treaties);
  const castles = useWorldStore((s) => s.snapshot?.castles);
  const armyCounts = useWorldStore((s) => {
    const counts: Record<string, number> = {};
    for (const army of Object.values(s.snapshot?.armies ?? {})) counts[army.ownerId] = (counts[army.ownerId] ?? 0) + 1;
    return JSON.stringify(counts);
  });
  if (!lords || !treaties) return null;

  const counts = JSON.parse(armyCounts) as Record<string, number>;
  const castleIdsOf = (lordId: string) => castlesOf(castles ?? {}, lordId).map((c) => c.id);
  // Toutes les Maisons en lice, y compris les Héritiers en exil (listés en dernier).
  const others = Object.values(lords)
    .filter((l) => l.id !== me.id)
    .sort((a, b) => Number(a.exiled) - Number(b.exiled) || SEAT_IDS.indexOf(a.seatId) - SEAT_IDS.indexOf(b.seatId));
  const pendingForMe = Object.values(treaties).filter((t) => t.status === "pending" && t.targetId === me.id).length;
  const swornAlive = Boolean(me.swornEnemyId && lords[me.swornEnemyId]);

  return (
    <div className="pointer-events-none absolute right-4 top-40 z-50 w-80">
      <ForgedPanel className="pointer-events-auto px-3 py-2.5">
        <button type="button" onClick={toggle} className="flex w-full items-center justify-between">
          <span className="font-display text-xs tracking-[0.3em] text-amber-100">DIPLOMATIE</span>
          <span className="flex items-center gap-2 text-[10px] text-stone-400">
            {swornAlive && <VendettaIcon className="h-4 w-4 animate-pulse text-red-400" />}
            {pendingForMe > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-black">{pendingForMe}</span>}
            {open ? "▾" : "▸"}
          </span>
        </button>
        {open && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {others.map((lord) => (
              <LordRow
                key={lord.id}
                me={me}
                lord={lord}
                treaty={findTreatyBetween(treaties, me.id, lord.id)}
                armyCount={counts[lord.id] ?? 0}
                castleIds={castleIdsOf(lord.id)}
                gameTimeMs={gameTimeMs}
              />
            ))}
          </ul>
        )}
      </ForgedPanel>
    </div>
  );
}
