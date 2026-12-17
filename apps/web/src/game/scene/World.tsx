"use client";

import { seatFacing, type SeatId } from "@realms/shared";
import { useMemo } from "react";
import { useWorldStore } from "@/stores/worldStore";
import { ExileCamps } from "../buildings/ExileCamp";
import { SeatCastle } from "../buildings/SeatCastle";
import { VendettaMarks } from "../buildings/VendettaMarks";
import { StrategicCameraControls } from "../camera/StrategicCameraControls";
import { ThirdPersonCamera } from "../camera/ThirdPersonCamera";
import { CASTLE_SITES, getCastleSite } from "../config/world";
import { DevBridge } from "../debug/DevBridge";
import { PactLinks } from "../diplomacy/PactLinks";
import { LockOnMarker } from "../lord/LockOnMarker";
import { LordCombatControls } from "../lord/LordCombatControls";
import { BattleEffects } from "../effects/BattleEffects";
import { CombatEffects } from "../effects/CombatEffects";
import { MapEventMarker } from "../effects/MapEventMarker";
import { SeasonCycle } from "../effects/SeasonCycle";
import { Snowfall } from "../effects/Snowfall";
import { Armies } from "../units/Armies";
import { createClickGesture, LEFT_BUTTON, RIGHT_BUTTON } from "../units/clickGesture";
import { LordAvatars } from "../units/LordAvatar";
import { orderSelectedArmyTo } from "../units/orders";
import { Forests } from "../world/Forests";
import { terrain } from "../world/heightmap";
import { Terrain } from "../world/Terrain";
import { Water } from "../world/Water";
import { Atmosphere } from "./Atmosphere";
import { Lighting } from "./Lighting";
import { Sky } from "./Sky";

export function World({ seatId }: { seatId: SeatId }) {
  const seat = getCastleSite(seatId);
  const [fx, fz] = seatFacing(seatId);
  const focusX = seat.x + fx * 25;
  const focusZ = seat.z + fz * 25;
  const embodied = useWorldStore((s) => s.cameraMode === "embodied");

  // Clic gauche au sol : désélection. Clic droit : ordre de marche.
  const terrainOrders = useMemo(
    () =>
      createClickGesture((event, button) => {
        if (button === LEFT_BUTTON) useWorldStore.getState().clearSelection();
        if (button === RIGHT_BUTTON) orderSelectedArmyTo(event.point.x, event.point.z);
      }),
    [],
  );

  return (
    <>
      <Atmosphere />
      <Sky />
      <SeasonCycle />
      <Lighting />
      <Terrain onPointerDown={terrainOrders.onPointerDown} onPointerUp={terrainOrders.onPointerUp} />
      <Water />
      <Forests />
      <Snowfall />

      {CASTLE_SITES.map((site, i) => (
        <SeatCastle key={site.id} site={site} index={i} />
      ))}
      <ExileCamps />
      <VendettaMarks />
      <MapEventMarker />

      <Armies />
      <LordAvatars />
      <BattleEffects />
      <CombatEffects />
      <PactLinks />

      {embodied ? (
        <>
          <ThirdPersonCamera />
          <LockOnMarker />
          <LordCombatControls />
        </>
      ) : (
        <StrategicCameraControls target={[focusX, terrain.heightAt(focusX, focusZ), focusZ]} />
      )}
      {process.env.NODE_ENV !== "production" && <DevBridge />}
    </>
  );
}
