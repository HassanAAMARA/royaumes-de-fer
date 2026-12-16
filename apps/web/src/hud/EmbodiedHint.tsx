"use client";

const Key = ({ children }: { children: string }) => (
  <kbd className="min-w-6 rounded-sm border border-amber-700/80 bg-black/50 px-1.5 py-0.5 text-center font-display text-[11px] text-amber-200">{children}</kbd>
);

/** Rappel des commandes de la Vue Incarnée (remplace la barre de recrutement). */
export function EmbodiedHint() {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex justify-center">
      <div className="flex max-w-[96%] flex-col items-center gap-1 rounded-[3px] border border-[#6b5434]/70 bg-black/55 px-4 py-2 text-[11px] text-stone-200 backdrop-blur-[2px]">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <span className="font-display tracking-[0.3em] text-amber-200">COMBAT</span>
          <span>Clic : combo (3 coups)</span>
          <span className="flex items-center gap-1">
            Clic maintenu ou <Key>A</Key> frappe lourde
          </span>
          <span className="flex items-center gap-1">
            Clic droit ou <Key>C</Key> garde · parade
          </span>
          <span className="flex items-center gap-1">
            <Key>Espace</Key> esquive
          </span>
          <span className="flex items-center gap-1">
            <Key>F</Key> charge éclair
          </span>
          <span className="flex items-center gap-1">
            <Key>R</Key> coup de grâce
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-stone-300">
          <span className="flex items-center gap-1">
            <Key>Z</Key>
            <Key>Q</Key>
            <Key>S</Key>
            <Key>D</Key>
            <span className="ml-1">ou flèches : marcher</span>
          </span>
          <span>Glisser : caméra · molette : recul</span>
          <span className="flex items-center gap-1">
            <Key>Tab</Key> cibler
          </span>
          <span className="flex items-center gap-1">
            <Key>G</Key> suite
          </span>
          <span className="flex items-center gap-1">
            <Key>V</Key> Vue Stratégique
          </span>
          <span className="flex items-center gap-1">
            <Key>H</Key> masquer
          </span>
        </div>
      </div>
    </div>
  );
}
