/* Sons de combat synthétisés (WebAudio) : aucun fichier à charger. */

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return context;
}

function noiseBurst(ctx: AudioContext, start: number, duration: number, type: BiquadFilterType, from: number, to: number, gain: number, destination: AudioNode) {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + duration);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(envelope).connect(destination);
  source.start(start, Math.random() * 0.5);
  source.stop(start + duration + 0.05);
}

/** Sifflement de la lame qui fend l'air. */
export function playSwoosh(heavy = false) {
  const ctx = audio();
  if (!ctx) return;
  noiseBurst(ctx, ctx.currentTime, heavy ? 0.32 : 0.18, "bandpass", heavy ? 900 : 2400, heavy ? 300 : 700, heavy ? 0.22 : 0.12, ctx.destination);
}

/** Choc de l'épée dans les rangs : craquement bref, plus sourd et plus grave pour un coup puissant. */
export function playImpact(strength: number) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = Math.min(0.5, 0.18 + strength * 0.12);
  master.connect(ctx.destination);
  noiseBurst(ctx, now, 0.12, "lowpass", 3200, 400, 0.9, master);
  const thump = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thump.frequency.setValueAtTime(140 - strength * 25, now);
  thump.frequency.exponentialRampToValueAtTime(42, now + 0.25);
  thumpGain.gain.setValueAtTime(0.8, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  thump.connect(thumpGain).connect(master);
  thump.start(now);
  thump.stop(now + 0.32);
}

/** Acier contre acier : partiels inharmoniques d'une lame frappée, longue résonance (parade parfaite). */
export function playSteel(perfect = true) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = perfect ? 0.3 : 0.16;
  master.connect(ctx.destination);
  noiseBurst(ctx, now, 0.05, "highpass", 4000, 6000, 0.8, master);
  const ring = perfect ? 1.4 : 0.45;
  for (const [frequency, level] of [
    [1180, 0.5],
    [2260, 0.35],
    [3410, 0.25],
    [4930, 0.15],
  ] as const) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency * (0.98 + Math.random() * 0.04), now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + ring * (1 - frequency / 9000));
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + ring);
  }
}
