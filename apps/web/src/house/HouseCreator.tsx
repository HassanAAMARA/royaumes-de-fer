"use client";

import {
  BONUS_OPTIONS,
  describeBonus,
  PRESET_HOUSES,
  SEAT_IDS,
  SIGIL_IDS,
  getPresetHouseForSeat,
  LORD_NAME_MAX,
  LORD_NAME_MIN,
  LORD_TRAIT_COUNT,
  LORD_TRAIT_IDS,
  LORD_TRAITS,
  type House,
  type LordProfile,
  type LordTraitId,
  type SeatId,
  type SigilId,
} from "@realms/shared";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { getCastleSite } from "@/game/config/world";
import { HouseShield } from "@/heraldry/HouseShield";
import { HERALDIC_COLORS, SIGIL_LABELS } from "@/heraldry/sigils";
import { ForgedPanel } from "@/hud/ui/ForgedPanel";
import { useHouseStore } from "@/stores/houseStore";

type Choice = { kind: "preset"; id: string } | { kind: "custom" };

interface CustomDraft {
  name: string;
  motto: string;
  primaryColor: string;
  secondaryColor: string;
  sigil: SigilId;
  bonusIndex: number;
  seatId: SeatId;
}

const DEFAULT_DRAFT: CustomDraft = {
  name: "",
  motto: "",
  primaryColor: "#5b2a6b",
  secondaryColor: "#d8a93a",
  sigil: "star",
  bonusIndex: BONUS_OPTIONS.length - 1,
  seatId: "crown",
};

const NAME_MIN = 2;

function buildCustomHouse(draft: CustomDraft, id: string, lord: LordProfile): House {
  return {
    id,
    name: draft.name.trim() || "Sans-Nom",
    motto: draft.motto.trim() || "Notre heure viendra",
    primaryColor: draft.primaryColor,
    secondaryColor: draft.secondaryColor,
    sigil: draft.sigil,
    bonus: BONUS_OPTIONS[draft.bonusIndex],
    seatId: draft.seatId,
    isCustom: true,
    lord,
  };
}

const LORD_TITLES = ["Lord", "Dame", "Ser"];

function LordSection({
  lord,
  house,
  onChange,
}: {
  lord: LordProfile;
  house: House;
  onChange: (lord: LordProfile) => void;
}) {
  const toggleTrait = (trait: LordTraitId) => {
    if (lord.traits.includes(trait)) return onChange({ ...lord, traits: lord.traits.filter((t) => t !== trait) });
    // Au-delà de deux, le trait choisi en premier cède sa place.
    const traits = lord.traits.length < LORD_TRAIT_COUNT ? [...lord.traits, trait] : [...lord.traits.slice(1), trait];
    onChange({ ...lord, traits });
  };
  const setTitle = (title: string) => {
    const bare = lord.name.replace(new RegExp(`^(${LORD_TITLES.join("|")})\\s+`, "i"), "");
    onChange({ ...lord, name: `${title} ${bare}`.slice(0, LORD_NAME_MAX) });
  };
  const displayName = lord.name.trim() || house.lord.name;

  return (
    <ForgedPanel className="mx-auto mt-8 grid max-w-6xl gap-8 p-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="space-y-5">
        <div>
          <p className="font-display text-xs tracking-[0.4em] text-amber-200/60">CHAPITRE II</p>
          <h2 className="font-display text-2xl tracking-widest text-amber-100">Votre Seigneur</h2>
          <p className="mt-1 text-sm text-stone-400">Celui qui portera la couronne de la Maison {house.name} et que vous incarnerez sur le champ de bataille.</p>
        </div>
        <Field label="PRÉNOM ET TITRE">
          <input
            className={inputClass}
            value={lord.name}
            maxLength={LORD_NAME_MAX}
            placeholder={`ex. ${house.lord.name}`}
            onChange={(e) => onChange({ ...lord, name: e.target.value })}
          />
          <div className="flex gap-1.5">
            {LORD_TITLES.map((title) => (
              <button
                key={title}
                type="button"
                onClick={() => setTitle(title)}
                className="rounded-sm border border-stone-700 px-2 py-0.5 text-xs text-stone-300 transition hover:border-amber-600 hover:text-amber-200"
              >
                {title}
              </button>
            ))}
          </div>
        </Field>

        <div className="flex items-center gap-4 rounded-[3px] border border-amber-900/50 bg-black/40 p-4">
          <HouseShield heraldry={house} title={`Blason de ${house.name}`} className="h-16 w-16 shrink-0 drop-shadow-[0_4px_6px_rgba(0,0,0,0.7)]" />
          <div className="min-w-0">
            <div className="truncate font-display text-xl tracking-wider text-amber-100">♛ {displayName}</div>
            <div className="text-xs text-stone-400">Seigneur de la Maison {house.name}</div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {lord.traits.length === 0 && <span className="text-xs italic text-stone-500">Choisissez deux traits de caractère.</span>}
              {lord.traits.map((trait) => (
                <span key={trait} className="rounded-sm border border-amber-700/60 bg-amber-950/40 px-1.5 py-0.5 text-[11px] text-amber-200">
                  {LORD_TRAITS[trait].label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Field label={`TRAITS DE CARACTÈRE · ${lord.traits.length} / ${LORD_TRAIT_COUNT}`}>
        <div className="grid gap-2 sm:grid-cols-2">
          {LORD_TRAIT_IDS.map((trait) => {
            const def = LORD_TRAITS[trait];
            const active = lord.traits.includes(trait);
            return (
              <button
                key={trait}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTrait(trait)}
                className={`flex flex-col gap-1 rounded-[3px] border p-3 text-left transition ${
                  active
                    ? "border-amber-500 bg-[linear-gradient(180deg,#2d2720,#16130f)] shadow-[0_0_20px_rgba(217,169,58,0.2)]"
                    : "border-stone-700 bg-stone-900/60 hover:border-stone-500"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span className="font-display text-base tracking-wider text-amber-100">{def.label}</span>
                  <span className={`h-3 w-3 rounded-full border ${active ? "border-amber-300 bg-amber-400" : "border-stone-600"}`} />
                </span>
                <span className="text-sm text-amber-300">{def.effect}</span>
                <span className="text-xs italic text-stone-500">{def.flavor}</span>
              </button>
            );
          })}
        </div>
      </Field>
    </ForgedPanel>
  );
}

function HouseCard({
  house,
  selected,
  onSelect,
  subtitle,
}: {
  house: House;
  selected: boolean;
  onSelect: () => void;
  subtitle?: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex flex-col items-center gap-3 rounded-[3px] border p-5 text-center transition ${
        selected
          ? "border-amber-500 bg-[linear-gradient(180deg,#2d2720,#16130f)] shadow-[0_0_30px_rgba(217,169,58,0.25)]"
          : "border-stone-700 bg-stone-900/60 hover:border-stone-500"
      }`}
    >
      <HouseShield heraldry={house} title={`Blason de ${house.name}`} className="h-24 w-24 drop-shadow-[0_4px_6px_rgba(0,0,0,0.7)]" />
      <div className="font-display text-xl tracking-widest text-amber-100">{house.name}</div>
      <div className="text-sm italic text-stone-400">« {house.motto} »</div>
      <div className="text-xs text-stone-500">{subtitle ?? `Siège : ${getCastleSite(house.seatId).name}`}</div>
      <div className="mt-auto rounded-sm border border-amber-900/60 bg-black/40 px-3 py-1.5 text-xs text-amber-300">
        {describeBonus(house.bonus)}
      </div>
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-display text-xs tracking-[0.25em] text-stone-400">{label}</legend>
      {children}
    </fieldset>
  );
}

function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap items-center gap-1.5">
        {HERALDIC_COLORS.map((color) => (
          <button
            key={color.value}
            type="button"
            title={color.name}
            aria-label={color.name}
            aria-pressed={value === color.value}
            onClick={() => onChange(color.value)}
            style={{ background: color.value }}
            className={`h-7 w-7 rounded-sm border transition ${
              value === color.value ? "border-amber-200 ring-2 ring-amber-400/70" : "border-black/70 hover:scale-110"
            }`}
          />
        ))}
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} (libre)`}
          className="h-7 w-9 cursor-pointer rounded-sm border border-black/70 bg-transparent"
        />
      </div>
    </Field>
  );
}

const inputClass =
  "w-full rounded-sm border border-stone-600 bg-black/50 px-3 py-2 text-stone-100 placeholder:text-stone-600 focus:border-amber-500 focus:outline-none";

function CustomHouseForm({
  draft,
  update,
}: {
  draft: CustomDraft;
  update: <K extends keyof CustomDraft>(key: K, value: CustomDraft[K]) => void;
}) {
  const displaced = getPresetHouseForSeat(draft.seatId);

  return (
    <ForgedPanel className="mx-auto mt-8 grid max-w-6xl gap-8 p-6 md:grid-cols-2">
      <div className="space-y-6">
        <Field label="NOM DE LA MAISON">
          <input
            className={inputClass}
            value={draft.name}
            maxLength={24}
            placeholder="ex. Cendreval"
            onChange={(e) => update("name", e.target.value)}
          />
        </Field>
        <Field label="DEVISE">
          <input
            className={inputClass}
            value={draft.motto}
            maxLength={48}
            placeholder="ex. Des cendres, la couronne"
            onChange={(e) => update("motto", e.target.value)}
          />
        </Field>
        <ColorPicker label="COULEUR DE LA BANNIÈRE" value={draft.primaryColor} onChange={(c) => update("primaryColor", c)} />
        <ColorPicker label="COULEUR DU MEUBLE" value={draft.secondaryColor} onChange={(c) => update("secondaryColor", c)} />
      </div>

      <div className="space-y-6">
        <Field label="MEUBLE DU BLASON">
          <div className="flex flex-wrap gap-2">
            {SIGIL_IDS.map((sigil) => (
              <button
                key={sigil}
                type="button"
                title={SIGIL_LABELS[sigil]}
                aria-pressed={draft.sigil === sigil}
                onClick={() => update("sigil", sigil)}
                className={`rounded-sm border p-1 transition ${
                  draft.sigil === sigil ? "border-amber-400 bg-amber-950/40" : "border-stone-700 hover:border-stone-500"
                }`}
              >
                <HouseShield heraldry={{ ...draft, sigil }} title={SIGIL_LABELS[sigil]} className="h-10 w-10" />
              </button>
            ))}
          </div>
        </Field>

        <Field label="BONUS DE DÉPART">
          <div className="grid gap-1.5">
            {BONUS_OPTIONS.map((bonus, index) => (
              <label
                key={describeBonus(bonus)}
                className={`flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-1.5 text-sm transition ${
                  draft.bonusIndex === index ? "border-amber-600 bg-amber-950/30 text-amber-200" : "border-stone-700 text-stone-300 hover:border-stone-500"
                }`}
              >
                <input
                  type="radio"
                  name="bonus"
                  className="accent-amber-500"
                  checked={draft.bonusIndex === index}
                  onChange={() => update("bonusIndex", index)}
                />
                {describeBonus(bonus)}
              </label>
            ))}
          </div>
        </Field>

        <Field label="SIÈGE">
          <div className="flex flex-wrap gap-2">
            {SEAT_IDS.map((seatId) => (
              <button
                key={seatId}
                type="button"
                aria-pressed={draft.seatId === seatId}
                onClick={() => update("seatId", seatId)}
                className={`rounded-sm border px-3 py-1.5 font-display text-sm tracking-wider transition ${
                  draft.seatId === seatId ? "border-amber-500 bg-amber-950/40 text-amber-100" : "border-stone-700 text-stone-300 hover:border-stone-500"
                }`}
              >
                {getCastleSite(seatId).name}
              </button>
            ))}
          </div>
          <p className="text-xs text-stone-500">Vous supplantez la Maison {displaced.name} dans son château.</p>
        </Field>
      </div>
    </ForgedPanel>
  );
}

export function HouseCreator() {
  const router = useRouter();
  const setHouse = useHouseStore((s) => s.setHouse);
  const [choice, setChoice] = useState<Choice>({ kind: "preset", id: PRESET_HOUSES[0].id });
  const [draft, setDraft] = useState<CustomDraft>(DEFAULT_DRAFT);
  const [lord, setLord] = useState<LordProfile>({ name: "", traits: [] });

  const update = <K extends keyof CustomDraft>(key: K, value: CustomDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const finalLord: LordProfile = { name: lord.name.trim(), traits: lord.traits };
  const customPreview = buildCustomHouse(draft, "custom-preview", finalLord);
  const selected =
    choice.kind === "custom" ? customPreview : (PRESET_HOUSES.find((h) => h.id === choice.id) ?? PRESET_HOUSES[0]);
  const houseReady = choice.kind === "preset" || draft.name.trim().length >= NAME_MIN;
  const lordReady = finalLord.name.length >= LORD_NAME_MIN && finalLord.traits.length === LORD_TRAIT_COUNT;
  const canSwear = houseReady && lordReady;

  function swear() {
    const house = choice.kind === "custom" ? buildCustomHouse(draft, `custom-${Date.now().toString(36)}`, finalLord) : { ...selected, lord: finalLord };
    setHouse(house);
    router.push("/play");
  }

  const hint = !houseReady
    ? `Donnez un nom à votre Maison (${NAME_MIN} caractères minimum).`
    : finalLord.name.length < LORD_NAME_MIN
      ? `Nommez votre Seigneur (${LORD_NAME_MIN} caractères minimum).`
      : `Choisissez encore ${LORD_TRAIT_COUNT - finalLord.traits.length} trait(s) de caractère pour votre Seigneur.`;

  return (
    <main className="flex-1 bg-[radial-gradient(ellipse_at_top,#2a2e3a_0%,#0d0e12_70%)] px-6 py-12 text-stone-200">
      <header className="mx-auto max-w-3xl space-y-3 text-center">
        <p className="font-display text-xs tracking-[0.5em] text-amber-200/60">CHAPITRE I</p>
        <h1 className="font-display text-4xl font-bold tracking-widest text-amber-100 sm:text-5xl">Fondez votre Maison</h1>
        <p className="text-stone-400">Prêtez serment à une grande Maison du royaume, ou forgez votre propre lignée.</p>
      </header>

      <section className="mx-auto mt-10 grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRESET_HOUSES.map((house) => (
          <HouseCard
            key={house.id}
            house={house}
            selected={choice.kind === "preset" && choice.id === house.id}
            onSelect={() => setChoice({ kind: "preset", id: house.id })}
          />
        ))}
        <HouseCard
          house={{ ...customPreview, name: draft.name.trim() || "Votre Maison" }}
          subtitle="Maison personnalisée"
          selected={choice.kind === "custom"}
          onSelect={() => setChoice({ kind: "custom" })}
        />
      </section>

      {choice.kind === "custom" && <CustomHouseForm draft={draft} update={update} />}

      <LordSection lord={lord} house={selected} onChange={setLord} />

      <footer className="mt-10 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={swear}
          disabled={!canSwear}
          className="rounded-sm border border-amber-700/70 bg-gradient-to-b from-stone-700 to-stone-900 px-10 py-3 font-display tracking-[0.3em] text-amber-100 shadow-[0_0_25px_rgba(180,120,40,0.25)] transition enabled:hover:border-amber-500 enabled:hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          PRÊTER SERMENT
        </button>
        <p className="text-xs text-stone-500">
          {canSwear
            ? `${finalLord.name}, Seigneur de la Maison ${selected.name} · ${getCastleSite(selected.seatId).name} · ${describeBonus(selected.bonus)} · ${finalLord.traits.map((t) => LORD_TRAITS[t].label).join(" & ")}`
            : hint}
        </p>
      </footer>
    </main>
  );
}
