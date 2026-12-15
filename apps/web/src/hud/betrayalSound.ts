let context: AudioContext | null = null;

/** Coup de timbale grave suivi d'un accord de cuivres dissonant (triton) qui s'effondre. */
export function playBetrayalSound() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  context ??= new AudioContext();
  const ctx = context;
  if (ctx.state === "suspended") void ctx.resume();
  const now = ctx.currentTime;

  const master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);

  const drum = ctx.createOscillator();
  const drumGain = ctx.createGain();
  drum.frequency.setValueAtTime(110, now);
  drum.frequency.exponentialRampToValueAtTime(36, now + 0.7);
  drumGain.gain.setValueAtTime(1, now);
  drumGain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
  drum.connect(drumGain).connect(master);
  drum.start(now);
  drum.stop(now + 1.4);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(2200, now);
  filter.frequency.exponentialRampToValueAtTime(260, now + 2.8);
  filter.connect(master);

  for (const frequency of [146.83, 207.65, 220]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(frequency, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.74, now + 2.8);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3);
    osc.connect(gain).connect(filter);
    osc.start(now);
    osc.stop(now + 3.1);
  }
}
