import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";
import { Bubble, DemoTag, Heading, Phone, Rich, Typed, useIn } from "./chat";
import { GroupScene } from "./Groups";
import { AlertScene, MovingScene, RefuseScene } from "./Stocks";
import { Endpoints } from "./Submission";
import { Big, Points } from "./PaySubmission";

/**
 * Submission 3, the AI Agents track: the Ebun agent, under three minutes, no voice. The chat copy is a live run of the agent
 * (Groq + CoinGecko) in the bot's own formatting; the tool names are the ones it really has. Nothing claims a real purchase happened.
 */
export const AGENT_FPS = 30, AGENT_W = 1280, AGENT_H = 720;
const BEAT_FRAMES = 300;

type Id = "hook" | "intro" | "loop" | "tools" | "moving" | "risks" | "refuse" | "act" | "bills" | "auto" | "alert" | "guards" | "endpoints" | "solana" | "run";
export const AGENT_SCENES: { id: Id; seconds: number }[] = [
  { id: "hook", seconds: 9 }, { id: "intro", seconds: 8 }, { id: "loop", seconds: 14 }, { id: "tools", seconds: 12 }, { id: "moving", seconds: 14 },
  { id: "risks", seconds: 13 }, { id: "refuse", seconds: 8 }, { id: "act", seconds: 12 }, { id: "bills", seconds: 12 }, { id: "auto", seconds: 14 },
  { id: "alert", seconds: 6 }, { id: "guards", seconds: 12 }, { id: "endpoints", seconds: 12 }, { id: "solana", seconds: 12 }, { id: "run", seconds: 10 },
];
export const agentFrames = () => Math.round(AGENT_SCENES.reduce((a, s) => a + s.seconds, 0) * AGENT_FPS);

const LIVE = "A live run on CoinGecko data. Real bot messages.";
const RISKS = "\u2022 The tokenized stock with the deepest pool is <b>NVDAX</b> (NVIDIA xStock) \u2013 about\u202f$3.35\u202fmillion in pool liquidity.\n\n\u2022 Top\u202f10 holders own roughly\u202f<b>66\u202f%</b> of the supply, so price can swing sharply if any large holder trades.\n\u2022 Recent activity shows more sells than buys (7\u202fsell trades vs\u202f1\u202fbuy) and a drop of\u202f<b>48\u202f%</b> from its all\u2011time high, indicating bearish pressure.\n\u2022 The issuer can create more tokens and freeze accounts, which could dilute value or restrict trading.\n\u2022 The stock traded about\u202f1.9\u202f\u00d7 its pool size today, so price moves can be abrupt despite the relatively large pool.\n\n<i>These factors suggest the token is liquid enough but still vulnerable to concentration, issuer control, and strong sell pressure. I\u2019m not giving investment advice.</i>" + "\n\n<i>Data provided by CoinGecko. Not financial advice.</i>";

const STEPS: [string, string][] = [
  ["You ask", "in plain words, in Telegram"], ["It picks tools", "market, one stock, your payments, your watchlist"],
  ["CoinGecko answers", "live prices, pools, holders, safety flags"], ["It writes from those numbers", "and says \u201cnot available\u201d when there are none"],
  ["Actions are buttons", "nothing happens until you tap"],
];
const Loop: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "44px 56px" }}>
    <div style={{ color: C.paper, fontSize: 48, fontWeight: 700, opacity: useIn(4, 14) }}>Every answer follows the same loop</div>
    <div style={{ display: "flex", gap: 14, marginTop: 60 }}>
      {STEPS.map(([big, rest], i) => {
        const k = useIn(24 + i * 36, 14);
        return (
          <div key={big} style={{ flex: 1, background: i === 4 ? "#3a3114" : C.panel, borderRadius: 16, padding: "22px 18px", minHeight: 250, opacity: k, transform: `translateY(${(1 - k) * 24}px)`, border: i === 4 ? `2px solid ${C.gold}` : "none" }}>
            <div style={{ color: C.gold, fontSize: 20, fontWeight: 700 }}>{i + 1}</div>
            <div style={{ color: C.paper, fontSize: 28, fontWeight: 700, lineHeight: 1.15, marginTop: 10 }}>{big}</div>
            <div style={{ color: C.soft, fontSize: 21, lineHeight: 1.3, marginTop: 12 }}>{rest}</div>
          </div>
        );
      })}
    </div>
    <div style={{ color: C.soft, fontSize: 26, marginTop: 44, opacity: useIn(230, 14) }}>It can look things up as often as it needs. It can't act on its own.</div>
  </AbsoluteFill>
);

const READS = ["market_overview", "list_stocks", "stock_detail", "my_payments", "my_watchlist"];
const PROPOSES = ["propose_watch", "propose_unwatch", "propose_setting", "propose_buy"];
const Tools: React.FC = () => {
  const col = (title: string, note: string, names: string[], start: number, accent: string) => (
    <div style={{ flex: 1 }}>
      <div style={{ color: accent, fontSize: 34, fontWeight: 700, opacity: useIn(start, 14) }}>{title}</div>
      <div style={{ color: C.soft, fontSize: 23, marginTop: 4, lineHeight: 1.3, opacity: useIn(start + 6, 14) }}>{note}</div>
      {names.map((n, i) => {
        const k = useIn(start + 20 + i * 12, 10);
        return <div key={n} style={{ marginTop: 14, background: C.panel, borderRadius: 12, padding: "12px 18px", color: C.paper, fontSize: 25, fontFamily: "monospace", opacity: k, transform: `translateX(${(1 - k) * 20}px)` }}>{n}</div>;
      })}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: C.bg, padding: "50px 80px" }}>
      <div style={{ display: "flex", gap: 60 }}>
        {col("Looks things up", "Read-only. Each one calls CoinGecko or reads your own records.", READS, 8, C.up)}
        {col("Suggests a next step", "Each shows a button. Nothing happens until you tap it.", PROPOSES, 60, C.gold)}
      </div>
    </AbsoluteFill>
  );
};

const Risks: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Grounded, and honest about risk" small="Ask for the deepest pool and it finds it, then lays out what could go wrong." at={24} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="which stock has the deepest pool and what are its risks?" start={10} /></Bubble>
      <Bubble who="bot" start={80} size={13}><Rich html={RISKS} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

const Act: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="It acts when you tap" small="Ask it to follow a stock and you get a button. It never changes anything by itself." at={24} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="follow NVDAX for me" start={10} /></Bubble>
      <Bubble who="bot" start={60} buttons={["Watch NVDAX"]} flash={150}><Rich html={"<i>Tap the button to confirm.</i>\n\n<i>Data provided by CoinGecko. Not financial advice.</i>"} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

const AUTO: [string, string][] = [
  ["Every minute", "bills that run out of time update their card in place"],
  ["Every 15 minutes", "checks each stock you watch against fixed rules, and messages you only when one trips, six a day at most"],
  ["Every Monday", "makes your week's video from your own watchlist and sends it"],
];
const Auto: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg, padding: "0 96px", justifyContent: "center" }}>
    <div style={{ color: C.paper, fontSize: 54, fontWeight: 700, lineHeight: 1.1, opacity: useIn(4, 14) }}>It keeps watching when you're away</div>
    {AUTO.map(([big, rest], i) => {
      const k = useIn(34 + i * 60, 14);
      return (
        <div key={big} style={{ display: "flex", gap: 30, alignItems: "baseline", marginTop: 30, opacity: k, transform: `translateX(${(1 - k) * 30}px)` }}>
          <div style={{ color: C.gold, fontSize: 36, fontWeight: 700, width: 330, flexShrink: 0 }}>{big}</div>
          <div style={{ color: C.paper, fontSize: 27, lineHeight: 1.3 }}>{rest}</div>
        </div>
      );
    })}
  </AbsoluteFill>
);

const Body: React.FC<{ id: Id }> = ({ id }) => {
  switch (id) {
    case "hook": return <Big lines={[["Most market bots answer from memory.", 62, C.paper], ["A confident number that isn't real is worse than no answer.", 42, C.gold, 40], ["So this one is built to show where every number came from.", 30, C.soft, 72]]} />;
    case "intro": return <Big lines={[["THE EBUN AGENT", 28, C.gold], ["Reads live CoinGecko data. Suggests. You decide.", 62, C.paper], ["For tokenized stocks on Solana, and for the bills you split, inside Telegram.", 30, C.soft]]} />;
    case "loop": return <Loop />;
    case "tools": return <Tools />;
    case "moving": return <MovingScene />;
    case "risks": return <Risks />;
    case "refuse": return <RefuseScene />;
    case "act": return <Act />;
    case "bills": return <GroupScene />;
    case "auto": return <Auto />;
    case "alert": return <AlertScene />;
    case "guards": return <Points title="Built to be reliable" items={[["Numbers only from tools", "no value from CoinGecko means \u201cnot available\u201d, never a guess"], ["No predictions, no made-up buttons", "forecasts are declined, and fake tool calls or buttons are stripped before you see them"], ["Thin pools stay out", "what's moving ignores pools under $250K unless you ask"], ["Money maths is plain code", "the bill split is checked by code, not trusted from the model"]]} start={30} gap={50} />;
    case "endpoints": return <Endpoints />;
    case "solana": return <Points title="Built on Solana, and the agent never signs" items={[["Solana data in", "prices, pools, buys, sells and holders from CoinGecko's onchain data for the solana network"], ["You sign, not the agent", "a Buy button opens a screen where you connect with WalletConnect and sign a Jupiter swap yourself"], ["Non-custodial and capped", "we never hold tokens or keys, and a purchase can't exceed 1% of the pool"]]} />;
    case "run": return <Big lines={[["Ask it something.", 62, C.paper], ["@with_ebun_bot on Telegram · ebun-stocks.onrender.com", 36, C.gold], ["The README has the setup, the .env.example and how CoinGecko and Solana are used. Built from 1 December.", 27, C.soft]]} />;
  }
};

export const AgentSubmission: React.FC = () => {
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
      {AGENT_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * AGENT_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
