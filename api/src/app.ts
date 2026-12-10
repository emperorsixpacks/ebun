import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { getBill, upsertUser } from "./bills.js";
import { AuthError, verifyInitData } from "./auth/telegram.js";
import { signSession, verifySession } from "./auth/session.js";
import { consumeLoginLink } from "./auth/links.js";
import { HttpError } from "./errors.js";
import { issueQuote } from "./quotes.js";
import { confirmQuote, submitQuote } from "./payments.js";
import { listPayableTokens } from "./tokens.js";

export interface AppConfig {
  botToken: string;
  jwtSecret: string;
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

  // Browser fallback only: exchange the bot's one-time link token for a session.
  app.post("/auth/link", async (c) => {
    const body = z.object({ token: z.string().min(10).max(200) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "token required" }, 400);
    const id = await consumeLoginLink(body.data.token);
    if (!id) return c.json({ error: "This link is expired or already used. Ask the bot for a new one." }, 401);
    return c.json({ token: await signSession(cfg.jwtSecret, id) });
  });

  /**
   * Every protected call proves who it is from:
   *   Authorization: tma <initData>   (Telegram Mini App; verified on every request, nothing stored)
   *   Authorization: Bearer <session> (browser fallback)
   */
  const requireAuth = createMiddleware<Env>(async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    try {
      if (header.startsWith("tma ")) {
        const u = verifyInitData(header.slice(4), cfg.botToken, maxAge);
        await ensureUser({ id: u.id, username: u.username, firstName: u.first_name });
        c.set("userId", u.id);
      } else if (header.startsWith("Bearer ")) {
        c.set("userId", await verifySession(cfg.jwtSecret, header.slice(7)));
      } else {
        return c.json({ error: "Open this from Telegram" }, 401);
      }
    } catch (e) {
      return c.json({ error: e instanceof AuthError ? e.message : "Sign in again" }, 401);
    }
    await next();
  });

  app.get("/me", requireAuth, (c) => c.json({ id: c.get("userId") }));

  app.get("/bills/:ref", requireAuth, async (c) => {
    const bill = await getBill(c.req.param("ref"));
    if (!bill) return c.json({ error: "Bill not found" }, 404);
    return c.json({ ref: bill.ref, amount: bill.amount, currency: bill.currency, note: bill.note, status: bill.status });
  });

  app.get("/bills/:ref/tokens", requireAuth, async (c) => {
    const wallet = z.string().min(32).max(44).safeParse(c.req.query("wallet"));
    if (!wallet.success) return c.json({ error: "wallet required" }, 400);
    return c.json({ tokens: await listPayableTokens({ billRef: c.req.param("ref"), wallet: wallet.data }) });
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
