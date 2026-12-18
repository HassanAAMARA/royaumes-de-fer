"use client";

import { castlesOf, getProductionPerTick, getSeasonState, getUpkeepPerTick, UNIT_TYPES, upkeepMultiplier } from "@realms/shared";
import { useEffect } from "react";
import { focusMyCastle } from "@/game/camera/focusHome";
import { toggleEscort } from "@/game/lord/escort";
import { useSettingsStore } from "@/stores/settingsStore";
import { armiesOf, selectGameTime, selectMe, useWorldStore } from "@/stores/worldStore";
import { ActionBar } from "./ActionBar";
import { BetrayalOverlay } from "./BetrayalOverlay";
import { ConnectionBadge } from "./ConnectionBadge";
import { CouncilModal } from "./CouncilModal";
import { DiplomacyPanel } from "./DiplomacyPanel";
import { EmbodiedHint } from "./EmbodiedHint";
import { GraphicsToggle } from "./GraphicsToggle";
import { HelpButton, HelpGuide } from "./HelpGuide";
import { LordPanel } from "./LordPanel";
import { MapEventCard } from "./MapEventCard";
import { ResourceBar } from "./ResourceBar";
import { StatusBadges } from "./StatusBadges";
import { SuccessionOverlay } from "./SuccessionOverlay";
import { TimeControls } from "./TimeControls";
import { Toasts } from "./Toasts";
import { useHudScale } from "./useHudScale";
import { WinterAlert } from "./WinterAlert";

export function GameHud() {
  const me = useWorldStore(selectMe);
  const gameTimeMs = useWorldStore(selectGameTime);
  const embodied = useWorldStore((s) => s.cameraMode === "embodied");
  const upkeepPerTick = useWorldStore((s) => getUpkeepPerTick(armiesOf(s.snapshot, s.playerId))) * upkeepMultiplier(gameTimeMs);
  const castleCount = useWorldStore((s) => (s.snapshot && s.playerId ? castlesOf(s.snapshot.castles, s.playerId).length : 0));
  const hidden = useSettingsStore((s) => s.hudHidden);
  const toggleHud = useSettingsStore((s) => s.toggleHud);
  const scale = useHudScale();

  // Raccourcis ici plutôt que dans les panneaux : ils restent actifs interface masquée.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.repeat) return;
      const store = useWorldStore.getState();
      const settings = useSettingsStore.getState();
      if (event.code === "F1" || event.key === "?") {
        event.preventDefault();
        settings.toggleHelp();
      } else if (event.key === "Escape" && settings.helpOpen) settings.closeHelp();
      else if (event.code === "KeyH") toggleHud();
      else if (event.code === "KeyV") store.toggleCameraMode();
      else if (event.code === "KeyG") toggleEscort();
      // En Vue Incarnée, C lève la garde (voir LordCombatControls) ; le bouton « Mon château » reste disponible.
      else if (event.code === "KeyC" && !settings.helpOpen && store.cameraMode === "strategic") focusMyCastle();
      else if (store.cameraMode === "strategic") {
        if (event.key === "Escape") store.clearSelection();
        const unit = UNIT_TYPES[Number(event.key) - 1];
        if (unit) store.send({ type: "recruit", unit });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleHud]);

  if (!me) return null;

  const season = getSeasonState(gameTimeMs);
  const production = getProductionPerTick(me.house, season.season, castleCount, { unrest: me.unrestUntilMs > gameTimeMs });

  return (
    <div className="pointer-events-none absolute inset-0" style={{ zoom: scale }}>
      {hidden ? (
        <button
          type="button"
          onClick={toggleHud}
          className="pointer-events-auto absolute bottom-4 right-4 z-50 rounded-sm border border-[#6b5434]/70 bg-black/60 px-3 py-1 text-[11px] text-stone-300 hover:text-amber-100"
        >
          <kbd className="mr-1.5 rounded-sm border border-stone-600 px-1 text-[10px]">H</kbd>
          Afficher l&apos;interface
        </button>
      ) : (
        <>
          <ConnectionBadge />
          <HelpButton />
          <div className="pointer-events-none absolute inset-x-0 top-11 z-50 flex flex-col items-center gap-2 px-3">
            <ResourceBar house={me.house} production={production} upkeepPerTick={upkeepPerTick} season={season} castleCount={castleCount} />
            <StatusBadges me={me} gameTimeMs={gameTimeMs} />
            <MapEventCard meId={me.id} gameTimeMs={gameTimeMs} />
            <WinterAlert house={me.house} season={season} />
          </div>
          <Toasts />
          <DiplomacyPanel me={me} gameTimeMs={gameTimeMs} />
          <LordPanel me={me} gameTimeMs={gameTimeMs} />
          {embodied ? <EmbodiedHint /> : <ActionBar me={me} gameTimeMs={gameTimeMs} />}
          <GraphicsToggle />
          {process.env.NODE_ENV !== "production" && <TimeControls />}
        </>
      )}
      <HelpGuide />
      <CouncilModal me={me} gameTimeMs={gameTimeMs} />
      <BetrayalOverlay />
      <SuccessionOverlay />
    </div>
  );
}
