import type { UnitType } from "@realms/shared";

export function UnitIcon({ unit, className }: { unit: UnitType; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round">
      {unit === "infantry" && (
        <>
          <path d="M24 3 V29" stroke="#a88a5c" strokeWidth="1.6" />
          <path d="M24 2 L26 7 H22 Z" fill="#cfd6dd" />
          <path d="M5 8 H19 V16 C19 22 12 27 12 27 C12 27 5 22 5 16 Z" fill="#8a2d22" stroke="#e2c48a" strokeWidth="1.4" />
          <path d="M12 11 V22 M8 15 H16" stroke="#e2c48a" strokeWidth="1.4" />
        </>
      )}
      {unit === "archer" && (
        <>
          <path d="M9 3 C21 9 21 23 9 29" stroke="#a88a5c" strokeWidth="2.2" />
          <path d="M9 3 V29" stroke="#e8dcc0" strokeWidth="0.9" />
          <path d="M5 16 H26" stroke="#cfd6dd" strokeWidth="1.5" />
          <path d="M26 16 L22 13 M26 16 L22 19" stroke="#cfd6dd" strokeWidth="1.5" />
          <path d="M5 16 L3 14 M5 16 L3 18" stroke="#c25a2a" strokeWidth="1.5" />
        </>
      )}
      {unit === "cavalry" && (
        <>
          <path
            d="M8 28 C8 21 10 17 13 14 L11 8 L15 10 L18 5 C24 7 27 12 27 16 L25 18 L21 15 C20 19 21 23 23 28 Z"
            fill="#6b4a2b"
            stroke="#e2c48a"
            strokeWidth="1.2"
          />
          <circle cx="20" cy="10" r="1" fill="#e2c48a" />
          <path d="M14 10 C12 13 11 15 11 18" stroke="#3a2a1a" strokeWidth="1.4" />
        </>
      )}
    </svg>
  );
}
