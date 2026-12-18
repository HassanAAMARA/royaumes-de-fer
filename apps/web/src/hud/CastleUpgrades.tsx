"use client";

import { RESOURCE_IDS, UPGRADE_IDS, UPGRADE_MAX_LEVEL, UPGRADES, upgradeCost, type Lord, type UpgradeId } from "@realms/shared";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorldStore } from "@/stores/worldStore";
import { ResourceIcon } from "./icons";
import { ForgedPanel } from "./ui/ForgedPanel";

const ROMAN = ["0", "I", "II", "III"];

function LevelPips({ level }: { level: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`Niveau ${level} sur ${UPGRADE_MAX_LEVEL}`}>
      {Array.from({ length: UPGRADE_MAX_LEVEL }, (_, i) => (
        <span key={i} className={`h-1.5 w-3 rounded-full ${i < level ? "bg-amber-300 shadow-[0_0_4px_rgba(252,211,77,0.7)]" : "bg-stone-700"}`} />
      ))}
    </span>
  );
}

function UpgradeCard({ id, me, homeless }: { id: UpgradeId; me: Lord; homeless: boolean }) {
  const send = useWorldStore((s) => s.send);
  const spec = UPGRADES[id];
  const level = me.upgrades[id];
  const cost = upgradeCost(id, level);
  const affordable = !!cost && RESOURCE_IDS.every((r) => me.resources[r] >= (cost[r] ?? 0));
  const disabled = !cost || !affordable || homeless;
  const title = homeless ? "Il faut tenir un château pour y bâtir." : `${spec.label} : ${spec.effect} (par niveau).`;

  return (
    <button
      type="button"
      onClick={() => send({ type: "buyUpgrade", upgrade: id })}
      disabled={disabled}
      title={title}
      className={`flex w-40 flex-col gap-1 rounded-[3px] border px-2.5 py-1.5 text-left transition ${
        disabled
          ? "cursor-not-allowed border-stone-700 bg-black/30 opacity-70"
          : "border-[#6b5434] bg-[linear-gradient(180deg,rgba(80,62,38,0.6),rgba(30,24,16,0.6))] hover:border-amber-400"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="font-display text-xs tracking-wider text-amber-100">
          {spec.label} {ROMAN[level]}
        </span>
        <LevelPips level={level} />
      </div>
      <div className="text-[10px] leading-snug text-stone-400">{spec.effect}</div>
      {cost ? (
        <div className="flex items-center gap-2 text-[11px] tabular-nums">
          {RESOURCE_IDS.filter((r) => cost[r] !== undefined).map((r) => (
            <span key={r} className={`flex items-center gap-0.5 ${me.resources[r] < (cost[r] ?? 0) ? "text-red-400" : "text-stone-200"}`}>
              <ResourceIcon id={r} className="h-3.5 w-3.5" />
              {cost[r]}
            </span>
          ))}
          <span className="ml-auto text-[10px] text-amber-300/90">→ {ROMAN[level + 1]}</span>
        </div>
      ) : (
        <div className="text-[10px] tracking-widest text-amber-300">NIVEAU MAXIMUM</div>
      )}
    </button>
  );
}

/** Améliorations du château : l'Or et l'Acier gardent un usage une fois l'ost levé. */
export function CastleUpgrades({ me }: { me: Lord }) {
  const open = useSettingsStore((s) => s.castleOpen);
  const toggle = useSettingsStore((s) => s.toggleCastle);
  const homeless = useWorldStore((s) => !Object.values(s.snapshot?.castles ?? {}).some((c) => c.ownerId === me.id));

  if (!open) {
    return (
      <ForgedPanel className="pointer-events-auto flex items-center gap-2 px-2.5 py-1">
        <button
          type="button"
          onClick={toggle}
          title="Déplier les améliorations du château (Remparts, Forge, Renforts)"
          className="flex items-center gap-2 rounded-sm px-1 text-[10px] text-stone-300 hover:bg-white/5 hover:text-stone-100"
        >
          <span className="font-display tracking-[0.2em] text-stone-400">CHÂTEAU ▸</span>
          {UPGRADE_IDS.map((id) => (
            <span key={id} className="tabular-nums">
              {UPGRADES[id].label} <span className="text-amber-200">{ROMAN[me.upgrades[id]]}</span>
            </span>
          ))}
        </button>
      </ForgedPanel>
    );
  }

  return (
    <ForgedPanel className="pointer-events-auto flex items-stretch gap-2 px-3 py-2">
      <button
        type="button"
        onClick={toggle}
        title="Replier les améliorations du château"
        className="flex flex-col justify-center rounded-sm pr-2 text-left leading-tight hover:bg-white/5"
      >
        <span className="font-display text-[10px] tracking-[0.25em] text-stone-400">FORTIFIER</span>
        <span className="font-display text-[10px] tracking-[0.25em] text-stone-400">LE CHÂTEAU ▾</span>
      </button>
      {UPGRADE_IDS.map((id) => (
        <UpgradeCard key={id} id={id} me={me} homeless={homeless} />
      ))}
    </ForgedPanel>
  );
}
