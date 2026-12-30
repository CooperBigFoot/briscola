const MUTE_STORAGE_KEY = "briscola-muted";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function loadMutedPreference(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMutedPreference(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
): void {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export type SoundEffect = "deal" | "play" | "trickWin" | "trickLoss" | "turn" | "matchWin" | "matchLoss";

export function playSound(effect: SoundEffect, muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (effect === "deal") {
    playTone(ctx, 320, 180, 0.09, "triangle", 0.06, 0);
    playTone(ctx, 360, 200, 0.09, "triangle", 0.05, 0.07);
    return;
  }
  if (effect === "play") {
    playTone(ctx, 260, 140, 0.08, "triangle", 0.09, 0);
    return;
  }
  if (effect === "turn") {
    playTone(ctx, 520, 620, 0.12, "sine", 0.05, 0);
    return;
  }
  if (effect === "trickWin") {
    playTone(ctx, 440, 440, 0.1, "triangle", 0.07, 0);
    playTone(ctx, 660, 660, 0.18, "triangle", 0.08, 0.08);
    return;
  }
  if (effect === "trickLoss") {
    playTone(ctx, 310, 220, 0.18, "sine", 0.06, 0);
    return;
  }
  if (effect === "matchWin") {
    playTone(ctx, 440, 440, 0.14, "triangle", 0.09, 0);
    playTone(ctx, 554, 554, 0.14, "triangle", 0.09, 0.11);
    playTone(ctx, 659, 659, 0.28, "triangle", 0.1, 0.22);
    return;
  }
  playTone(ctx, 320, 240, 0.2, "sine", 0.07, 0);
  playTone(ctx, 220, 165, 0.3, "sine", 0.07, 0.15);
}
