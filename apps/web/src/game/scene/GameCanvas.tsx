"use client";

import { seatFacing, type SeatId } from "@realms/shared";
import { Canvas } from "@react-three/fiber";
import { getCastleSite } from "../config/world";
import { World } from "./World";

export function GameCanvas({ seatId }: { seatId: SeatId }) {
  const seat = getCastleSite(seatId);
  const [fx, fz] = seatFacing(seatId);

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      gl={{ antialias: true }}
      // Caméra placée côté ralliement : les régiments au premier plan, le château derrière.
      camera={{ position: [seat.x + fx * 150 + fz * 70, 115, seat.z + fz * 150 - fx * 70], fov: 45, near: 1, far: 2000 }}
      // Le clic droit sert aux ordres de déplacement : pas de menu contextuel.
      onContextMenu={(e) => e.preventDefault()}
    >
      <World seatId={seatId} />
    </Canvas>
  );
}
