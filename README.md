# ebun

Pay a bill priced in your local currency with any Solana token you hold. The merchant always receives USDC, straight into their own wallet. Everything runs inside Telegram, and nothing is ever custodial: the bot and server never hold keys or tokens.

Built from Dec 1 for the CoinGecko Long Tail hackathon (Consumer Apps track).

## Layout
| Package | What it is |
|---|---|
| `api/` | Hono server and shared library: Postgres, Telegram auth, bills, quotes, payments |
| `bot/` | grammY bot with a Groq tool-calling agent that turns "bill 15k NGN for lunch" into a payment link |
| `miniapp/` | Telegram Mini App (Vite + React): bill, token picker, quote, WalletConnect signing |

## Setup
1. `npm install`
2. Configure environment variables. Each package has its own `.env.example`:
   - `api/.env.example`, `bot/.env.example`, `miniapp/.env.example`
   - Or use the global `.env.example` at the root, copied to `.env`. A package's own `.env` overrides the root one.
   - The Mini App reads only `miniapp/.env` (Vite exposes only `VITE_*` values to the browser).
3. Apply the database schema: `npm run migrate`
4. Run each piece in its own terminal:
   - `npm run dev:api`
   - `npm run dev:bot`
   - `npm run dev:app`
5. Telegram only opens Mini Apps over HTTPS, so expose the Mini App with a tunnel and set `WEBAPP_URL` to that URL. Add the same domain to your Reown project.

`npm run check -w api` verifies your CoinGecko, Jupiter and RPC settings without sending anything.
`npm test` runs the API tests. `npm run typecheck` checks every package.

The design kit is at `/?kit` in a normal browser (development only).
