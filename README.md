# ebun

Telegram bot: bills priced in local currency, paid with any Solana token, merchant receives USDC.
Built from Dec 1 for the CoinGecko Long Tail hackathon.

## Setup
1. `cp .env.example .env` and fill `BOT_TOKEN` (@BotFather) and `GROQ_API_KEY`.
2. `npm install`
3. `npm run dev`

## Layout
- `bot/` – grammY bot; `agent.ts` is the Groq tool-calling agent, `bills.ts` the (in-memory) bill store
