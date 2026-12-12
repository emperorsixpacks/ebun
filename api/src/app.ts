import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { CURRENCIES, claimable, createBill, getBill, getMembers, getSlots, hasPayoutWallet, upsertUser, usernameOf } from "./bills.js";
import { AuthError, verifyInitData } from "./auth/telegram.js";
import { HttpError } from "./errors.js";
import { issueQuote } from "./quotes.js";
import { confirmQuote, submitQuote } from "./payments.js";
import { listPayableTokens } from "./tokens.js";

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

  app.get("/me/wallet", requireAuth, async (c) => c.json({ set: await hasPayoutWallet(c.get("userId")) }));

  // The bill form in the Mini App. The creator is always the verified Telegram user, never a field in the body.
  const newBill = z.object({
    currency: z.enum(CURRENCIES),
    note: z.string().max(200).optional(),
    mode: z.enum(["equal", "custom", "join"]),
    amount: z.number().positive().optional(),
    shares: z.number().int().min(1).max(50).optional(),
    allocations: z.array(z.object({ name: z.string().max(40), amount: z.number().positive(), mine: z.boolean().optional() })).max(50).optional(),
    creatorIn: z.boolean().optional(),
  });
  app.post("/bills", requireAuth, async (c) => {
    const body = newBill.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "That bill isn't valid. Check the amount, currency and people." }, 400);
    const b = body.data;
    try {
      const bill = await createBill({
        creatorId: c.get("userId"), currency: b.currency, note: b.note, creatorIn: b.creatorIn,
        amount: b.mode === "custom" ? undefined : b.amount, shares: b.mode === "equal" ? b.shares : undefined,
        allocations: b.mode === "custom" ? b.allocations : undefined, collect: b.mode === "join",
      });
      return c.json({ ref: bill.ref });
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
  });

  app.get("/bills/:ref", requireAuth, async (c) => {
    const bill = await getBill(c.req.param("ref"));
    if (!bill) return c.json({ error: "Bill not found" }, 404);
    const me = c.get("userId");
    const myName = await usernameOf(me);
    const [slots, members] = await Promise.all([getSlots(bill.ref), getMembers(bill.ref)]);
    return c.json({
      ref: bill.ref, amount: bill.amount, currency: bill.currency, note: bill.note, status: bill.status, mode: bill.mode,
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

  app.onError((e, c) => {
    if (e instanceof HttpError) return c.json({ error: e.message }, e.status);
    console.error(e);
    return c.json({ error: "Something went wrong on our side. Try again." }, 500);
  });

  return app;
}
