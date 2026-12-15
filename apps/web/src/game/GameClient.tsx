"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { GameHud } from "@/hud/GameHud";
import { useWorldConnection } from "@/network/useWorldConnection";
import { useHouseStore } from "@/stores/houseStore";
import { selectMe, useWorldStore } from "@/stores/worldStore";
import { GameCanvas } from "./scene/GameCanvas";

export default function GameClient() {
  const house = useHouseStore((s) => s.house);
  const router = useRouter();

  useEffect(() => {
    if (!house) router.replace("/house/create");
  }, [house, router]);

  useWorldConnection(house);

  // Le serveur peut installer la Maison dans un autre château si le sien est déjà tenu.
  const seatId = useWorldStore((s) => selectMe(s)?.seatId);

  if (!house) return null;
  if (!seatId) {
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <p className="animate-pulse font-display text-sm tracking-[0.3em] text-amber-200/80">
          CHEVAUCHÉE VERS LE ROYAUME…
        </p>
      </div>
    );
  }

  return (
    <>
      <GameCanvas seatId={seatId} />
      <GameHud />
    </>
  );
}
