/** Crâne sur épées croisées : marque de l'Ennemi Juré (couleur = `currentColor`). */
export function VendettaIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M4 4 L28 28 M28 4 L4 28" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M16 5.5c-5.2 0-8.5 3.6-8.5 8.2 0 2.7 1.2 4.7 3.2 5.8V24h10.6v-4.5c2-1.1 3.2-3.1 3.2-5.8 0-4.6-3.3-8.2-8.5-8.2z"
        fill="#1a0707"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12.4" cy="14.2" r="2.3" fill="currentColor" />
      <circle cx="19.6" cy="14.2" r="2.3" fill="currentColor" />
      <path d="M16 17.2l-1.4 2.6h2.8z" fill="currentColor" />
      <path d="M13.4 24v-2.4M16 24v-2.4M18.6 24v-2.4" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
