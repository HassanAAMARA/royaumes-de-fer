import { RESOURCES, type ResourceId, type Season } from "@realms/shared";

interface IconProps {
  className?: string;
}

export function ResourceIcon({ id, className }: IconProps & { id: ResourceId }) {
  const color = RESOURCES[id].color;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {id === "gold" && (
        <>
          <circle cx="12" cy="12" r="9" fill={color} stroke="#6b4a12" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="5.5" fill="none" stroke="#8a6418" strokeWidth="1.2" />
          <path d="M9.5 13.5 L10 9.5 L12 11.5 L14 9.5 L14.5 13.5 Z" fill="#8a6418" />
        </>
      )}
      {id === "food" && (
        <>
          <path d="M12 22 V7" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          {[8, 11.5, 15].map((y) => (
            <g key={y} fill={color}>
              <ellipse cx="9.4" cy={y} rx="1.6" ry="2.8" transform={`rotate(-30 9.4 ${y})`} />
              <ellipse cx="14.6" cy={y} rx="1.6" ry="2.8" transform={`rotate(30 14.6 ${y})`} />
            </g>
          ))}
          <ellipse cx="12" cy="4.6" rx="1.5" ry="2.6" fill={color} />
        </>
      )}
      {id === "steel" && (
        <>
          <path d="M2.5 18 L6 9 H18 L21.5 18 Z" fill={color} stroke="#3c4a58" strokeWidth="1" />
          <path d="M6 9 L8 12.5 H16 L18 9 Z" fill="#dbe6f0" opacity="0.7" />
        </>
      )}
      {id === "influence" && (
        <>
          <rect x="4" y="3" width="13" height="17" rx="1.5" fill="#e8dcc0" stroke="#7a6a48" strokeWidth="1" />
          <path d="M7 7.5 H14 M7 10.5 H14 M7 13.5 H11" stroke="#7a6a48" strokeWidth="1" />
          <circle cx="16" cy="17" r="4.2" fill={color} stroke="#4b2a63" strokeWidth="1" />
        </>
      )}
    </svg>
  );
}

export function SnowflakeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 2 V22 M3.3 7 L20.7 17 M3.3 17 L20.7 7" />
      <path d="M9 4 L12 6 L15 4 M9 20 L12 18 L15 20" />
    </svg>
  );
}

export function SeasonIcon({ season, className }: IconProps & { season: Season }) {
  if (season === "winter") return <SnowflakeIcon className={className} />;
  if (season === "autumn") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden>
        <path d="M4 20 C4 10 10 4 20 4 C20 13 14 20 4 20 Z" fill="currentColor" />
        <path d="M4 20 L14 10" stroke="#1a1208" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="4.5" fill="currentColor" />
      <path d="M12 2 V4.5 M12 19.5 V22 M2 12 H4.5 M19.5 12 H22 M4.9 4.9 L6.6 6.6 M17.4 17.4 L19.1 19.1 M4.9 19.1 L6.6 17.4 M17.4 6.6 L19.1 4.9" />
    </svg>
  );
}
