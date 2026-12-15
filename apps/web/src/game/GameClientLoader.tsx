"use client";

import dynamic from "next/dynamic";

// WebGL, textures canvas et état persistant (localStorage) : rendu navigateur uniquement.
const GameClient = dynamic(() => import("./GameClient"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center font-display text-xl tracking-[0.3em] text-amber-200/70">
      LE ROYAUME S&apos;ÉVEILLE…
    </div>
  ),
});

export function GameClientLoader() {
  return <GameClient />;
}
