import { createServer, type Server } from "node:http";
import { createReadStream, mkdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { weekScript, type WeekFacts } from "@ebun/stocks";
import { ensureBeat } from "./beat.js";
import { speak } from "./tts.js";
import type { SceneSpec, WeekProps } from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));
let bundled: Promise<string> | undefined;
/** The project is bundled once per process; it is the slow part and never changes between videos. */
const bundleOnce = () => (bundled ??= bundle({ entryPoint: resolve(here, "index.ts"), publicDir: resolve(here, "../public") }));

/** Serve the narration files over http on this machine, because the renderer's browser loads audio by address. */
function serveAudio(dir: string): Promise<{ server: Server; base: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Content-Type", "audio/wav");
      createReadStream(join(dir, basename(req.url ?? ""))).on("error", () => { res.statusCode = 404; res.end(); }).pipe(res);
    }).listen(0, "127.0.0.1", () => ok({ server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` }));
  });
}

export interface Made { file: string; seconds: number; scenes: SceneSpec[]; voiced: boolean }

/** Narrate and render the week's video to an MP4. */
export async function renderWeek(facts: WeekFacts, outFile: string, workDir: string): Promise<Made | null> {
  const script = weekScript(facts);
  if (!script.length) return null;
  const audioDir = join(workDir, "audio");
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(dirname(outFile), { recursive: true });
  const { server, base } = await serveAudio(audioDir);
  try {
    const scenes: SceneSpec[] = [];
    for (const sc of script) {
      const v = await speak(sc.text, audioDir);
      // With a voice the scene lasts as long as the speech, plus a breath. Without one, long enough to read the caption.
      scenes.push({ ...sc, seconds: v ? v.seconds + 0.7 : Math.max(3.5, sc.text.length / 13), audio: v ? `${base}/${basename(v.file)}` : undefined });
    }
    const beat = process.env.VIDEO_BEAT !== "0";
    if (beat) ensureBeat(resolve(here, "../public/beat.wav"));
    const serveUrl = await bundleOnce();
    const inputProps: WeekProps = { facts, scenes, beat };
    const executable = process.env.CHROME_PATH || undefined;
    if (!executable) await ensureBrowser();
    const composition = await selectComposition({ serveUrl, id: "Week", inputProps, browserExecutable: executable });
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 27, audioCodec: "aac", outputLocation: outFile, inputProps, concurrency: 1, browserExecutable: executable, logLevel: "warn" });
    return { file: outFile, seconds: composition.durationInFrames / composition.fps, scenes, voiced: scenes.some((s) => s.audio) };
  } finally {
    server.close();
  }
}
