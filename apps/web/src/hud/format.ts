const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const formatAmount = (value: number) => integer.format(Math.floor(value));

export const formatRate = (perMinute: number) =>
  (Math.abs(perMinute) < 10 ? oneDecimal : integer).format(perMinute);

/** Durée de jeu au format m:ss. */
export function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
