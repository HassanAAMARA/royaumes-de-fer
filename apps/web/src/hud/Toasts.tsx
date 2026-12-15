"use client";

import { type Toast, useWorldStore } from "@/stores/worldStore";

const TONES: Record<Toast["tone"], string> = {
  info: "border-[#8a6a3a] bg-[linear-gradient(180deg,rgba(58,50,38,0.95),rgba(28,24,18,0.95))] text-stone-100",
  success: "border-emerald-600/70 bg-[linear-gradient(180deg,rgba(20,60,36,0.95),rgba(10,30,18,0.95))] text-emerald-50",
  error: "border-red-700/70 bg-[linear-gradient(180deg,rgba(80,20,16,0.95),rgba(36,10,8,0.95))] text-red-50",
  betrayal: "border-red-500 bg-[linear-gradient(180deg,rgba(130,0,0,0.97),rgba(50,0,0,0.97))] font-display tracking-wide text-red-50",
};

export function Toasts() {
  const toasts = useWorldStore((s) => s.toasts);
  const dismiss = useWorldStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none absolute left-4 top-40 z-50 flex w-80 flex-col gap-1.5">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          onClick={() => dismiss(toast.id)}
          className={`pointer-events-auto rounded-[3px] border px-3 py-2 text-left text-xs leading-snug shadow-[0_6px_18px_rgba(0,0,0,0.5)] ${TONES[toast.tone]}`}
        >
          {toast.message}
        </button>
      ))}
    </div>
  );
}
