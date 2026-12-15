# Setting up and testing Ebun

Ebun is a Telegram bot plus a Mini App. A person owes a bill in a local currency, pays with any Solana token they hold, and the merchant receives USDC straight in their wallet. Nothing is held by Ebun.

## 0. What you need

- Telegram on your phone (the Mini App only opens inside Telegram).
- A Solana wallet app that can open from inside Telegram: Trust Wallet, Backpack, OKX, Bitget, Exodus or Jupiter. Phantom and Solflare can't connect from inside Telegram yet (Reown has no phone link for them), so the app hides them.
- A small amount of real money on Solana mainnet: about 0.02 SOL for fees, plus any token to pay with (USDC is simplest).
- Ideally two Telegram accounts (or a friend), one to bill and one to pay.

## 1. One-time setup (BotFather)

Message @BotFather and, for your bot:

1. `/setinline` → pick the bot → placeholder `15000 NGN lunch`. Turns on inline mode.
2. `/setinlinefeedback` → pick the bot → **Enabled** (100%). Required: without it inline bills stay stuck on "Creating link…".
3. Bot Settings → **Allow Groups?** → on.
4. Leave Group Privacy on. `/bill` commands and @mentions still work.

Also add the Mini App's domain (`ebun-miniapp.vercel.app`) to your project's allowed domains at dashboard.reown.com, or wallet connect is rejected.

## 2. Become a merchant (the person getting paid)

In a private chat with the bot:

```
/wallet <your Solana address>
```

This is where USDC arrives. Use a wallet you control; payments cannot be reversed.

## 3. Tests, in order

Use small amounts. 500 NGN is about $0.35.

### A. Single bill
1. Send the bot: `bill 500 NGN for lunch`
2. It replies with a card and a link. Open the link as the **payer** (a second account is best).
3. Tap **Pay** → connect your wallet → the app lists your tokens, cheapest and safest first, and quotes the best one.
4. Check: the quote has a countdown (60 seconds) and a "Prices and pool data provided by CoinGecko" line.
5. Tap pay, approve in your wallet.
6. Expect: the Mini App shows paid, the merchant gets a "Paid" message from the bot, and USDC lands in the payout wallet.

### B. Token picker and risk flags
In step A3, look for tokens marked blocked with a plain reason (thin liquidity, failed safety check). Blocked tokens cannot be quoted, even if you try to call the API directly.

### C. Quote expiry
Get a quote, wait past the countdown, then try to pay. Expect "quote expired", and you can request a fresh one.

### D. Equal split in a group
1. Add the bot to a group with a friend.
2. Send `/bill 60000 NGN dinner split 4`.
3. The card shows `⬜⬜⬜⬜ 0 of 4 paid` and a **Pay my share** button.
4. Each person taps it (it opens the bot privately), then pays their share.
5. Expect the group card to update itself to `✅⬜⬜⬜ 1 of 4 paid`, with names, as each payment confirms.

### E. Custom amounts
In the group: `/bill dinner 60k NGN: Ada 25k, Tunde 15k, Bola 20k`
Each person is shown a "Which share is yours?" choice and pays their own amount.

### F. Join first
In the group: `/bill 90 CAD cabin, whoever's in`
1. People tap **Join**; the card shows who's in.
2. The host taps **Lock & split**. The total is divided by the number who joined.
3. Only people who joined can pay.

### G. Host covers their own share
Add "I'm in too" to a split: `/bill 60k NGN dinner split 4, I'm in too`. The host's share shows as already paid.

### H. Inline invoice (needs step 1 done)
In **any** chat, even one without the bot, type:
```
@with_ebun_bot 15000 NGN lunch
```
Pick the suggestion. The message briefly says "Creating the payment link…", then becomes the real card. Also try `@with_ebun_bot 60k NGN dinner split 4` and `@with_ebun_bot 60k NGN dinner whoever's in`.

### H2. Paying someone else's wallet
Send `/bill 90000 NGN restaurant split 3 to <any Solana address>`. You don't need your own `/wallet` set. The card says "Paid out to wallet 9WzD…AWWM", and the checkout says "Requested by <you>" and warns that the payment goes to that wallet, not to you.

### I. Things that should be refused
- Paying the same bill twice with the same account: "already paid your share".
- Two people racing for the same share: the second is told the share was taken, before any money moves.
- Opening the Mini App link in a normal browser: "Open this in Telegram".
- Locking a join-first split with nobody joined: "Nobody has joined yet".

## 4. If something fails

- Bot silent: check the `ebun-bot` worker logs on Render.
- Mini App says it can't open the bill: check `https://ebun-api-6rd0.onrender.com/health` returns `{"ok":true}`.
- Wallet connect closes without returning to Telegram: note your phone, wallet app and what you saw. This is the main unverified risk.
- Payment sent but bill not marked paid: the Mini App polls for about 25 seconds; reopen the bill link and it re-checks.

## 5. Running the automated tests

```
npm test                                   # 34 tests, no database needed
TEST_DATABASE_URL=postgresql://... npm test   # also runs the database tests (use a throwaway database)
npm run check -w api                        # checks CoinGecko, Jupiter and RPC with your real keys
```
