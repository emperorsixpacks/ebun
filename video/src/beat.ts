import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const SR = 32000, BPM = 96, BARS = 4;
const STEP = (60 / BPM) / 2; // an eighth note, in seconds
const N = Math.round(BARS * 8 * STEP * SR);

// Am, F, C, G: a bass note and three chord notes per bar (Hz).
const BASS = [55, 43.65, 65.41, 49];
const CHORD = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];

/** A small deterministic random source, so the same beat comes out every time. */
const rng = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; })();

/** A short, soft, loopable lo-fi beat as 16-bit mono WAV bytes: kick, snare, hats, bass, and a quiet chord pluck. */
export function makeBeat(): Buffer {
  const out = new Float32Array(N);
  const add = (at: number, len: number, fn: (t: number, i: number) => number) => {
    const start = Math.round(at * SR);
    for (let i = 0; i < Math.round(len * SR); i++) { const k = (start + i) % N; out[k]! += fn(i / SR, i); }
  };
  for (let bar = 0; bar < BARS; bar++) {
    for (let step = 0; step < 8; step++) {
      const at = (bar * 8 + step) * STEP;
      // The kick: a sine that starts high and drops to 48 Hz, the phase being the integral of that falling pitch.
      if (step === 0 || step === 3 || step === 4) add(at, 0.3, (t) => Math.sin(2 * Math.PI * (48 * t + (70 * (1 - Math.exp(-t * 28))) / 28)) * Math.exp(-t * 12) * 0.95);
      if (step === 2 || step === 6) add(at, 0.25, (t) => rng() * Math.exp(-t * 22) * 0.38 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 28) * 0.25);
      let prev = 0;
      add(at, 0.06, (t) => { const n = rng(); const hp = n - prev; prev = n; return hp * Math.exp(-t * (step % 2 ? 90 : 60)) * (step % 2 ? 0.14 : 0.09); });
      if (step === 0 || step === 5) add(at, 0.55, (t) => (Math.sin(2 * Math.PI * BASS[bar]! * t) + 0.25 * Math.sin(4 * Math.PI * BASS[bar]! * t)) * Math.exp(-t * 4.5) * 0.55);
      const note = CHORD[bar]![[0, 1, 2, 1, 0, 2, 1, 2][step]!]!;
      add(at, 0.45, (t) => Math.sin(2 * Math.PI * note * t) * Math.exp(-t * 7) * 0.13);
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const gain = peak ? 0.85 / peak : 1;
  const data = Buffer.alloc(44 + N * 2);
  data.write("RIFF", 0); data.writeUInt32LE(36 + N * 2, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i]! * gain)) * 32767), 44 + i * 2);
  return data;
}

/** Write the beat to `file` unless it is already there. */
export function ensureBeat(file: string): void {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, makeBeat());
}
