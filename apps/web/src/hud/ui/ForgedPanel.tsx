import type { ReactNode } from "react";

function Rivet({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`absolute h-1.5 w-1.5 rounded-full bg-[radial-gradient(circle_at_30%_30%,#e2c48a,#5a4426_70%)] shadow-[0_1px_1px_rgba(0,0,0,0.8)] ${className}`}
    />
  );
}

/** Plaque de métal sombre rivetée, base visuelle du HUD. */
export function ForgedPanel({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={`relative rounded-[3px] border border-[#6b5434] bg-[linear-gradient(180deg,#3a352f_0%,#211e1a_55%,#16140f_100%)] shadow-[inset_0_1px_0_rgba(255,236,200,0.15),inset_0_-2px_6px_rgba(0,0,0,0.6),0_6px_18px_rgba(0,0,0,0.55)] ${className}`}
    >
      <Rivet className="left-1 top-1" />
      <Rivet className="right-1 top-1" />
      <Rivet className="bottom-1 left-1" />
      <Rivet className="bottom-1 right-1" />
      {children}
    </div>
  );
}
