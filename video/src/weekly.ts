// Make and send everyone's weekly video. Runs from GitHub Actions on Mondays.
//   DRY_RUN=1     render the videos into ./out and send nothing
//   ONLY_USER=<telegram id>   send to just this person (ignores the 6-day wait)
//   MAX_VIDEOS=20   most videos to render in one run
import { mkdirSync, readFileSync } from "node:fs";
import { db } from "@ebun/api";
import { listStocks, loadWeek } from "@ebun/stocks";
import { renderWeek } from "./render.js";

const { BOT_TOKEN, DRY_RUN, ONLY_USER } = process.env;
const MAX = Number(process.env.MAX_VIDEOS ?? 20);
if (!DRY_RUN && !BOT_TOKEN) throw new Error("BOT_TOKEN is required (or set DRY_RUN=1)");

const CAPTION = "Your week in tokenized stocks. Data provided by CoinGecko, not financial advice. /recap off to stop these.";

interface Person { id: number; symbols: string[] }

/** Everyone due a video, with what they watch. People who watch nothing get the market video. */
async function due(): Promise<Person[]> {
  const rows = await db().query<{ id: string; symbols: string[] }>(
    `select u.telegram_id as id, coalesce(array_agg(w.symbol order by w.symbol) filter (where w.symbol is not null), '{}') as symbols
     from users u left join watchlist w on w.user_id = u.telegram_id
     where ${ONLY_USER ? "u.telegram_id = $1" : "u.recap_off = false and (u.video_sent_at is null or u.video_sent_at < now() - interval '6 days')"}
     group by u.telegram_id`,
    ONLY_USER ? [ONLY_USER] : [],
  );
  return rows.rows.map((r) => ({ id: Number(r.id), symbols: r.symbols }));
}

/** Take a person's turn for this week. False when another run already sent theirs. */
async function claim(id: number): Promise<boolean> {
  if (ONLY_USER) return true;
  const r = await db().query("update users set video_sent_at = now() where telegram_id = $1 and (video_sent_at is null or video_sent_at < now() - interval '6 days')", [id]);
  return (r.rowCount ?? 0) > 0;
}
const release = (id: number) => ONLY_USER ? undefined : db().query("update users set video_sent_at = null where telegram_id = $1", [id]);

type Sent = { ok: true; fileId: string } | { ok: false; error: string };

/** Send a video: upload the file the first time, then reuse Telegram's copy of it for everyone else with the same video. */
async function send(chat: number, video: string | { file: string; seconds: number }): Promise<Sent> {
  let last: Sent = { ok: false, error: "not tried" };
  for (let attempt = 1; attempt <= 3; attempt++) {
    last = await sendOnce(chat, video);
    // Only network trouble is worth another go; Telegram's own answers (blocked, chat not found) will not change.
    if (last.ok || !/fetch failed|ETIMEDOUT|ECONN|timeout|aborted|EAI_AGAIN/i.test(last.error)) return last;
    await new Promise((r) => setTimeout(r, attempt * 3000));
  }
  return last;
}

async function sendOnce(chat: number, video: string | { file: string; seconds: number }): Promise<Sent> {
  const form = new FormData();
  form.set("chat_id", String(chat));
  form.set("caption", CAPTION);
  form.set("supports_streaming", "true");
  if (typeof video === "string") form.set("video", video);
  else {
    form.set("video", new Blob([readFileSync(video.file)], { type: "video/mp4" }), "week.mp4");
    form.set("width", "720"); form.set("height", "1280"); form.set("duration", String(Math.round(video.seconds)));
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendVideo`, { method: "POST", body: form, signal: AbortSignal.timeout(120_000) });
    const j = (await r.json()) as { ok: boolean; description?: string; result?: { video?: { file_id: string } } };
    return j.ok && j.result?.video ? { ok: true, fileId: j.result.video.file_id } : { ok: false, error: j.description ?? `HTTP ${r.status}` };
  } catch (e) {
    // A network failure is not the person's fault: report it so their turn is given back and they get the video next run.
    return { ok: false, error: e instanceof Error ? `${e.message} ${(e.cause as { code?: string } | undefined)?.code ?? ""}`.trim() : String(e) };
  }
}

const people = await due();
const groups = new Map<string, Person[]>();
for (const p of people) groups.set(p.symbols.join(","), [...(groups.get(p.symbols.join(",")) ?? []), p]);
console.log(`${people.length} people due, ${groups.size} different videos${groups.size > MAX ? `, doing the ${MAX} most shared and leaving the rest for the next run` : ""}.`);

const all = await listStocks();
mkdirSync("out", { recursive: true });
let sent = 0, failed = 0, n = 0;
for (const [key, members] of [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, MAX)) {
  const label = key || "market";
  try {
    const facts = await loadWeek(all, key ? key.split(",") : []);
    const made = await renderWeek(facts, `out/${++n}-${label.replace(/[^a-z0-9,]/gi, "_").slice(0, 40)}.mp4`, ".work");
    if (!made) { console.log(`[${label}] nothing to show, skipped`); continue; }
    console.log(`[${label}] rendered ${made.seconds.toFixed(0)}s for ${members.length} people`);
    if (DRY_RUN) continue;
    let fileId: string | undefined;
    for (const p of members) {
      if (!(await claim(p.id))) continue;
      const r = await send(p.id, fileId ?? made);
      if (r.ok) { fileId ??= r.fileId; sent++; }
      else { failed++; console.log(`  ${p.id}: ${r.error}`); if (!/blocked|deactivated|chat not found/i.test(r.error)) await release(p.id); }
    }
  } catch (e) {
    failed++;
    console.error(`[${label}] failed:`, e instanceof Error ? e.message : e);
  }
}
console.log(`Done. Sent ${sent}, failed ${failed}.`);
await db().end();
process.exit(failed && !sent ? 1 : 0);
