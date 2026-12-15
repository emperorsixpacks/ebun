import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";
import { Bubble, DemoTag, Heading, Phone, Typed, useIn } from "./chat";
import { AppScene, DmScene, GroupScene, SearchScene, UpdateScene } from "./Groups";

/**
 * Submission 1, the Consumer Apps track: Ebun Pay, under three minutes, no voice. The Mini App screens are the real app with
 * demo data (public/groups); the chat copy is what the bot sends. Nothing here claims a real payment happened.
 */
export const PAY_FPS = 30, PAY_W = 1280, PAY_H = 720;
const BEAT_FRAMES = 300;

type Id = "hook" | "intro" | "create" | "dm" | "app" | "coingecko" | "group" | "update" | "search" | "inline" | "endpoints" | "guards" | "solana" | "run";
export const PAY_SCENES: { id: Id; seconds: number }[] = [
  { id: "hook", seconds: 9 }, { id: "intro", seconds: 7 }, { id: "create", seconds: 16 }, { id: "dm", seconds: 8 }, { id: "app", seconds: 16 },
  { id: "coingecko", seconds: 14 }, { id: "group", seconds: 12 }, { id: "update", seconds: 10 }, { id: "search", seconds: 6 }, { id: "inline", seconds: 8 },
  { id: "endpoints", seconds: 12 }, { id: "guards", seconds: 12 }, { id: "solana", seconds: 14 }, { id: "run", seconds: 11 },
];
export const payFrames = () => Math.round(PAY_SCENES.reduce((a, s) => a + s.seconds, 0) * PAY_FPS);

export const Big: React.FC<{ lines: [string, number, string, number?][] }> = ({ lines }) => (
  <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
    {lines.map(([text, size, color, at], i) => {
      const k = useIn(at ?? 4 + i * 26, 14);
      return <div key={i} style={{ color, fontSize: size, fontWeight: i === 0 || color === C.gold ? 700 : 400, lineHeight: 1.15, marginTop: i ? 26 : 0, opacity: k, transform: `translateY(${(1 - k) * 22}px)` }}>{text}</div>;
    })}
  </AbsoluteFill>
);

export const Points: React.FC<{ title: string; items: [string, string][]; start?: number; gap?: number }> = ({ title, items, start = 34, gap = 56 }) => (
  <AbsoluteFill style={{ background: C.bg, padding: "0 96px", justifyContent: "center" }}>
    <div style={{ color: C.paper, fontSize: 52, fontWeight: 700, lineHeight: 1.1, opacity: useIn(4, 14) }}>{title}</div>
    {items.map(([big, rest], i) => {
      const k = useIn(start + i * gap, 14);
      return (
        <div key={big} style={{ marginTop: 26, opacity: k, transform: `translateX(${(1 - k) * 30}px)` }}>
          <div style={{ color: C.gold, fontSize: 33, fontWeight: 700 }}>{big}</div>
          <div style={{ color: C.soft, fontSize: 25, lineHeight: 1.3, marginTop: 4 }}>{rest}</div>
        </div>
      );
    })}
  </AbsoluteFill>
);

const Create: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Bill in your own currency" small="Naira, euro, pound, dollar and more. Say it the way you'd say it to a friend." at={30} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={8}><Typed text="bill Ada 15000 NGN for lunch" start={12} /></Bubble>
      <Bubble who="bot" start={96} buttons={["Pay", "QR code"]}>{"lunch\n15,000 NGN\nWaiting for payment. Good for 30 minutes."}</Bubble>
    </Phone>
    <DemoTag />
  </AbsoluteFill>
);

const Inline: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Or bill from any chat" small="Type the bot's name, an amount and a note. The invoice is sent right there." at={20} />
    <Phone title="Ada" subtitle="online">
      <Bubble who="me" start={8}><Typed text="@with_ebun_bot 15000 NGN lunch" start={12} /></Bubble>
      <Bubble who="me" start={90} buttons={["Pay"]}>{"lunch\n15,000 NGN\nWaiting for payment. Good for 30 minutes."}</Bubble>
    </Phone>
    <DemoTag />
  </AbsoluteFill>
);

const ENDPOINTS: [string, string][] = [
  ["/exchange_rates", "turns naira, euro or pounds into dollars, so the bill is priced live"],
  ["/onchain …/tokens/multi", "names, prices and pool liquidity for every token in your wallet"],
  ["/onchain …/token_price", "the market price the quote is checked against"],
  ["/onchain …/tokens/{addr}/info", "safety score and honeypot flag, to block risky tokens with a reason"],
];
const Endpoints: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "44px 96px" }}>
    <div style={{ color: C.paper, fontSize: 50, fontWeight: 700, opacity: useIn(4, 14) }}>CoinGecko decides what you see</div>
    <div style={{ color: C.soft, fontSize: 26, marginTop: 8, opacity: useIn(8, 14) }}>Four endpoints run the payment screen. The token list, the amounts and the blocks all come from them.</div>
    {ENDPOINTS.map(([ep, what], i) => {
      const k = useIn(26 + i * 30, 12);
      return (
        <div key={ep} style={{ marginTop: 22, background: C.panel, borderRadius: 14, padding: "14px 22px", opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>
          <div style={{ color: C.gold, fontSize: 28, fontWeight: 700 }}>{ep}</div>
          <div style={{ color: C.paper, fontSize: 25, marginTop: 3 }}>{what}</div>
        </div>
      );
    })}
  </AbsoluteFill>
);

const Body: React.FC<{ id: Id }> = ({ id }) => {
  switch (id) {
    case "hook": return <Big lines={[["Your friend bills you 15,000 naira.", 62, C.paper], ["Your wallet holds BONK and SOL.", 44, C.gold, 40], ["Today that means a calculator, a swap and a screenshot.", 30, C.soft, 70]]} />;
    case "intro": return <Big lines={[["EBUN PAY", 28, C.gold], ["Pay any bill with any Solana token.", 66, C.paper], ["Priced in your currency. Settled in USDC, straight to the person owed.", 30, C.soft]]} />;
    case "create": return <Create />;
    case "dm": return <DmScene />;
    case "app": return <AppScene />;
    case "coingecko": return <Points title="Every number on that screen is CoinGecko" items={[["The bill, priced live", "exchange rates turn 15,000 NGN into dollars"], ["Each token, priced and ranked", "with the cheapest marked, from onchain pool data"], ["Risky tokens are blocked", "with a plain reason, from CoinGecko's safety and holder data"]]} />;
    case "group": return <GroupScene />;
    case "update": return <UpdateScene />;
    case "search": return <SearchScene />;
    case "inline": return <Inline />;
    case "endpoints": return <Endpoints />;
    case "guards": return <Points title="Checked on the server, not just on screen" items={[["The quote expires", "about 60 seconds, then you get a fresh one"], ["Slippage has a ceiling", "enforced by the server before anything is signed"], ["Confirmed by reference", "the payment is matched onchain before the receipt is posted"]]} />;
    case "solana": return <Points title="Built on Solana, and non-custodial" items={[["One signature, one transaction", "a Jupiter swap from your token to USDC, signed in your own wallet through WalletConnect"], ["Straight to the recipient", "USDC lands in their wallet, never ours. We never hold tokens or keys"], ["A receipt you can check", "every payment links to Solscan"]]} />;
    case "run": return <Big lines={[["Open it and try it.", 62, C.paper], ["@with_ebun_bot on Telegram · Mini App at ebun-miniapp.vercel.app", 34, C.gold], ["The README has the setup, the .env.example and how CoinGecko and Solana are used. Built from 1 December.", 27, C.soft]]} />;
  }
};

export const PaySubmission: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    Promise.all([
      new FontFace("Lib", `url(${staticFile("fonts/LiberationSans-Regular.ttf")})`, { weight: "400" }).load(),
      new FontFace("Lib", `url(${staticFile("fonts/LiberationSans-Bold.ttf")})`, { weight: "700" }).load(),
    ]).then((fs) => { fs.forEach((f) => document.fonts.add(f)); continueRender(handle); }, () => continueRender(handle));
  }, [handle]);
  let from = 0;
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      {Array.from({ length: Math.ceil(durationInFrames / BEAT_FRAMES) }, (_, k) => (
        <Sequence key={`beat${k}`} from={k * BEAT_FRAMES} durationInFrames={Math.min(BEAT_FRAMES, durationInFrames - k * BEAT_FRAMES)}>
          <Audio src={staticFile("beat.wav")} volume={(f) => 0.4 * interpolate(f + k * BEAT_FRAMES, [0, 20, durationInFrames - 45, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
        </Sequence>
      ))}
      {PAY_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * PAY_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
