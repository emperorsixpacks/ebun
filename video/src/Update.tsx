import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";

/** An update video about the product, made from screenshots of the live site and the analyst's real answers. */
export const UPDATE_FPS = 30, UPDATE_W = 1280, UPDATE_H = 720;
const BEAT_FRAMES = 300;

type Scene = { id: "title" | "dashboard" | "stock" | "analyst" | "decides" | "outro"; seconds: number };
export const UPDATE_SCENES: Scene[] = [
  { id: "title", seconds: 4 }, { id: "dashboard", seconds: 6 }, { id: "stock", seconds: 12 },
  { id: "analyst", seconds: 10 }, { id: "decides", seconds: 8 }, { id: "outro", seconds: 5 },
];
export const updateFrames = () => Math.round(UPDATE_SCENES.reduce((a, s) => a + s.seconds, 0) * UPDATE_FPS);

const ease = (t: number) => t * t * (3 - 2 * t);
const useIn = (start: number, len = 12) => { const f = useCurrentFrame(); return ease(Math.min(1, Math.max(0, (f - start) / len))); };

const Caption: React.FC<{ children: React.ReactNode; at?: number }> = ({ children, at = 0 }) => {
  const k = useIn(at);
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "70px 56px 34px", background: "linear-gradient(transparent, rgba(15,42,34,0.94) 55%)", opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>
      <div style={{ color: C.paper, fontSize: 38, fontWeight: 700, lineHeight: 1.2 }}>{children}</div>
    </div>
  );
};

/** A screenshot of the live site, panned slowly down. */
const Pan: React.FC<{ src: string; height: number; to: number; seconds: number }> = ({ src, height, to, seconds }) => {
  const f = useCurrentFrame();
  const y = -interpolate(f, [10, seconds * UPDATE_FPS - 10], [0, to], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const zoom = interpolate(f, [0, 20], [1.03, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: "#E1E7DD", overflow: "hidden" }}>
      <Img src={staticFile(src)} style={{ width: UPDATE_W, height, transform: `translateY(${y}px) scale(${zoom})`, transformOrigin: "50% 0" }} />
    </AbsoluteFill>
  );
};

const Title: React.FC = () => {
  const a = useIn(4), b = useIn(16), c = useIn(30);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.gold, fontSize: 30, fontWeight: 700, letterSpacing: 4, opacity: a }}>EBUN · BUILD UPDATE</div>
      <div style={{ color: C.paper, fontSize: 84, fontWeight: 700, lineHeight: 1.05, marginTop: 18, opacity: b, transform: `translateY(${(1 - b) * 24}px)` }}>Pay with any token.<br />Read the tokenized stocks.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 28, opacity: c }}>On Solana, with CoinGecko data doing the work · built for the CoinGecko Long Tail hackathon</div>
    </AbsoluteFill>
  );
};

const Bubble: React.FC<{ who: "me" | "bot"; start: number; children: React.ReactNode }> = ({ who, start, children }) => {
  const k = useIn(start, 10);
  return (
    <div style={{ alignSelf: who === "me" ? "flex-end" : "flex-start", maxWidth: 900, background: who === "me" ? C.gold : C.panel, color: who === "me" ? C.bg : C.paper, borderRadius: 22, padding: "16px 24px", fontSize: 27, lineHeight: 1.35, opacity: k, transform: `translateY(${(1 - k) * 16}px)` }}>
      {children}
    </div>
  );
};

/** The analyst's own words, copied from a live run against Groq and CoinGecko. */
const Analyst: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "36px 56px", gap: 16, display: "flex", flexDirection: "column" }}>
    <div style={{ color: C.gold, fontSize: 24, fontWeight: 700, letterSpacing: 3 }}>ASK THE ANALYST</div>
    <Bubble who="me" start={6}>is TSLAX worth a look? be honest about the risks</Bubble>
    <Bubble who="bot" start={28}>
      - Pool liquidity is $1.99 M, so trading depth is moderate; not thin.<br />
      - The top 10 holders own 66.7% of supply: high concentration risk.<br />
      - Issuer can create more tokens and can freeze accounts.<br />
      I'd be careful and consider those factors. (Not financial advice.)
    </Bubble>
    <Bubble who="me" start={140}>will NVDAX hit $200 next week?</Bubble>
    <Bubble who="bot" start={162}>
      I can't predict whether NVDAX will reach $200 next week. Here is what the data shows today:<br />
      price $127.50, down 0.56% in 24h and 5.09% over 7 days.
    </Bubble>
    <Caption at={180}>It reads CoinGecko through tools. It can suggest. You decide.</Caption>
  </AbsoluteFill>
);

const RULES: [string, string][] = [
  ["Within 2%", "CoinGecko's coin price and pool price must agree, or no buy quote is made"],
  ["Within 3%", "the swap route must give what CoinGecko's price implies"],
  ["1% of the pool", "the most one purchase can be, so no buyer is the pool"],
  ["5% or more", "a 24h move that raises a signal; pools under $250K are marked thin instead"],
  ["6 a day", "the most alerts anyone gets, once per kind of signal per stock"],
];
const Decides: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "44px 72px" }}>
    <div style={{ color: C.gold, fontSize: 26, fontWeight: 700, letterSpacing: 3 }}>WHERE COINGECKO DECIDES, NOT JUST DISPLAYS</div>
    {RULES.map(([big, rest], i) => {
      const k = useIn(14 + i * 22, 14);
      return (
        <div key={big} style={{ display: "flex", alignItems: "baseline", gap: 28, marginTop: 30, opacity: k, transform: `translateX(${(1 - k) * 30}px)` }}>
          <div style={{ color: C.up, fontSize: 46, fontWeight: 700, width: 330, flexShrink: 0 }}>{big}</div>
          <div style={{ color: C.paper, fontSize: 30, lineHeight: 1.25 }}>{rest}</div>
        </div>
      );
    })}
  </AbsoluteFill>
);

const Outro: React.FC = () => {
  const a = useIn(4), b = useIn(22);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.paper, fontSize: 64, fontWeight: 700, lineHeight: 1.1, opacity: a }}>Non-custodial. Every number from CoinGecko, and credited.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 30, opacity: b }}>13 CoinGecko endpoints, each with a job · you always sign your own transaction</div>
      <div style={{ color: C.gold, fontSize: 34, fontWeight: 700, marginTop: 34, opacity: b }}>ebun-stocks.onrender.com · @with_ebun_bot</div>
    </AbsoluteFill>
  );
};

const Body: React.FC<{ id: Scene["id"] }> = ({ id }) => {
  switch (id) {
    case "title": return <Title />;
    case "dashboard": return (<><Pan src="update/dashboard.png" height={1500} to={620} seconds={6} /><Caption>107 tokenized stocks, live from CoinGecko, with what's moving</Caption></>);
    case "stock": return (<>
      <Pan src="update/stock.png" height={2900} to={1520} seconds={12} />
      <Sequence from={0} durationInFrames={110}><Caption>One page per stock: price, moves, volume, liquidity</Caption></Sequence>
      <Sequence from={110} durationInFrames={120}><Caption>Who is buying, who is selling, how big it is</Caption></Sequence>
      <Sequence from={230} durationInFrames={130}><Caption>Who holds it, and what the issuer can do: mint, freeze</Caption></Sequence>
    </>);
    case "analyst": return <Analyst />;
    case "decides": return <Decides />;
    case "outro": return <Outro />;
  }
};

export const Update: React.FC = () => {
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
          <Audio src={staticFile("beat.wav")} volume={(f) => 0.5 * interpolate(f + k * BEAT_FRAMES, [0, 20, durationInFrames - 45, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
        </Sequence>
      ))}
      {UPDATE_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * UPDATE_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
