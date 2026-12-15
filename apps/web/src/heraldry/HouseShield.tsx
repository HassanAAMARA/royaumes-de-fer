import type { Heraldry } from "@realms/shared";
import { SHIELD_PATH, SIGIL_PATHS } from "./sigils";

interface HouseShieldProps {
  heraldry: Heraldry;
  className?: string;
  title?: string;
}

export function HouseShield({ heraldry, className, title }: HouseShieldProps) {
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={title ?? "Blason"}>
      <path d={SHIELD_PATH} fill={heraldry.primaryColor} stroke="#0d0b08" strokeWidth={6} />
      <path d={SHIELD_PATH} fill="none" stroke={heraldry.secondaryColor} strokeWidth={2.5} />
      <g transform="translate(22 18) scale(0.56)">
        <path d={SIGIL_PATHS[heraldry.sigil]} fill={heraldry.secondaryColor} fillRule="evenodd" />
      </g>
    </svg>
  );
}
