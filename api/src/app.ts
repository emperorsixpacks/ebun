import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { cors } from "hono/cors";
import { z } from "zod";
import { upsertUser, getBill } from "./bills.js";
import { AuthError, verifyInitData } from "./auth/telegram.js";
import { signSession, verifySession } from "./auth/session.js";
import { consumeLoginLink } from "./auth/links.js";
import { HttpError } from "./errors.js";
import { issueQuote } from "./quotes.js";
import { confirmQuote, submitQuote } from "./payments.js";

export interface AppConfig { botToken: string; jwtSecret: string; webappOrigin?: string }

export function createApp(cfg: AppConfig) {
  const app = new Hono<{ Variables: { userId: number } }>();
  app.use("*", cors({ origin: cfg.webappOrigin ?? "*", allowHeaders: ["authorization", "content-type"] }));

  app.get("/health", (c) => c.json({ ok: true }));

  // Inside Telegram: the Mini App sends Telegram's signed initData.
  app.post("/auth/telegram", async (c) => {
    const body = z.object({ initData: z.string().min(1) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "initData required" }, 400);
    try {
      const u = verifyInitData(body.data.initData, cfg.botToken);
      await upsertUser({ id: u.id, username: u.username, firstName: u.first_name });
      return c.json({ token: await signSession(cfg.jwtSecret, u.id) });
    } catch (e) {
      if (e instanceof AuthError) return c.json({ error: e.message }, 401);
      throw e;
    }
  });

  // Browser fallback: exchange the bot's one-time link token for a session.
  app.post("/auth/link", async (c) => {
    const body = z.object({ token: z.string().min(10).max(200) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "token required" }, 400);
    const id = await consumeLoginLink(body.data.token);
    if (!id) return c.json({ error: "This link is expired or already used. Ask the bot for a new one." }, 401);
    return c.json({ token: await signSession(cfg.jwtSecret, id) });
  });

  const requireAuth = createMiddleware<{ Variables: { userId: number } }>(async (c, next) => {
    const m = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "");
    try {
      c.set("userId", await verifySession(cfg.jwtSecret, m?.[1] ?? ""));
    } catch {
      return c.json({ error: "Sign in again" }, 401);
    }
    await next();
  });

  app.get("/bills/:ref", requireAuth, async (c) => {
    const bill = await getBill(c.req.param("ref"));
    if (!bill) return c.json({ error: "Bill not found" }, 404);
    return c.json({ ref: bill.ref, amount: bill.amount, currency: bill.currency, note: bill.note, status: bill.status });
  });

  app.post("/bills/:ref/quote", requireAuth, async (c) => {
    const body = z.object({ wallet: z.string().min(32).max(44), inputMint: z.string().min(32).max(44) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "wallet and inputMint required" }, 400);
    return c.json(await issueQuote({ billRef: c.req.param("ref"), payerId: c.get("userId"), payerWallet: body.data.wallet, inputMint: body.data.inputMint }));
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
