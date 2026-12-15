import Groq from "groq-sdk";
import { listPayments } from "@ebun/api";
import type { Turn } from "./session.js";
import { LIMITS, categoryStats, dailyCandles, findStock, listStocks, priceHistorySummary, recentTrades, signalsFor, stockProfile, whatsMoving, type Stock } from "@ebun/stocks";

/**
 * The analyst answers questions about tokenized stocks using only what its tools return, and can PROPOSE a watch or a buy.
 * It never acts: a proposal becomes a button the person taps. Buying is signed by them in the Mini App, so the agent can't spend anything.
 */

export type Proposal =
  | { kind: "watch" | "buy" | "unwatch"; symbol: string; name: string }
  | { kind: "setting"; setting: "alerts" | "recap"; value: "on" | "off" };
export interface AnalystResult { text: string; proposals: Proposal[]; looked: string[] }

const SYSTEM = `You are Ebun's market analyst for tokenized stocks on Solana. Your numbers come from CoinGecko, through your tools. You can also look up this person's payment history (my_payments): who paid them, who they paid, and which token was used. Report only what that tool returns.
Rules:
- Answer only from tool results. Call tools before you give any number. If a value is null, say "not available". Never invent or estimate a number, and never state a price target or predict where a price is going.
- Describe what the data shows and the trade-offs: moves, who is buying or selling, liquidity, how concentrated the holders are, and what the issuer can do (create more tokens, freeze accounts). Say when liquidity is thin.
- You may give a view ("worth a look", "I'd be careful") with the reasons from the data. You are not a financial adviser: say that in a few words when you recommend something.
- To suggest the person follow a stock, call propose_watch; to stop following one, propose_unwatch; to turn price alerts or the weekly recap on or off, propose_setting. To suggest they look at buying, call propose_buy. These only show a button; the person decides. Nothing changes until the person taps. So after a proposal say "tap the button to confirm" and never say a setting was changed, or that you bought, sold, watched or removed anything.
- For "what's moving", "what happened today" and similar questions, ALWAYS call market_overview first. Then at most five short lines, biggest price moves first, one line each saying what moved and why in plain words. Skip routine trading-volume remarks. A picture of the same list is sent with your answer, so do not recite every number; add one line on what is worth a closer look.
- If asked to predict a price or whether something will go up, say plainly that you can't predict it, then say what the data shows today.
- Heavy trading against a pool's size is "heavily traded", not "thin". Say "Tap the button below to add GLDX", never "GLDX is now on your watchlist".
- Call liquidity "thin" only when the data says so (a thin-liquidity signal, or a pool under $250,000). A pool of a few million dollars is not thin.
- Don't invent an "upside" or "downside" the data doesn't show. List the facts that matter, then the risks.
- Keep replies short and plain: a few sentences or a short list of lines starting with "- ". Plain text only: no asterisks, no bold, no tables, no headings. Put the symbol in capitals, like TSLAX.
- This is a conversation: earlier messages are included. Use them to understand "it", "that one", "what about gold?", "yes, do that" or "the second one". If your last message offered a button and the person says yes, offer it again with the tool. Don't repeat what you already said; answer what is new.
- If the question isn't about stocks or markets, say in one line that you help with bills and tokenized stocks.`;

const fn = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []): Groq.Chat.Completions.ChatCompletionTool => ({
  type: "function", function: { name, description, parameters: { type: "object", properties, required } },
});

export const TOOLS: Groq.Chat.Completions.ChatCompletionTool[] = [
  fn("market_overview", "The tokenized-stock market right now: category totals and the stocks that tripped a signal (big moves, unusual volume, price against buyers and sellers)."),
  fn("list_stocks", "Rank the tokenized stocks by a measure. Use for questions like biggest movers, most traded, deepest liquidity.", {
    sort_by: { type: "string", enum: ["change24h", "change7d", "volume24h", "liquidity", "marketCap"] },
    direction: { type: "string", enum: ["desc", "asc"], description: "desc = highest first" },
    min_liquidity_usd: { type: "number", description: "Skip stocks with less pool liquidity than this. Defaults to $250,000, because smaller pools give wild percentages from a few trades. Pass 0 only if asked for tiny pools." },
    limit: { type: "integer", minimum: 1, maximum: 15 },
  }, ["sort_by"]),
  fn("stock_detail", "Everything CoinGecko has on one stock: price and moves, 30-day price change, largest peak-to-trough drop over 90 days, volume, liquidity, buys and sells, holders, safety score, issuer controls, recent trades and signals.", { symbol: { type: "string", description: "Ticker or name, like nvdax or tesla" } }, ["symbol"]),
  fn("my_payments", "This person's confirmed payments, newest first: who paid, how much, which token was used, and the transaction. Use for questions like who paid me, what did I pay, or payments made with a given token.", {
    direction: { type: "string", enum: ["received", "sent"], description: "received = bills they made that were paid; sent = bills they paid" },
    search: { type: "string", description: "Optional word to match the note, the other person or the token symbol" },
  }),
  fn("my_watchlist", "The stocks this person already watches, with their current numbers."),
  fn("propose_watch", "Suggest following a stock. Shows the person a Watch button; nothing happens until they tap it.", { symbol: { type: "string" } }, ["symbol"]),
  fn("propose_unwatch", "Suggest no longer following a stock. Shows a button; nothing happens until the person taps it.", { symbol: { type: "string" } }, ["symbol"]),
  fn("propose_setting", "Suggest turning price alerts or the weekly recap on or off. Shows a button; nothing happens until the person taps it.", {
    setting: { type: "string", enum: ["alerts", "recap"] }, value: { type: "string", enum: ["on", "off"] },
  }, ["setting", "value"]),
  fn("propose_buy", "Suggest looking at buying a stock. Shows a Buy button that opens the buy screen, where the person decides and signs. Nothing happens until then.", { symbol: { type: "string" } }, ["symbol"]),
];

const r = (v: number | null | undefined, d = 2) => (typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(d)) : null);

const brief = (s: Stock) => ({
  symbol: s.symbol.toUpperCase(), name: s.name, priceUsd: r(s.price, 4), change24hPct: r(s.change24h), change7dPct: r(s.change7d),
  volume24hUsd: r(s.volume24h, 0), poolLiquidityUsd: r(s.liquidity, 0), marketCapUsd: r(s.marketCap, 0),
});

export interface Deps {
  stocks: () => Promise<Stock[]>;
  find: (q: string) => Promise<Stock | undefined>;
  detail: (s: Stock) => Promise<Record<string, unknown>>;
  moving: (all: Stock[]) => unknown;
  categories: () => Promise<unknown>;
  watched: (userId: number) => Promise<string[]>;
  /** This person's confirmed payments, optionally filtered by a word (note, person or token). */
  payments: (userId: number, direction: "received" | "sent", search?: string) => Promise<unknown>;
}

export const liveDeps = (watched: Deps["watched"]): Deps => ({
  stocks: listStocks,
  find: findStock,
  watched,
  payments: async (userId, direction, search) => (await listPayments(userId, { direction, search, limit: 10 })).map((p) => ({
    bill: p.note || "Payment request", amount: `${p.amount} ${p.currency}`, from: p.payer, to: p.payee,
    paidWith: p.token ? (p.tokenAmount !== null && p.token !== "USDC" ? `${p.tokenAmount} ${p.token}` : p.token) : "not recorded", received: `${p.usdc} USDC`, when: p.at.toISOString(), tx: p.signature,
  })),
  categories: () => categoryStats().catch(() => ({})),
  moving: (all) => whatsMoving(all, 8).map((m) => ({ symbol: m.stock.symbol.toUpperCase(), signals: m.signals.map((x) => x.text) })),
  detail: async (s) => {
    const [profile, trades, candles, history] = await Promise.all([stockProfile(s).catch(() => undefined), recentTrades(s.address).catch(() => undefined), dailyCandles(s.address, 8).catch(() => undefined), priceHistorySummary(s).catch(() => undefined)]);
    const buys = trades?.filter((t) => t.kind === "buy") ?? [], sells = trades?.filter((t) => t.kind === "sell") ?? [];
    return {
      ...brief(s), change1hPct: r(s.change1h),
      last24h: s.pressure24h ? { buys: s.pressure24h.buys, sells: s.pressure24h.sells, buyers: s.pressure24h.buyers, sellers: s.pressure24h.sellers } : null,
      coingeckoRank: profile?.rank ?? null, fromAllTimeHighPct: r(profile?.athChangePct), change30dPct: r(profile?.change30d), change1yPct: r(profile?.change1y),
      largestPeakToTroughDrop90dPct: r(history?.maxDrawdown90d),
      safetyScoreOutOf100: r(profile?.gtScore, 0), holders: profile?.holders ?? null, top10HoldersPct: r(profile?.top10Pct, 1),
      issuerCanCreateMoreTokens: profile?.mintable ?? null, issuerCanFreezeAccounts: profile?.freezable ?? null,
      recentLargeTrades: trades ? { buys: buys.length, sells: sells.length, buyUsd: r(buys.reduce((a, t) => a + t.usd, 0), 0), sellUsd: r(sells.reduce((a, t) => a + t.usd, 0), 0) } : null,
      signals: signalsFor(s, { candles, profile }).map((x) => x.text),
    };
  },
});

const SORTS = { change24h: (s: Stock) => s.change24h, change7d: (s: Stock) => s.change7d, volume24h: (s: Stock) => s.volume24h, liquidity: (s: Stock) => s.liquidity, marketCap: (s: Stock) => s.marketCap } as const;

/** Runs one tool call. The model's arguments are untrusted, so everything is checked here. */
export async function runTool(name: string, rawArgs: string, userId: number, deps: Deps, proposals: Proposal[]): Promise<unknown> {
  let a: Record<string, unknown> = {};
  try { a = rawArgs ? JSON.parse(rawArgs) : {}; } catch { return { error: "Arguments were not valid JSON." }; }
  switch (name) {
    case "market_overview": {
      const all = await deps.stocks();
      return { stocksTracked: all.length, categories: await deps.categories(), moving: deps.moving(all) };
    }
    case "list_stocks": {
      const key = String(a.sort_by) as keyof typeof SORTS;
      if (!(key in SORTS)) return { error: `sort_by must be one of ${Object.keys(SORTS).join(", ")}.` };
      // Pools under the "thin" line produce wild percentages from a few trades, so they are left out unless the person asks for them (min_liquidity_usd: 0).
      const min = a.min_liquidity_usd === undefined ? LIMITS.thinLiquidity : Number(a.min_liquidity_usd) || 0;
      const limit = Math.min(15, Math.max(1, Math.trunc(Number(a.limit)) || 8));
      const get = SORTS[key];
      const rows = (await deps.stocks()).filter((s) => get(s) !== null && (s.liquidity ?? 0) >= min);
      rows.sort((x, y) => (a.direction === "asc" ? 1 : -1) * ((get(x) as number) - (get(y) as number)));
      return { sortedBy: key, direction: a.direction === "asc" ? "asc" : "desc", stocks: rows.slice(0, limit).map(brief) };
    }
    case "stock_detail": {
      const s = await deps.find(String(a.symbol ?? ""));
      return s ? deps.detail(s) : { error: "No tokenized stock matches that." };
    }
    case "my_payments": {
      const direction = a.direction === "sent" ? "sent" : "received";
      const payments = await deps.payments(userId, direction, typeof a.search === "string" ? a.search.slice(0, 40) : undefined);
      return { direction, payments };
    }
    case "my_watchlist": {
      const syms = await deps.watched(userId);
      if (!syms.length) return { watching: [] };
      const all = await deps.stocks();
      return { watching: syms.map((x) => { const s = all.find((y) => y.symbol.toLowerCase() === x); return s ? brief(s) : { symbol: x.toUpperCase(), note: "not available right now" }; }) };
    }
    case "propose_setting": {
      if (!(a.setting === "alerts" || a.setting === "recap") || !(a.value === "on" || a.value === "off")) return { error: "setting must be alerts or recap, value on or off." };
      if (!proposals.some((p) => p.kind === "setting" && p.setting === a.setting)) proposals.push({ kind: "setting", setting: a.setting, value: a.value });
      return { shown: `A button to turn ${a.setting} ${a.value} will be shown. The person decides.` };
    }
    case "propose_watch":
    case "propose_unwatch":
    case "propose_buy": {
      const s = await deps.find(String(a.symbol ?? ""));
      if (!s) return { error: "No tokenized stock matches that." };
      const kind = name === "propose_buy" ? "buy" : name === "propose_unwatch" ? "unwatch" : "watch";
      if (!proposals.some((p) => p.kind === kind && "symbol" in p && p.symbol === s.symbol.toLowerCase())) proposals.push({ kind, symbol: s.symbol.toLowerCase(), name: s.name });
      return { shown: `A ${kind} button for ${s.symbol.toUpperCase()} will be shown. The person decides.` };
    }
    default: return { error: `Unknown tool ${name}.` };
  }
}

export type Complete = (messages: Groq.Chat.Completions.ChatCompletionMessageParam[]) => Promise<Groq.Chat.Completions.ChatCompletionMessage>;

const MAX_STEPS = 6;

/** The model sometimes says a change is done when it has only offered a button. This catches that wording. */
export const claimsDone = (t: string): boolean =>
  /\b(is now|are now|has been|have been|was|were|i('ve| have)|successfully)\b[^.\n]*\b(added|removed|watching|watchlist|turned (on|off)|switched|updated|bought|purchased|unwatched|saved)\b/i.test(t);

/** The loop: let the model call tools, hand back the results, and stop at its answer. Exported with the model call injected so it can be tested. */
export async function analyse(question: string, userId: number, complete: Complete, deps: Deps, history: Turn[] = []): Promise<AnalystResult> {
  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [{ role: "system", content: SYSTEM }, ...history, { role: "user", content: question }];
  const proposals: Proposal[] = [], looked: string[] = [];
  for (let step = 0; step < MAX_STEPS; step++) {
    const msg = await complete(messages);
    const calls = msg.tool_calls ?? [];
    if (!calls.length) return { text: (proposals.length && claimsDone(msg.content ?? "") ? "Tap the button below to confirm." : withoutPhantomButton(plain(msg.content?.trim() ?? ""), proposals.length > 0)) || "I couldn't find an answer in the data.", proposals, looked };
    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: calls });
    for (const call of calls) {
      let out: unknown;
      try { out = await runTool(call.function.name, call.function.arguments, userId, deps, proposals); }
      catch (e) { out = { error: `CoinGecko data is unavailable right now (${e instanceof Error ? e.message : "error"}).` }; }
      if (!looked.includes(call.function.name)) looked.push(call.function.name);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out).slice(0, 12_000) });
    }
  }
  return { text: "That took more steps than I allow. Try a narrower question.", proposals, looked };
}

/** Telegram shows plain text as typed, so remove markdown the model adds anyway. */
/** The model sometimes says "tap the button" when it offered none. Remove that sentence unless a button really exists. */
export const withoutPhantomButton = (t: string, hasButtons: boolean): string => (hasButtons ? t : t.replace(/\s*\(?\s*(?:you can )?tap the button[^.)\n]*[.)]*/gi, "").trim());

export const plain = (t: string): string => t.replace(/^\s*[*•]\s+/gm, "- ").replace(/\*\*|__|`|^#{1,6}\s+/gm, "");

export function createAnalyst(apiKey: string, model: string, watched: Deps["watched"]) {
  const groq = new Groq({ apiKey });
  const deps = liveDeps(watched);
  const complete: Complete = async (messages) => (await groq.chat.completions.create({ model, temperature: 0.2, messages, tools: TOOLS, tool_choice: "auto" })).choices[0]!.message;
  return (question: string, userId: number, history: Turn[] = []) => analyse(question, userId, complete, deps, history);
}
