"use client";

import type { House } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { createFlagMaterial, getBannerKit, POLE_HEIGHT, setFlagTime } from "./bannerKit";

/**
 * Étendard d'un régiment : hampe de bois sombre à fer de lance doré, barre transversale à anneaux,
 * oriflamme à queue d'aronde et franges qui ondule au vent (vertex shader, 63 sommets).
 * Trois maillages seulement : bois et or sont des géométries fusionnées, partagées par tous les régiments.
 */
export function RegimentBanner({ house, phase, rear }: { house: House; phase: number; rear: number }) {
  const kit = getBannerKit();
  const { primaryColor, secondaryColor, sigil } = house;
  const flag = useMemo(
    () => createFlagMaterial({ primaryColor, secondaryColor, sigil }, phase),
    [primaryColor, secondaryColor, sigil, phase],
  );
  useEffect(() => () => flag.material.dispose(), [flag]);
  useFrame(({ clock }) => setFlagTime(flag, clock.elapsedTime));

  return (
    <group position={[0, 0, rear]}>
      <mesh geometry={kit.wood} material={kit.woodMaterial} castShadow />
      <mesh geometry={kit.gold} material={kit.goldMaterial} castShadow />
      <mesh
        geometry={kit.cloth}
        material={flag.material}
        position={[0.04, POLE_HEIGHT - 0.42, 0]}
        frustumCulled={false}
      />
    </group>
  );
}
