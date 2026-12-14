import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { claimable, getBill, isExpired, getMembers, getSlots, nameOf, shortAddress, upsertUser, usernameOf } from "./bills.js";
import { coingeckoUsage } from "@ebun/stocks";
import { AuthError, verifyInitData } from "./auth/telegram.js";
import { HttpError } from "./errors.js";
import { usdPerFiat } from "./coingecko.js";
import { issueQuote } from "./quotes.js";
import { confirmQuote, submitQuote } from "./payments.js";
import { listPayableTokens } from "./tokens.js";
import { acknowledgeBuyNotice, buyTokens, confirmBuy, issueBuyQuote, stockBuyInfo, submitBuy } from "./buy.js";

export interface AppConfig {
  botToken: string;
  webappOrigin?: string;
  /** How long Telegram's signed initData stays acceptable. Telegram only refreshes it when the Mini App is reopened. */
  initDataMaxAgeSec?: number;
  /** Records the caller as a user. Replaceable so auth can be tested without a database. */
  ensureUser?: (u: { id: number; username?: string; firstName?: string }) => Promise<void>;
}

type Env = { Variables: { userId: number } };

export function createApp(cfg: AppConfig) {
  const maxAge = cfg.initDataMaxAgeSec ?? 24 * 60 * 60;
  const ensureUser = cfg.ensureUser ?? upsertUser;
  const app = new Hono<Env>();
  app.use("*", cors({ origin: cfg.webappOrigin ?? "*", allowHeaders: ["authorization", "content-type"] }));

  app.get("/health", (c) => c.json({ ok: true }));
  /** How many CoinGecko requests this server has made, by endpoint. Shown on the public "How we use CoinGecko" page. */
  app.get("/usage", (c) => c.json(coingeckoUsage()));

  /** Every protected call must carry Telegram's signed initData (`Authorization: tma <initData>`). It is verified on each request; nothing is stored. */
  const requireAuth = createMiddleware<Env>(async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    if (!header.startsWith("tma ")) return c.json({ error: "Open this from Telegram." }, 401);
    try {
      const u = verifyInitData(header.slice(4), cfg.botToken, maxAge);
      await ensureUser({ id: u.id, username: u.username, firstName: u.first_name });
      c.set("userId", u.id);
    } catch (e) {
      if (e instanceof AuthError) return c.json({ error: e.message }, 401);
      throw e;
    }
    await next();
  });

  app.get("/me", requireAuth, (c) => c.json({ id: c.get("userId") }));

  app.get("/bills/:ref", requireAuth, async (c) => {
    const bill = await getBill(c.req.param("ref"));
    if (!bill) return c.json({ error: "Bill not found" }, 404);
    const me = c.get("userId");
    const myName = await usernameOf(me);
    // CoinGecko's rate lets the payer see roughly what the bill is in dollars before they connect anything. Without it the page just leaves that line out.
    const [slots, members, creatorName, usdPerUnit] = await Promise.all([getSlots(bill.ref), getMembers(bill.ref), nameOf(bill.creatorId), usdPerFiat(bill.currency).catch(() => null)]);
    return c.json({
      ref: bill.ref, creatorName, usdPerUnit,
      // Who gets the money. Usually the creator, but a bill can pay out to any wallet.
      recipient: bill.paysOther && bill.merchantWallet ? { name: `Wallet ${shortAddress(bill.merchantWallet)}`, address: shortAddress(bill.merchantWallet), full: bill.merchantWallet, isCreator: false } : { name: creatorName, wallet: bill.merchantWallet ? shortAddress(bill.merchantWallet) : undefined, full: bill.merchantWallet ?? undefined, isCreator: true },
      amount: bill.amount, currency: bill.currency, note: bill.note, status: bill.status, mode: bill.mode, expiresAt: bill.expiresAt, expired: isExpired(bill),
      slots: slots.map((s) => ({ id: s.id, label: s.label, amount: s.amount, status: s.status, payerName: s.payerName, mine: s.payerId === me || s.userId === me || (!!s.username && !!myName && s.username === myName.toLowerCase()), claimable: bill.status === "open" && claimable(s, me, myName) })),
      members: members.map((m) => m.name),
      youPaid: slots.some((s) => s.payerId === me),
    });
  });

  app.get("/bills/:ref/tokens", requireAuth, async (c) => {
    const wallet = z.string().min(32).max(44).safeParse(c.req.query("wallet"));
    if (!wallet.success) return c.json({ error: "wallet required" }, 400);
    const slotId = z.coerce.number().int().positive().optional().safeParse(c.req.query("slot") || undefined);
    if (!slotId.success) return c.json({ error: "bad slot" }, 400);
    return c.json({ tokens: await listPayableTokens({ billRef: c.req.param("ref"), wallet: wallet.data, payerId: c.get("userId"), slotId: slotId.data }) });
  });

  app.post("/bills/:ref/quote", requireAuth, async (c) => {
    const body = z.object({ wallet: z.string().min(32).max(44), inputMint: z.string().min(32).max(44), slotId: z.number().int().positive().optional() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "wallet and inputMint required" }, 400);
    return c.json(await issueQuote({ billRef: c.req.param("ref"), payerId: c.get("userId"), payerWallet: body.data.wallet, inputMint: body.data.inputMint, slotId: body.data.slotId }));
  });

  app.post("/quotes/:id/submit", requireAuth, async (c) => {
    const body = z.object({ signedTransaction: z.string().min(100).max(4000) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "signedTransaction required" }, 400);
    return c.json(await submitQuote({ quoteId: c.req.param("id"), userId: c.get("userId"), signedTransaction: body.data.signedTransaction }));
  });

  app.post("/quotes/:id/confirm", requireAuth, async (c) => c.json(await confirmQuote({ quoteId: c.req.param("id"), userId: c.get("userId") })));

  // Buying a tokenized stock with any token. Same rules as paying a bill: the Mini App is never trusted.
  app.post("/buy/ack", requireAuth, async (c) => { await acknowledgeBuyNotice(c.get("userId")); return c.json({ ok: true }); });

  app.get("/buy/:symbol", requireAuth, async (c) => c.json(await stockBuyInfo(c.req.param("symbol"), c.get("userId"))));

  app.get("/buy/:symbol/tokens", requireAuth, async (c) => {
    const wallet = z.string().min(32).max(44).safeParse(c.req.query("wallet"));
    const usd = z.coerce.number().positive().safeParse(c.req.query("usd"));
    if (!wallet.success || !usd.success) return c.json({ error: "wallet and usd required" }, 400);
    return c.json({ tokens: await buyTokens({ symbol: c.req.param("symbol"), wallet: wallet.data, usd: usd.data }) });
  });

  app.post("/buy/:symbol/quote", requireAuth, async (c) => {
    const body = z.object({ wallet: z.string().min(32).max(44), inputMint: z.string().min(32).max(44), usd: z.number().positive() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "wallet, inputMint and usd required" }, 400);
    return c.json(await issueBuyQuote({ userId: c.get("userId"), symbol: c.req.param("symbol"), wallet: body.data.wallet, inputMint: body.data.inputMint, usd: body.data.usd }));
  });

  app.post("/buy/orders/:id/submit", requireAuth, async (c) => {
    const body = z.object({ signedTransaction: z.string().min(100).max(4000) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "signedTransaction required" }, 400);
    return c.json(await submitBuy({ orderId: c.req.param("id"), userId: c.get("userId"), signedTransaction: body.data.signedTransaction }));
  });

  app.post("/buy/orders/:id/confirm", requireAuth, async (c) => c.json(await confirmBuy({ orderId: c.req.param("id"), userId: c.get("userId") })));

  app.onError((e, c) => {
    if (e instanceof HttpError) return c.json({ error: e.message }, e.status);
    console.error(e);
    return c.json({ error: "Something went wrong on our side. Try again." }, 500);
  });

  return app;
}
