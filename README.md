# Ebun

Pay a bill priced in your local currency with **any Solana token you hold**. The person being paid always receives USDC, straight into their own wallet. It all runs inside Telegram, and it is non-custodial: the bot and the server never hold keys or tokens.

Built from **Dec 1** for the CoinGecko Long Tail hackathon.

| Product | Track | Folder |
|---|---|---|
| **Ebun**: a Telegram bot and Mini App for paying and splitting bills with any token | Consumer Apps | `api/`, `bot/`, `miniapp/` |
| **Ebun Stocks**: tokenized stocks on Solana, turned into charts and recaps people can share | Analytics, Data & Media | `stocks/` (also wired into the bot) |

## Try it
- Telegram bot: [@with_ebun_bot](https://t.me/with_ebun_bot) (Mini App: https://ebun-miniapp.vercel.app, opened from the bot)
- Stocks dashboard: https://ebun-stocks.onrender.com (how CoinGecko is used, with live request counts: https://ebun-stocks.onrender.com/coingecko)

## Screenshots
The two Mini App screens use demo data (a made-up bill); the other two are made from live CoinGecko data.

| Paying: pick any token. Risky ones are blocked with the reason | Paid: the receipt |
|---|---|
| ![Token picker with a blocked token and the locked price](docs/screenshots/pay-tokens.png) | ![Receipt after paying](docs/screenshots/pay-receipt.png) |

| Stocks: the what's-moving card the bot sends | Stocks: a stock page with its 90-day chart |
|---|---|
| ![What's moving today card](docs/screenshots/stocks-moving-card.png) | ![Stock page](docs/screenshots/stocks-page.png) |

## How it works (Ebun)
1. Someone makes a bill in the bot: "bill 15k NGN for lunch", or in any chat with `@with_ebun_bot 15000 NGN lunch split 4`.
2. A card appears with a **Pay** button. People pay from a link into the bot, which opens the Mini App.
3. The payer connects a wallet. The app lists the Solana tokens they hold, shows a live quote, and flags risky tokens with a plain-language reason.
4. They sign **one** transaction that swaps their token to USDC and pays the recipient directly.
5. The server confirms the payment on chain, the card updates, and the bot posts a receipt.

**Splitting in groups:** equal shares, custom amounts per person, "join first, then split", the creator covering a share, and charging only the people tagged. Nobody is charged until they approve in their own wallet. A bill can also pay out to a different wallet, so a friend organising a split needn't be the recipient.

**In groups and in private:** `/bill@with_ebun_bot @ada and @bayo 200ngn and me for coke` splits a bill in a Telegram group. The host's own share is covered (or, if the bill pays another wallet, the host pays too). Each tagged person also gets a private message with the sender's tappable name, the group it came from and a Pay button, and the group card edits itself as people pay. People who haven't started the bot yet are matched to their bill the first time they do. A bill is good for 30 minutes and then shows as expired. The creator is told who paid and with which token, and `/payments [word]` and `/sent [word]` search every payment by person, note or token.

**Safety rules, enforced on the server (the Mini App is never trusted):**
- A quote expires after about 60 seconds, with a maximum slippage. Expiry is checked server-side.
- The signed transaction must be byte-identical to the one we quoted, or it is refused.
- A token is blocked, with a reason, if its pools are too shallow, if CoinGecko can't verify it, if it looks like a honeypot, or if its CoinGecko safety score is too low. The check fails closed.
- Every share can be paid once. Payment is confirmed by the recipient's USDC balance change, not by the app's word.
- Every Mini App request is authenticated with Telegram's signed `initData`. There are no sessions.

### Getting paid by anyone

- **Pay-me code.** `/qr` gives you a QR code (and link) that anyone can scan. They say how much and in which currency, pick any Solana token, and the USDC lands in your payout wallet. You are told when it arrives. Made for a freelancer or a shop counter. One person can make at most five requests an hour from a code.
- **A different wallet.** Say "bill 15k NGN for lunch, pay it to 9Wz…" and that bill pays out to that address instead of your own. The person paying sees where the money is going.
- **Named people.** In a private chat, tag someone ("bill @tunde 2000 NGN lunch") and the bot messages them the pay link, if they have started the bot. If not, it tells you so you can send the link.
- **A QR for any bill.** Open bill cards have a QR code button, to show someone in person.

## How the CoinGecko API is used
CoinGecko data is what makes pay-with-any-token possible, and it is shown (with attribution) in the app and bot.

| Where | Endpoint | Used for |
|---|---|---|
| Quotes | `exchange_rates` | Converting the bill's currency (NGN, EUR, GBP, CAD, AUD, MYR, PHP) to USD. The rate is shown on the price ticket. A bill in USD needs no conversion. |
| Quotes | onchain `simple/networks/solana/token_price` with total reserve | Live USD price and pool liquidity of the token being paid with |
| Token picker | onchain `networks/solana/tokens/multi` | Name, symbol, decimals, logo, price and liquidity for every token in the wallet, in one request |
| Risk flags | onchain `networks/solana/tokens/{address}/info` | GeckoTerminal safety score and honeypot flag, which decide whether a token is blocked |
| Stocks | `coins/markets` (category `xstocks-ecosystem`) | The list of tokenized stocks with price, 24h and 7d change, volume |
| Stocks | `coins/list?include_platform=true` | Which of them have a Solana address |
| Stocks | onchain `tokens/multi` with `include=top_pools` | Pool liquidity and volume, plus each stock's main pool in the same request: its price change (fills the missing 24h change for 20+ stocks), buys and sells, and buyer and seller counts. Market cap too. |
| Stocks | onchain `tokens/{address}/ohlcv/{timeframe}` | The price charts, week sparklines, and the daily volume behind the weekly video |
| Stocks | onchain `tokens/{address}/holders_chart` and `/pools` | Holder count and how it moved, and where the liquidity sits |
| Stocks | `coins/{id}` | Market cap rank, distance from the all-time high, 30-day and 1-year moves |
| Stocks | `coins/categories` | Market cap, 24h change and volume of the whole tokenized-stocks category, on the dashboard |
| Stocks | `coins/{id}/market_chart` | Fills the price chart for stocks with no onchain history (27 of 107 have no pool data) |
| Stocks | onchain `tokens/{address}/trades` | The latest trades on each stock page |
| Stocks, buying | onchain `tokens/{address}/info` | Safety score and its parts, top-10 holder share, and whether the issuer can still mint or freeze the token, shown before you buy |
| Buying | the same price, liquidity and safety endpoints | The stock and the token paying for it are both checked, and a swap that falls more than 3% short of CoinGecko's price is refused |

Every request is counted by endpoint and listed with live numbers on the public page `/coingecko` of the stocks service (https://ebun-stocks.onrender.com/coingecko). Responses are cached, and if CoinGecko fails the last good copy is served for stock data. Payment quotes always use a fresh price and never a stale one. If a value is missing the UI says "not available", never a guess. Pages and images carry the text "Data from CoinGecko".

### Attribution

Following CoinGecko's attribution guide, every place that shows CoinGecko data credits it next to the data, in these words: "Data provided by CoinGecko" (price and market data, and on-chain data, which reaches us through the CoinGecko API).

- Web pages (dashboard, stock pages, embeds, email blocks) and the Mini App carry the line with a link to coingecko.com tagged `?utm_source=ebun&utm_medium=referral`.
- Pictures made on the server (the share cards, the what's-moving card, charts) have the line in their footer, so it travels with them.
- Bot messages that show data (the analyst's answers, alerts, the watchlist, the weekly recap) end with it.
- Ebun is built for the CoinGecko Long Tail hackathon. It is not endorsed by CoinGecko and doesn't say otherwise. We use the text credit; we haven't added the logo, which would come from CoinGecko's brand kit.

### Where CoinGecko decides, not just displays

Showing numbers is the easy part. These are the places where a CoinGecko number changes what the product does:

| Decision | CoinGecko number | Rule |
|---|---|---|
| Which tokens can pay, and which are blocked | pool liquidity, safety score, honeypot flag | A token under the liquidity floor, under the score floor or flagged as a honeypot is blocked, with the reason shown |
| Whether a purchase quote is created | coin price and onchain pool price | The two CoinGecko prices for a stock must agree within 2%, or no quote is made |
| Whether the swap route is fair | coin price | The route must give within 3% of what CoinGecko's price implies |
| How much of a stock you can buy at once | pool liquidity | At most 1% of the pool (and at most $500), so a purchase is never a large part of it |
| Which stocks are "moving" | 24h and 1h change, buys and sells, buyers and sellers, volume against pool liquidity, daily volume history | Fixed rules in `stocks/src/signals.ts`, each with its threshold written down in one place and a test. A signal describes what happened and never predicts |
| Which stocks make the week's biggest-moves board | 7-day change and pool liquidity | Pools under $250K are left out, so a dead pool's -30% never tops the board |
| Who gets a message | the same signals | The bot checks watched stocks every 15 minutes and sends the "watch" signals: once per kind of signal per stock per day, at most 6 a day, `/alerts off` to stop |
| What the weekly video says | daily candles, holders | Rules write each scene from the numbers, nothing else |

### The analyst (an agent that reads the data and suggests)

Ask the bot about stocks in plain words ("what's moving today?", "is TSLAX worth a look?", "compare NVDAX and SPYX") or with `/ask`. A Groq model (`openai/gpt-oss-120b`) answers by calling read-only tools that return CoinGecko's numbers: a market overview, a ranking by any measure, one stock in full, your own payments and your watchlist. "What's moving today?" comes back as a picture card with a short answer. Its rules, in `bot/src/analyst.ts`:

- It may only use what a tool returned, says "not available" for a missing value, and says plainly that it can't predict a price.
- It can **propose** a watch, an unwatch, a setting change or a buy. A proposal is only a button; you tap it. A buy opens the Mini App where you read the notice and sign yourself. The agent has no way to spend, sign or change anything on its own.
- Tool arguments from the model are validated, a tool failure is handed back to the model as an error instead of crashing, and a run is capped at six steps.

## How Solana is used
- **Holdings:** token accounts are read straight from the chain for both the Token and Token-2022 programs, so the picker only offers what the wallet actually holds.
- **One-transaction swap and pay:** the route comes from Jupiter Swap V2 (`/build`, exact-in). The server builds the final transaction so the swap output goes to the recipient's USDC account, adds a memo `ebun:<quote id>`, and **simulates** it before the payer sees it.
- **Non-custodial signing:** the payer signs in their own wallet over WalletConnect (Reown AppKit). We never see keys.
- **Confirmation:** the server broadcasts the signed transaction and confirms it by the recipient's USDC balance change. A claimed-slot lock stops one share being paid twice.
- **Tokenized stocks:** the Stocks product reads xStocks (SPL tokens) and their onchain pools on Solana.

### Buying a tokenized stock
In the bot, `/buy nvda` (or the Buy button on a stock) opens the Mini App. The first time, you read and accept a notice (stocks may be restricted where you live, and this is not financial advice); the API refuses quotes until you have. Then you pick $10, $25, $50 or $100, connect a wallet, and choose what to pay with from what the wallet actually holds. The server checks both the stock and your token against CoinGecko (liquidity, safety score, honeypot), asks Jupiter for the route, and builds one transaction: create your Token-2022 stock account if missing, swap, memo. It simulates the transaction, and shows you the price against CoinGecko's. You sign in your own wallet and the stock lands in it, so Ebun never holds it. The server confirms it by your stock balance rising by at least the quoted minimum.

`npm run e2e -w api` runs both flows over HTTP against live CoinGecko, Jupiter and Solana data (nothing is signed), on a local database only.

## Ebun Stocks
Live at **https://ebun-stocks.onrender.com**. A dashboard of tokenized stocks on Solana with price, 24h and 7d change, volume and pool liquidity. Each stock has a one-line takeaway written by rules from the fetched numbers only (no invented figures).

**Share it anywhere.** Every stock, and any list of stocks, has a link that unfolds into a card when pasted into Telegram, WhatsApp, X, Slack or iMessage:
- **Stock page:** `/s/tslax` has an interactive chart you can hover, share buttons (Copy link, Telegram, WhatsApp, X) and a "Copy for email" button.
- **Card image:** `/share/tslax.png?range=30d` is a 1200x630 card with price, change, chart, takeaway, volume, liquidity, holder count and the pool where most liquidity sits.
- **Animated GIF:** `/share/tslax.gif?range=30d` is the chart drawing itself. It plays in email and chats, and links back to the page.
- **Email image:** `/embed/tslax.svg?range=7d` is a server-rendered SVG, always fresh with a short cache. Email clients block JavaScript, so email uses an image that links to the interactive page.
- **Web embed:** `/embed/tslax?range=30d` is an interactive chart for an iframe. Each stock page shows the copy-paste snippets.
- **Groups of stocks:** `/m` is the week's biggest moves, and `/l?s=nvda,tslax,spyx` is a list anyone can pick. Each has its own card.
- **JSON:** `/api/stocks` and `/api/stocks/:symbol/chart`.

**In the bot:** `/stocks`, `/stock nvda`, `/watch nvda`, `/watchlist`, `/share` and `/recap`. Replies carry a link that unfolds into the card. A recap of the week's biggest movers is sent automatically every Monday to everyone who started the bot (`/recap off` stops it).

Where the stocks data comes from beyond the table above: holder counts use `tokens/{address}/holders_chart`, and the top pool uses `tokens/{address}/pools`.

Each stock page also shows a recent-history panel (30-day move and the biggest drop from a peak over 90 days, from daily candles). Not built yet: a wallet view of the tokenized stocks you hold.

## Layout
| Package | What it is |
|---|---|
| `api/` | Hono server and shared library: Postgres, Telegram auth, bills, quotes, payments |
| `bot/` | grammY bot with a Groq tool-calling agent, plus the stock commands and recap sender |
| `miniapp/` | Telegram Mini App (Vite, React): bill, token picker, quote, WalletConnect signing, receipt |
| `stocks/` | Tokenized stocks dashboard, share cards (PNG, GIF, SVG), embeds and recap text (used by the bot too) |
| `video/` | Remotion code for the weekly recap video and the short update clips |

### Weekly video

Every Monday the bot also sends each person a short vertical video of their week, built from CoinGecko data only: the biggest gainer and drop with the price line drawing itself, trading volume against the week before (daily OHLCV candles), holder growth (`holders_chart`), and a roundup of the whole watchlist. A scene is left out when CoinGecko has no number for it, and every caption is written by rules from the fetched numbers.

It is made with [Remotion](https://www.remotion.dev) in `video/` and runs as a GitHub Actions job (`.github/workflows/weekly-video.yml`), not on Render, because rendering needs about 1.1 GB of memory. People with the same watchlist share one render and one upload. Add the repository secrets `DATABASE_URL`, `BOT_TOKEN` and `COINGECKO_API_KEY`, then run the workflow by hand (Actions, Weekly video, Run workflow) with `dry_run` to see the videos without sending, or `only_user` to send one to yourself. `/recap off` stops both the text recap and the video.

To make one locally: `cd video && CHROME_PATH=$(which google-chrome) npx tsx --env-file=../.env src/make.ts week.mp4 nvdax tslax`. A voice-over is supported through Groq text-to-speech (`VIDEO_VOICE=1`) but is off until the account accepts the model's terms.

## Setup
Needs Node 22+, a Postgres database (Neon works), and keys for CoinGecko, Groq, Jupiter, Telegram (BotFather) and a Reown project.

1. `npm install`
2. Configure environment variables. Every package has its own `.env.example`:
   - `api/.env.example`, `bot/.env.example`, `miniapp/.env.example`, `stocks/.env.example`
   - Or copy the global `.env.example` at the root to `.env`. A package's own `.env` overrides the root one.
   - The Mini App reads only `miniapp/.env` (Vite exposes only `VITE_*` values to the browser).
   - Never commit real keys. Only the `.env.example` files are in the repo.
3. Apply the database schema: `npm run migrate`
4. Run each piece in its own terminal:
   - `npm run dev:api`
   - `npm run dev:bot`
   - `npm run dev:app`
   - `npm run dev:stocks` (the stocks dashboard, on port 8790)
   - To make the bot's stock replies link to it, set `STOCKS_URL` on the bot, and `PUBLIC_URL` on the stocks service, to its public https address. Share previews need a public address.
5. Telegram only opens Mini Apps over HTTPS, so expose the Mini App with a tunnel (or deploy it) and set `WEBAPP_URL` to that address. Add the same domain to your Reown project's allowed domains.
6. In @BotFather, enable inline mode (`/setinline`) and inline feedback (`/setinlinefeedback`), and set Group Privacy so the bot can read @mentions in groups.

`npm run check -w api` verifies your CoinGecko, Jupiter and RPC settings without sending anything. `npm test` runs the API and stocks tests, and `npm run typecheck` checks every package. A step-by-step guide to trying every feature is in [docs/TESTING.md](docs/TESTING.md). The design kit is at `/?kit` in a normal browser (development only).

## Troubleshooting
- **The wallet modal spins forever and the QR code never loads.** Wallet connection goes through Reown's relay (`relay.walletconnect.org`). Some networks and DNS servers don't resolve it. Switch your DNS to `1.1.1.1` or `8.8.8.8`, use mobile data, or use a VPN.
- **Wallets that work from inside Telegram:** Trust Wallet, Backpack, OKX, Bitget, Exodus and Jupiter. Phantom and Solflare have no phone link in Reown's registry, so the app hides them.
- **"Open this in Telegram":** the Mini App only works when opened from the bot.

## Status and limits
- Not yet verified with a real mainnet payment or stock purchase, or end to end inside Telegram on a phone (group bills, private messages to tagged people, inline mode, the what's-moving photo): quotes, simulation and every refusal path are tested against live data, but nothing has been signed and sent. Try it with $5 first.
- The public Solana RPC is rate limited. Set `SOLANA_RPC_URL` to a private one for real use.
- The stocks dashboard is a separate Render service (`ebun-stocks`), created in the Render dashboard rather than in `render.yaml`, because its CoinGecko key is a secret. Its build command is `npm install --include=dev -w stocks && npm run build -w stocks`, and its start command is `npm run start -w stocks`.
- Link previews and the email GIF have been checked as image files, not yet inside Telegram, X or a real email client.
- Tokenized stocks may be restricted in some countries. This is analytics, not financial advice.
