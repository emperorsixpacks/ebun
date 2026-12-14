import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Voice { file: string; seconds: number }

const MODEL = process.env.GROQ_TTS_MODEL ?? "canopylabs/orpheus-v1-english";
const VOICE = process.env.GROQ_TTS_VOICE ?? "hannah";
let warned = false;

/** Length of a PCM WAV file in seconds, from its header. */
export function wavSeconds(buf: Buffer): number | null {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let pos = 12, byteRate = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4), size = buf.readUInt32LE(pos + 4);
    if (id === "fmt ") byteRate = buf.readUInt32LE(pos + 16);
    if (id === "data") return byteRate ? Math.min(size, buf.length - pos - 8) / byteRate : null;
    pos += 8 + size + (size % 2);
  }
  return null;
}

/**
 * Speak a line with Groq's text-to-speech and keep the audio in `dir`. The same text is never fetched twice.
 * Returns null when voice is off (the default), there is no key, the account hasn't accepted the model's terms, or the call fails, so the video still renders, silent, with captions.
 */
export async function speak(text: string, dir: string): Promise<Voice | null> {
  // Off unless asked for: set VIDEO_VOICE=1 once the Groq account has accepted the voice model's terms.
  const key = process.env.VIDEO_VOICE === "1" ? process.env.GROQ_API_KEY : undefined;
  if (!key) return null;
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${createHash("sha1").update(`${MODEL}|${VOICE}|${text}`).digest("hex").slice(0, 16)}.wav`);
  try {
    if (!existsSync(file)) {
      const r = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, voice: VOICE, input: text, response_format: "wav" }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    const seconds = wavSeconds(readFileSync(file));
    return seconds ? { file, seconds } : null;
  } catch (e) {
    if (!warned) { warned = true; { const cause = e instanceof Error ? (e.cause as { code?: string; message?: string } | undefined) : undefined; console.error("Voice unavailable, rendering without sound:", e instanceof Error ? e.message : e, cause ? `(${cause.code ?? ""} ${cause.message ?? ""})` : ""); } }
    return null;
  }
}
