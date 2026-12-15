import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";
import { Bubble, DemoTag, Heading, Phone, Rich, Typed, ease, useIn } from "./chat";

/**
 * An update video for the tokenized-stocks side: what's moving (a picture with the answer), the history behind the charts,
 * the analyst, an alert, and the rules where CoinGecko's data decides. The chat copy is real output from a live run against
 * Groq and CoinGecko (formatted the way the bot sends it); the picture and the site screenshots are made from live data too.
 * Assets live in public/stocks (moving.png) and public/update (site screenshots from shots.sh).
 */
export const STOCKS_FPS = 30, STOCKS_W = 1280, STOCKS_H = 720;
const BEAT_FRAMES = 300;

type Scene = { id: "title" | "moving" | "history" | "analyst" | "refuse" | "alert" | "rules" | "outro"; seconds: number };
export const STOCKS_SCENES: Scene[] = [
  { id: "title", seconds: 4 }, { id: "moving", seconds: 11 }, { id: "history", seconds: 10 }, { id: "analyst", seconds: 9 },
  { id: "refuse", seconds: 7 }, { id: "alert", seconds: 6 }, { id: "rules", seconds: 8 }, { id: "outro", seconds: 5 },
];
export const stocksFrames = () => Math.round(STOCKS_SCENES.reduce((a, s) => a + s.seconds, 0) * STOCKS_FPS);

const DISCLAIMER = "\n\n<i>Data provided by CoinGecko. Not financial advice.</i>";
const LIVE = "Live data from CoinGecko. The messages are what the bot really sends.";

// Copied from a live run of the analyst (Groq + CoinGecko), in the bot's own formatting.
const MOVING = "• <b>COINX</b> fell <b>6.26%</b> in the last 24 h and was down <b>2.06%</b> in the past hour.\n• <b>MSTRX</b> dropped <b>5.90%</b> in 24 h, with 80 buyers versus 44 sellers.\n• <b>CRCLX</b> slipped <b>5.32%</b> in 24 h, buyers 128 against 104 sellers.\n• <b>TSLAX</b> rose <b>3.29%</b> in 24 h, but sellers (439) outnumbered buyers (380).\n• <b>NVDAX</b> traded 1.7 × its pool liquidity today, so its price could swing sharply.\n\n<i><b>GLDX</b> also saw 1.8 × pool‑liquidity trading, worth a closer look.</i>" + DISCLAIMER;
const RISKS = "• Price $362.66, up <b>3.29%</b> in the last 24 h while sellers (439) outnumber buyers (380).\n• Pool liquidity ≈ $2.0 M and 24 h volume ≈ $2.2 M, so trading is active but not huge.\n• 71 k holders, but the top 10 holders own <b>66.7%</b> of the supply – ownership is very concentrated.\n• Issuer can mint more tokens and freeze accounts, which adds issuer‑control risk." + DISCLAIMER;
const REFUSE = "I can’t predict where <b>NVDAX</b> will be next week.\n\n• Current price: $124.64, down <b>3.44 %</b> in the last 24 h.\n• Pool liquidity: $3.28 M (well above the thin‑liquidity threshold).\n• 24 h volume: $5.51 M; today it traded 1.7 × its pool size, so price can move sharply." + DISCLAIMER;
const ALERT = "<b>COINX</b>  $92.72  (-6.26% today, -5.78% 7d)\n• COINX is down 6.26% in 24h\n• COINX moved -2.06% in the last hour\n\n<i>Data provided by CoinGecko. This describes what happened; it isn't advice. /alerts off to stop these.</i>";

const Title: React.FC = () => {
  const a = useIn(4), b = useIn(16), c = useIn(30);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.gold, fontSize: 30, fontWeight: 700, letterSpacing: 4, opacity: a }}>EBUN · STOCKS UPDATE</div>
      <div style={{ color: C.paper, fontSize: 80, fontWeight: 700, lineHeight: 1.06, marginTop: 18, opacity: b, transform: `translateY(${(1 - b) * 24}px)` }}>Tokenized stocks,<br />read through CoinGecko.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 28, opacity: c }}>What's moving, the history behind it, and an analyst that shows its sources</div>
    </AbsoluteFill>
  );
};

export const MovingScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Ask what's moving. Get a picture." small="Only pools deep enough to trust, ranked by real price moves." at={24} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="what's moving today?" start={10} /></Bubble>
      <Bubble who="bot" start={50} photo="stocks/moving.png" size={13.5}><Rich html={MOVING} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

/** A real screenshot of the live stock page in a window, panned down to the charts. */
export const Window: React.FC<{ src: string; width: number; height: number; to: number; seconds: number }> = ({ src, width, height, to, seconds }) => {
  const f = useCurrentFrame();
  const k = ease(Math.min(1, Math.max(0, (f - 14) / (seconds * 30 - 28))));
  const scale = 600 / width;
  return (
    <div style={{ position: "absolute", right: 70, top: 50, width: 600, height: 620, borderRadius: 18, overflow: "hidden", background: "#E1E7DD", boxShadow: "0 30px 80px rgba(0,0,0,0.5)" }}>
      <Img src={staticFile(src)} style={{ width: 600, height: height * scale, transform: `translateY(${-to * scale * k}px)` }} />
    </div>
  );
};

const HISTORY: [string, string][] = [
  ["Up to 90 days of daily candles", "draw the chart and show if trading is rising or fading"],
  ["Holder counts over time", "show whether people are joining or leaving"],
  ["The longer market chart", "fills the gaps, so fewer stocks say “not available”"],
];
export const HistoryScene: React.FC = () => {
  const head = useIn(4, 14);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <div style={{ position: "absolute", left: 72, top: 0, bottom: 0, width: 500, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ color: C.paper, fontSize: 50, fontWeight: 700, lineHeight: 1.08, opacity: head, transform: `translateY(${(1 - head) * 22}px)` }}>History, not just today's price</div>
        {HISTORY.map(([big, rest], i) => {
          const k = useIn(34 + i * 50, 14);
          return (
            <div key={big} style={{ marginTop: 28, opacity: k, transform: `translateX(${(1 - k) * 26}px)` }}>
              <div style={{ color: C.gold, fontSize: 32, fontWeight: 700 }}>{big}</div>
              <div style={{ color: C.soft, fontSize: 26, lineHeight: 1.3, marginTop: 4 }}>{rest}</div>
            </div>
          );
        })}
      </div>
      <Window src="stocks/page.png" width={700} height={1500} to={90} seconds={10} />
      <DemoTag>The 90-day view of a live stock page, from CoinGecko's onchain history.</DemoTag>
    </AbsoluteFill>
  );
};

export const AnalystScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="An analyst that shows its sources" small="It reads CoinGecko through tools, says the risks plainly, and never decides for you." at={24} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="is TSLAX worth a look? be honest about the risks" start={10} /></Bubble>
      <Bubble who="bot" start={62} size={14.5}><Rich html={RISKS} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

export const RefuseScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="It won't predict prices" small="Ask for a forecast and it says so, then shows what the data says today." at={24} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="will NVDAX hit $200 next week?" start={10} /></Bubble>
      <Bubble who="bot" start={50} size={15}><Rich html={REFUSE} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

export const AlertScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Alerts when something really moves" small="Only for stocks you watch, at most six a day, and never on a tiny pool." at={30} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="bot" start={12} size={16}><Rich html={ALERT} /></Bubble>
    </Phone>
    <DemoTag>{LIVE}</DemoTag>
  </AbsoluteFill>
);

const RULES: [string, string][] = [
  ["Within 2%", "CoinGecko's coin price and pool price must agree, or no buy quote is made"],
  ["1% of the pool", "the most one purchase can be, so no buyer is the pool"],
  ["$250K", "pools under this are marked thin, not reported as news"],
  ["1.5×", "volume must pass this multiple of the pool before it counts as unusual"],
  ["6 a day", "the most alerts anyone gets, once per kind of signal per stock"],
];
export const RulesScene: React.FC = () => (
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
      <div style={{ color: C.paper, fontSize: 64, fontWeight: 700, lineHeight: 1.1, opacity: a }}>Every number from CoinGecko, and credited.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 30, opacity: b }}>Live prices, pool depth, holders and history · you always sign your own transaction</div>
      <div style={{ color: C.gold, fontSize: 34, fontWeight: 700, marginTop: 34, opacity: b }}>ebun-stocks.onrender.com · @with_ebun_bot</div>
    </AbsoluteFill>
  );
};

const Body: React.FC<{ id: Scene["id"] }> = ({ id }) => {
  switch (id) {
    case "title": return <Title />;
    case "moving": return <MovingScene />;
    case "history": return <HistoryScene />;
    case "analyst": return <AnalystScene />;
    case "refuse": return <RefuseScene />;
    case "alert": return <AlertScene />;
    case "rules": return <RulesScene />;
    case "outro": return <Outro />;
  }
};

export const Stocks: React.FC = () => {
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
          <Audio src={staticFile("beat.wav")} volume={(f) => 0.45 * interpolate(f + k * BEAT_FRAMES, [0, 20, durationInFrames - 45, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />
        </Sequence>
      ))}
      {STOCKS_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * STOCKS_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
