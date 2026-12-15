import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, staticFile, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";
import { DemoTag, useIn } from "./chat";
import { AlertScene, AnalystScene, HistoryScene, MovingScene, RefuseScene, RulesScene, Window } from "./Stocks";

/**
 * The submission video for the Analytics, Data & Media track: under three minutes, no voice, captions and live screens.
 * Everything on screen is the real product on live CoinGecko data. Assets: public/submission (screenshots and cards),
 * public/stocks, public/update, and out/recap-sample.mp4 copied to public/submission/recap.mp4.
 */
export const SUB_FPS = 30, SUB_W = 1280, SUB_H = 720;
const BEAT_FRAMES = 300;

type Id = "hook" | "intro" | "dash" | "stock" | "share" | "moving" | "analyst" | "refuse" | "alert" | "recap" | "endpoints" | "rules" | "solana" | "run";
export const SUB_SCENES: { id: Id; seconds: number }[] = [
  { id: "hook", seconds: 9 }, { id: "intro", seconds: 7 }, { id: "dash", seconds: 18 }, { id: "stock", seconds: 14 }, { id: "share", seconds: 16 },
  { id: "moving", seconds: 14 }, { id: "analyst", seconds: 11 }, { id: "refuse", seconds: 8 }, { id: "alert", seconds: 6 }, { id: "recap", seconds: 20 },
  { id: "endpoints", seconds: 14 }, { id: "rules", seconds: 9 }, { id: "solana", seconds: 13 }, { id: "run", seconds: 11 },
];
export const subFrames = () => Math.round(SUB_SCENES.reduce((a, s) => a + s.seconds, 0) * SUB_FPS);

/** A heading and staggered points on the left of the screen. */
const Side: React.FC<{ title: string; points: [string, string][]; width?: number }> = ({ title, points, width = 500 }) => {
  const head = useIn(4, 14);
  return (
    <div style={{ position: "absolute", left: 72, top: 0, bottom: 0, width, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ color: C.paper, fontSize: 48, fontWeight: 700, lineHeight: 1.08, opacity: head, transform: `translateY(${(1 - head) * 22}px)` }}>{title}</div>
      {points.map(([big, rest], i) => {
        const k = useIn(30 + i * 40, 14);
        return (
          <div key={big} style={{ marginTop: 24, opacity: k, transform: `translateX(${(1 - k) * 26}px)` }}>
            <div style={{ color: C.gold, fontSize: 30, fontWeight: 700 }}>{big}</div>
            <div style={{ color: C.soft, fontSize: 24, lineHeight: 1.3, marginTop: 3 }}>{rest}</div>
          </div>
        );
      })}
    </div>
  );
};

const Hook: React.FC = () => {
  const a = useIn(4), b = useIn(36), c = useIn(62);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.paper, fontSize: 66, fontWeight: 700, lineHeight: 1.1, opacity: a, transform: `translateY(${(1 - a) * 24}px)` }}>Stocks now trade on Solana, all day and night.</div>
      <div style={{ color: C.gold, fontSize: 44, fontWeight: 700, marginTop: 34, opacity: b }}>Which ones are worth a look right now?</div>
      <div style={{ color: C.soft, fontSize: 30, marginTop: 22, opacity: c }}>A price alone doesn't say. A thin pool or a lopsided day changes what it means.</div>
    </AbsoluteFill>
  );
};

const Intro: React.FC = () => {
  const a = useIn(4), b = useIn(22), c = useIn(44);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.gold, fontSize: 28, fontWeight: 700, letterSpacing: 4, opacity: a }}>EBUN STOCKS</div>
      <div style={{ color: C.paper, fontSize: 70, fontWeight: 700, lineHeight: 1.08, marginTop: 16, opacity: b, transform: `translateY(${(1 - b) * 24}px)` }}>Market data that says what it means.</div>
      <div style={{ color: C.soft, fontSize: 30, lineHeight: 1.35, marginTop: 26, opacity: c }}>A dashboard, shareable charts, a Telegram analyst, alerts and a weekly video. Every number comes from CoinGecko.</div>
    </AbsoluteFill>
  );
};

const Dash: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Side title="107 tokenized stocks on one page" points={[["Price, 24h, 7d, volume, liquidity", "and the share of buys, for every stock"], ["What's moving", "picked by fixed rules, written from the numbers shown"], ["“not available”", "when CoinGecko has no value, never a guess"]]} />
    <Window src="submission/dash.png" width={1280} height={1400} to={780} seconds={18} />
    <DemoTag>The live dashboard, from CoinGecko's category, market and onchain data.</DemoTag>
  </AbsoluteFill>
);

const Share: React.FC = () => {
  const a = useIn(40, 14), b = useIn(120, 14), c = useIn(210, 14);
  const card = (src: string, k: number, label: string, x: number, y: number, w: number) => (
    <div style={{ position: "absolute", left: x, top: y, width: w, opacity: k, transform: `translateY(${(1 - k) * 22}px)` }}>
      <Img src={staticFile(src)} style={{ width: w, display: "block", borderRadius: 14, boxShadow: "0 24px 60px rgba(0,0,0,0.5)" }} />
      <div style={{ color: C.soft, fontSize: 21, marginTop: 10 }}>{label}</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Side title="Charts that travel" width={440} points={[["Paste the link anywhere", "and it unfolds into the picture"], ["Pictures and a live embed", "for emails, posts and web pages"]]} />
      {card("submission/share-tslax.png", a, "A picture card for a stock, made on the server", 560, 60, 640)}
      {card("submission/embed.png", b, "The live embed for a web page", 560, 438, 280)}
      {card("stocks/moving.png", c, "The what's-moving card", 870, 438, 330)}
    </AbsoluteFill>
  );
};

const Recap: React.FC = () => {
  const k = useIn(10, 14);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Side title="A weekly video, made for you" points={[["Written from the week's data", "biggest moves, volume and holders"], ["One for each watchlist", "sent in Telegram every Monday by a scheduled job"]]} width={560} />
      <div style={{ position: "absolute", right: 150, top: 40, width: 338, height: 600, borderRadius: 18, overflow: "hidden", opacity: k, boxShadow: "0 30px 80px rgba(0,0,0,0.5)", background: "#000" }}>
        <OffthreadVideo src={staticFile("submission/recap.mp4")} playbackRate={1.6} style={{ width: 338, height: 600 }} muted />
      </div>
      <div style={{ position: "absolute", right: 520, top: 560, width: 300, color: C.soft, fontSize: 21, lineHeight: 1.35, opacity: k, textAlign: "right" }}>A sample from live data. People get one built from the stocks they watch.</div>
      <DemoTag>Made by the same code that runs every Monday.</DemoTag>
    </AbsoluteFill>
  );
};

const ENDPOINTS: [string, string][] = [
  ["/coins/markets", "price, 24h and 7d moves, volume"], ["/coins/categories", "market cap of the tokenized-stock category"],
  ["/coins/{id}", "the stock's profile"], ["/coins/{id}/market_chart", "price history when candles are missing"],
  ["/coins/list", "matches a stock to its CoinGecko id"], ["/onchain …/tokens/multi", "pool price, liquidity, top pool"],
  ["/onchain …/ohlcv", "daily candles for charts and volume trend"], ["/onchain …/holders_chart", "holder count over time"],
  ["/onchain …/pools", "which pools hold the stock"], ["/onchain …/trades", "recent buys and sells"],
  ["/onchain …/tokens/{addr}/info", "safety score, mint and freeze rights"],
];
export const Endpoints: React.FC = () => {
  const head = useIn(4, 14);
  return (
    <AbsoluteFill style={{ background: C.bg, padding: "40px 72px" }}>
      <div style={{ color: C.paper, fontSize: 46, fontWeight: 700, opacity: head }}>CoinGecko is the data, not a decoration</div>
      <div style={{ color: C.soft, fontSize: 25, marginTop: 8, opacity: head }}>11 endpoints drive the stocks side (2 more run the payments app). Every screen credits CoinGecko.</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 40, rowGap: 14, marginTop: 28 }}>
        {ENDPOINTS.map(([ep, what], i) => {
          const k = useIn(16 + i * 9, 10);
          return (
            <div key={ep} style={{ opacity: k, transform: `translateY(${(1 - k) * 12}px)`, background: C.panel, borderRadius: 12, padding: "11px 16px" }}>
              <div style={{ color: C.gold, fontSize: 22, fontWeight: 700 }}>{ep}</div>
              <div style={{ color: C.paper, fontSize: 21, marginTop: 2 }}>{what}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Solana: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "0 96px", justifyContent: "center" }}>
    <div style={{ color: C.paper, fontSize: 54, fontWeight: 700, lineHeight: 1.1, opacity: useIn(4, 14) }}>Built on Solana, not only about it</div>
    {([["Every stock is a Solana token", "prices, pools, buys, sells and holders come from CoinGecko's onchain data for the solana network"], ["Buying stays in your hands", "a Jupiter swap that you sign in your own wallet through WalletConnect. We never hold tokens or keys"], ["A purchase can't be the pool", "capped at 1% of the pool's liquidity, and refused when CoinGecko's two prices disagree"]] as [string, string][]).map(([big, rest], i) => {
      const k = useIn(34 + i * 60, 14);
      return (
        <div key={big} style={{ marginTop: 28, opacity: k, transform: `translateX(${(1 - k) * 30}px)` }}>
          <div style={{ color: C.gold, fontSize: 34, fontWeight: 700 }}>{big}</div>
          <div style={{ color: C.soft, fontSize: 26, lineHeight: 1.3, marginTop: 4 }}>{rest}</div>
        </div>
      );
    })}
  </AbsoluteFill>
);

const Run: React.FC = () => {
  const a = useIn(4), b = useIn(26), c = useIn(50);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.paper, fontSize: 62, fontWeight: 700, lineHeight: 1.1, opacity: a }}>Open it and look.</div>
      <div style={{ color: C.gold, fontSize: 38, fontWeight: 700, marginTop: 30, opacity: b }}>ebun-stocks.onrender.com · @with_ebun_bot</div>
      <div style={{ color: C.soft, fontSize: 28, lineHeight: 1.4, marginTop: 24, opacity: c }}>The repo's README has the setup, the .env.example and how CoinGecko and Solana are used. Built from 1 December.</div>
    </AbsoluteFill>
  );
};

const Body: React.FC<{ id: Id }> = ({ id }) => {
  switch (id) {
    case "hook": return <Hook />;
    case "intro": return <Intro />;
    case "dash": return <Dash />;
    case "stock": return <HistoryScene />;
    case "share": return <Share />;
    case "moving": return <MovingScene />;
    case "analyst": return <AnalystScene />;
    case "refuse": return <RefuseScene />;
    case "alert": return <AlertScene />;
    case "recap": return <Recap />;
    case "endpoints": return <Endpoints />;
    case "rules": return <RulesScene />;
    case "solana": return <Solana />;
    case "run": return <Run />;
  }
};

export const Submission: React.FC = () => {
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
      {SUB_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * SUB_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
