import { GameClientLoader } from "@/game/GameClientLoader";

export default function PlayPage() {
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#252a36]">
      <GameClientLoader />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-40 h-44 bg-gradient-to-b from-black/80 via-black/40 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex justify-center pt-3">
        <h1 className="font-display text-lg tracking-[0.4em] text-amber-100 [text-shadow:0_1px_2px_#000,0_0_12px_rgba(0,0,0,0.9)]">
          ROYAUMES DE FER
        </h1>
      </div>
    </main>
  );
}
