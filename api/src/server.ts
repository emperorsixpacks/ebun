import { serve } from "@hono/node-server";
import { z } from "zod";
import { createApp } from "./app.js";

const env = z.object({
  BOT_TOKEN: z.string().min(10),
  WEBAPP_URL: z.string().url().optional(),
  PORT: z.coerce.number().default(8787),
}).parse(process.env);

const app = createApp({ botToken: env.BOT_TOKEN, webappOrigin: env.WEBAPP_URL && new URL(env.WEBAPP_URL).origin });
serve({ fetch: app.fetch, port: env.PORT }, (i) => console.log(`API on :${i.port}`));
