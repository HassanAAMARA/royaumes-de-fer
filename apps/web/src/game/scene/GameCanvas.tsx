"use client";

import { seatFacing, type SeatId } from "@realms/shared";
import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import { getCastleSite } from "../config/world";
import { PostEffects } from "./PostEffects";
import { World } from "./World";

export function GameCanvas({ seatId }: { seatId: SeatId }) {
  const seat = getCastleSite(seatId);
  const [fx, fz] = seatFacing(seatId);

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.5]}
      // Anticrénelage (SMAA) et tone mapping (ACES) sont faits en post-traitement.
      flat
      gl={{ antialias: false, stencil: false }}
      // Caméra placée côté ralliement : les régiments au premier plan, le château derrière.
      camera={{ position: [seat.x + fx * 150 + fz * 70, 115, seat.z + fz * 150 - fx * 70], fov: 45, near: 1, far: 2000 }}
      // Le clic droit sert aux ordres de déplacement : pas de menu contextuel.
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Textures et ciels chargés : tout le monde apparaît d'un bloc. */}
      <Suspense fallback={null}>
        <World seatId={seatId} />
        <PostEffects />
      </Suspense>
    </Canvas>
  );
}
