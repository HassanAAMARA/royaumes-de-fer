"use client";

import { SUMMER_FOG } from "../effects/SeasonCycle";

/** Couleur et densité réelles pilotées chaque frame par <SeasonCycle />. */
export function Atmosphere() {
  return (
    <>
      <color attach="background" args={[SUMMER_FOG]} />
      <fogExp2 attach="fog" args={[SUMMER_FOG, 0.0026]} />
    </>
  );
}
