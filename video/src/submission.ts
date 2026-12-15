// Submission 2, Analytics track (Ebun Stocks), under three minutes, from public/submission, public/stocks and public/update: npx tsx src/submission.ts out/submission-2-analytics.mp4
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { ensureBeat } from "./beat.js";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? "out/submission-2-analytics.mp4");
mkdirSync(dirname(out), { recursive: true });
ensureBeat(resolve(here, "../public/beat.wav"));
const serveUrl = await bundle({ entryPoint: resolve(here, "index.ts"), publicDir: resolve(here, "../public") });
const executable = process.env.CHROME_PATH || undefined;
if (!executable) await ensureBrowser();
const composition = await selectComposition({ serveUrl, id: "Submission", browserExecutable: executable });
await renderMedia({ composition, serveUrl, codec: "h264", crf: 24, audioCodec: "aac", outputLocation: out, concurrency: 1, browserExecutable: executable });
console.log(`Wrote ${out}: ${(composition.durationInFrames / composition.fps).toFixed(0)}s`);
