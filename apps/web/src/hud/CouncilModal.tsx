"use client";

import {
  COUNCIL_TTL_MS,
  councilCost,
  councilText,
  describeCouncilEffect,
  findMissingResource,
  getDilemma,
  hasTrait,
  heroDisplayName,
  LORD_TRAITS,
  resolveChoiceEffect,
  type CouncilChoice,
  type Lord,
} from "@realms/shared";
import { useState } from "react";
import { selectMyHero, useWorldStore } from "@/stores/worldStore";
import { formatDuration } from "./format";

const TONE_CLASS = { gain: "text-emerald-800", cost: "text-red-800", neutral: "text-stone-700" };

/** Fenêtre parchemin du Conseil Restreint : un dilemme, deux décisions concrètes. */
export function CouncilModal({ me, gameTimeMs }: { me: Lord; gameTimeMs: number }) {
  const send = useWorldStore((s) => s.send);
  const generation = useWorldStore((s) => selectMyHero(s)?.generation ?? 1);
  const [collapsedId, setCollapsedId] = useState<string | null>(null);
  const dilemma = me.councilId ? getDilemma(me.councilId) : undefined;
  if (!dilemma) return null;

  const remaining = me.councilExpiresMs - gameTimeMs;
  const lordName = heroDisplayName(me.house.lord.name, generation);

  if (collapsedId === dilemma.id) {
    return (
      <button
        type="button"
        onClick={() => setCollapsedId(null)}
        className="pointer-events-auto absolute left-1/2 top-48 z-50 -translate-x-1/2 animate-pulse rounded-[3px] border border-[#8a6a3a] bg-[linear-gradient(180deg,#e9dcb8,#cdb88a)] px-4 py-1.5 font-display text-xs font-bold tracking-[0.25em] text-stone-900 shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
      >
        ✉ LE CONSEIL RESTREINT ATTEND · {formatDuration(remaining)}
      </button>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-[55] flex items-center justify-center bg-black/25">
      <section
        key={dilemma.id}
        role="dialog"
        aria-labelledby="council-title"
        className="pointer-events-auto relative w-[min(640px,92vw)] origin-top animate-parchment-unroll rounded-[4px] border-2 border-[#7a5a2e] bg-[radial-gradient(ellipse_at_center,#f1e4c3_0%,#e2cf9f_70%,#cdb27a_100%)] px-8 pb-6 pt-7 text-stone-900 shadow-[0_20px_60px_rgba(0,0,0,0.7),inset_0_0_40px_rgba(120,80,30,0.35)]"
      >
        {/* Rouleaux du parchemin */}
        <div className="absolute -top-3 left-3 right-3 h-5 rounded-full border border-[#6b4a22] bg-[linear-gradient(180deg,#c9a66b,#8a6634)] shadow-md" />
        <div className="absolute -bottom-3 left-3 right-3 h-5 rounded-full border border-[#6b4a22] bg-[linear-gradient(180deg,#c9a66b,#8a6634)] shadow-md" />

        {/* Sceau de cire aux couleurs de la Maison */}
        <div
          className="absolute -right-4 -top-4 flex h-14 w-14 items-center justify-center rounded-full border-2 font-display text-lg font-bold shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
          style={{ background: me.house.primaryColor, borderColor: me.house.secondaryColor, color: me.house.secondaryColor }}
        >
          ♛
        </div>

        <header className="text-center">
          <p className="font-display text-[11px] tracking-[0.5em] text-[#7a4b1e]">CONSEIL RESTREINT</p>
          <h2 id="council-title" className="mt-1 font-display text-2xl font-bold tracking-wider text-[#3b2410]">
            {dilemma.title}
          </h2>
          <div className="mx-auto mt-2 h-px w-48 bg-gradient-to-r from-transparent via-[#7a5a2e] to-transparent" />
        </header>

        <p className="mt-4 text-center text-[15px] italic leading-relaxed text-stone-800">« {councilText(dilemma, lordName)} »</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {dilemma.choices.map((choice, index) => (
            <ChoiceButton key={choice.label} me={me} choice={choice} index={index as 0 | 1} onChoose={() => send({ type: "councilChoice", councilId: dilemma.id, choice: index as 0 | 1 })} />
          ))}
        </div>

        <footer className="mt-4 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#a88a55]/40">
            <div className="h-full bg-[#7a4b1e] transition-[width] duration-500" style={{ width: `${Math.max(0, (remaining / COUNCIL_TTL_MS) * 100)}%` }} />
          </div>
          <span className="text-xs tabular-nums text-[#6b4a22]">Le Conseil se disperse dans {formatDuration(remaining)}</span>
          <button
            type="button"
            onClick={() => setCollapsedId(dilemma.id)}
            className="rounded-sm border border-[#8a6a3a] px-2 py-0.5 text-xs text-[#5a3a18] hover:bg-[#8a6a3a]/15"
          >
            Plus tard
          </button>
        </footer>
      </section>
    </div>
  );
}

function ChoiceButton({ me, choice, index, onChoose }: { me: Lord; choice: CouncilChoice; index: 0 | 1; onChoose: () => void }) {
  const effect = resolveChoiceEffect(choice, me.house);
  const missing = findMissingResource(me.resources, councilCost(effect));
  const bonus = choice.traitBonus && hasTrait(me.house, choice.traitBonus.trait) ? LORD_TRAITS[choice.traitBonus.trait].label : null;

  return (
    <button
      type="button"
      onClick={onChoose}
      disabled={!!missing}
      className="group flex flex-col gap-1.5 rounded-[3px] border border-[#8a6a3a] bg-[#fbf3dc]/60 p-3 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:border-[#5a3a18] enabled:hover:bg-[#fff8e4] enabled:hover:shadow-[0_6px_16px_rgba(90,58,24,0.35)] disabled:cursor-not-allowed disabled:opacity-55"
    >
      <span className="flex items-baseline gap-2">
        <span className="font-display text-lg font-bold text-[#7a4b1e]">{index + 1}.</span>
        <span className="font-display text-[15px] font-bold leading-tight text-[#3b2410]">{choice.label}</span>
      </span>
      <ul className="space-y-0.5 pl-5 text-[13px]">
        {describeCouncilEffect(effect).map((line) => (
          <li key={line.text} className={TONE_CLASS[line.tone]}>
            {line.text}
          </li>
        ))}
      </ul>
      {bonus && <span className="pl-5 text-[11px] font-semibold text-[#8a5a12]">★ Bonus de votre Seigneur {bonus}</span>}
      {missing && <span className="pl-5 text-[11px] font-semibold text-red-800">Il vous manque {missing}</span>}
    </button>
  );
}
