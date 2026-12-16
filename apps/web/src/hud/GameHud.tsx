"use client";

import { castlesOf, getProductionPerTick, getSeasonState, getUpkeepPerTick } from "@realms/shared";
import { armiesOf, selectGameTime, selectMe, useWorldStore } from "@/stores/worldStore";
import { ActionBar } from "./ActionBar";
import { BetrayalOverlay } from "./BetrayalOverlay";
import { ConnectionBadge } from "./ConnectionBadge";
import { CouncilModal } from "./CouncilModal";
import { DiplomacyPanel } from "./DiplomacyPanel";
import { EmbodiedHint } from "./EmbodiedHint";
import { LordPanel } from "./LordPanel";
import { ResourceBar } from "./ResourceBar";
import { StatusBadges } from "./StatusBadges";
import { SuccessionOverlay } from "./SuccessionOverlay";
import { TimeControls } from "./TimeControls";
import { Toasts } from "./Toasts";
import { WinterAlert } from "./WinterAlert";

export function GameHud() {
  const me = useWorldStore(selectMe);
  const gameTimeMs = useWorldStore(selectGameTime);
  const embodied = useWorldStore((s) => s.cameraMode === "embodied");
  const upkeepPerTick = useWorldStore((s) => getUpkeepPerTick(armiesOf(s.snapshot, s.playerId)));
  const castleCount = useWorldStore((s) => (s.snapshot && s.playerId ? castlesOf(s.snapshot.castles, s.playerId).length : 0));
  if (!me) return null;

  const season = getSeasonState(gameTimeMs);
  const production = getProductionPerTick(me.house, season.season, castleCount, { unrest: me.unrestUntilMs > gameTimeMs });

  return (
    <>
      <ConnectionBadge />
      <div className="pointer-events-none absolute inset-x-0 top-11 z-50 flex flex-col items-center gap-2 px-3">
        <ResourceBar house={me.house} production={production} upkeepPerTick={upkeepPerTick} season={season} castleCount={castleCount} />
        <StatusBadges me={me} gameTimeMs={gameTimeMs} />
        <WinterAlert house={me.house} season={season} />
      </div>
      <Toasts />
      <DiplomacyPanel me={me} gameTimeMs={gameTimeMs} />
      <LordPanel me={me} gameTimeMs={gameTimeMs} />
      {embodied ? <EmbodiedHint /> : <ActionBar me={me} gameTimeMs={gameTimeMs} />}
      <CouncilModal me={me} gameTimeMs={gameTimeMs} />
      <BetrayalOverlay />
      <SuccessionOverlay />
      {process.env.NODE_ENV !== "production" && <TimeControls />}
    </>
  );
}
