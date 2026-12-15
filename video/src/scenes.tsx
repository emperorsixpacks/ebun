import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { WeekFacts, WeekStock } from "@ebun/stocks";
import { C, FONT, pct, price, tone, usd } from "./theme";
import type { SceneSpec } from "./types";

const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
const useIn = (delay = 0, len = 18) => interpolate(useCurrentFrame(), [delay, delay + len], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
const find = (f: WeekFacts, symbol?: string) => f.stocks.find((s) => s.symbol === symbol);

const Centre: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: "absolute", left: 48, right: 48, top: 170, bottom: 330, display: "flex", flexDirection: "column", justifyContent: "center", fontFamily: FONT }}>{children}</div>
);
const Name: React.FC<{ s: WeekStock; label: string }> = ({ s, label }) => {
  const t = useIn(0);
  return (
    <div style={{ opacity: t, transform: `translateY(${(1 - t) * 24}px)` }}>
      <div style={{ color: C.gold, fontSize: 30, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>{label}</div>
      <div style={{ color: C.paper, fontSize: 64, fontWeight: 700, lineHeight: 1.05, marginTop: 10 }}>{s.name.replace(/\s*xStock$/i, "")}</div>
      <div style={{ color: C.soft, fontSize: 30, marginTop: 6 }}>{s.symbol.toUpperCase()}</div>
    </div>
  );
};

/** A line that draws itself from left to right. */
const Spark: React.FC<{ closes: number[]; colour: string; w: number; h: number; delay?: number }> = ({ closes, colour, w, h, delay = 10 }) => {
  const frame = useCurrentFrame();
  if (closes.length < 2) return <div style={{ color: C.soft, fontSize: 26, height: h }}>chart not available</div>;
  const lo = Math.min(...closes), hi = Math.max(...closes), span = hi - lo || 1;
  const xy = closes.map((c, i) => [(i / (closes.length - 1)) * w, 8 + (1 - (c - lo) / span) * (h - 16)] as const);
  const d = xy.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const p = interpolate(frame, [delay, delay + 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const end = xy[Math.min(xy.length - 1, Math.round(p * (xy.length - 1)))]!;
  return (
    <svg width={w} height={h}>
      <path d={d} fill="none" stroke={colour} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
      <circle cx={end[0]} cy={end[1]} r={11} fill={colour} opacity={p > 0 ? 1 : 0} />
    </svg>
  );
};

export const Intro: React.FC<{ facts: WeekFacts }> = ({ facts }) => {
  const a = useIn(0), b = useIn(12), c = useIn(26);
  return (
    <Centre>
      <div style={{ color: C.gold, fontSize: 32, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase", opacity: a }}>{facts.label}</div>
      <div style={{ color: C.paper, fontSize: 96, fontWeight: 700, lineHeight: 1, marginTop: 20, opacity: b, transform: `translateY(${(1 - b) * 40}px)` }}>Your week in tokenized stocks</div>
      <div style={{ height: 8, width: `${c * 60}%`, background: C.gold, borderRadius: 4, marginTop: 36 }} />
      <div style={{ color: C.soft, fontSize: 34, marginTop: 28, opacity: c }}>{facts.stocks.length} stock{facts.stocks.length === 1 ? "" : "s"} on Solana</div>
    </Centre>
  );
};

export const Mover: React.FC<{ facts: WeekFacts; scene: SceneSpec }> = ({ facts, scene }) => {
  const s = find(facts, scene.symbol);
  const frame = useCurrentFrame();
  if (!s) return null;
  const v = s.change7d ?? 0;
  const shown = interpolate(frame, [6, 46], [0, v], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  return (
    <Centre>
      <Name s={s} label={scene.kind === "gainer" ? "Biggest gainer" : "Biggest drop"} />
      <div style={{ color: tone(v), fontSize: 150, fontWeight: 700, marginTop: 30, lineHeight: 1 }}>{pct(shown)}</div>
      <div style={{ color: C.paper, fontSize: 44, marginTop: 8 }}>{price(s.price)}</div>
      <div style={{ marginTop: 40 }}><Spark closes={s.closes} colour={tone(v)} w={624} h={260} /></div>
    </Centre>
  );
};

export const Busiest: React.FC<{ facts: WeekFacts; scene: SceneSpec }> = ({ facts, scene }) => {
  const s = find(facts, scene.symbol);
  const frame = useCurrentFrame();
  if (!s || s.volumeNow === null || s.volumePrev === null) return null;
  const max = Math.max(s.volumeNow, s.volumePrev) || 1;
  const grow = (d: number) => interpolate(frame, [d, d + 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const bar = (label: string, value: number, d: number, colour: string) => (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end" }}>
      <div style={{ color: C.paper, fontSize: 34, fontWeight: 700, marginBottom: 10, opacity: grow(d) }}>{usd(value)}</div>
      <div style={{ width: 200, height: 360 * (value / max) * grow(d), background: colour, borderRadius: 10 }} />
      <div style={{ color: C.soft, fontSize: 28, marginTop: 14 }}>{label}</div>
    </div>
  );
  return (
    <Centre>
      <Name s={s} label="Trading picked up" />
      <div style={{ color: C.up, fontSize: 120, fontWeight: 700, marginTop: 24, lineHeight: 1 }}>{pct(s.volumeShift)}</div>
      <div style={{ color: C.soft, fontSize: 30, marginTop: 4 }}>volume against the week before</div>
      <div style={{ display: "flex", gap: 40, marginTop: 40, height: 430, alignItems: "flex-end" }}>{bar("last week", s.volumePrev, 8, C.soft)}{bar("this week", s.volumeNow, 20, C.up)}</div>
    </Centre>
  );
};

export const Holders: React.FC<{ facts: WeekFacts; scene: SceneSpec }> = ({ facts, scene }) => {
  const s = find(facts, scene.symbol);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!s || s.holders === null) return null;
  const n = Math.round(interpolate(frame, [4, 50], [s.holders * 0.9, s.holders], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease }));
  const pop = spring({ frame: frame - 40, fps, config: { damping: 12 } });
  return (
    <Centre>
      <Name s={s} label="More holders" />
      <div style={{ color: C.paper, fontSize: 130, fontWeight: 700, marginTop: 30, lineHeight: 1 }}>{n.toLocaleString("en-US")}</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 6 }}>holders</div>
      <div style={{ color: C.up, fontSize: 70, fontWeight: 700, marginTop: 36, transform: `scale(${0.6 + 0.4 * pop})`, transformOrigin: "left center", opacity: Math.min(1, pop) }}>{pct(s.holdersChange)} this week</div>
    </Centre>
  );
};

export const Roundup: React.FC<{ facts: WeekFacts }> = ({ facts }) => {
  const rows = [...facts.stocks].filter((s) => s.change7d !== null).sort((a, b) => b.change7d! - a.change7d!).slice(0, 6);
  const max = Math.max(1, ...rows.map((s) => Math.abs(s.change7d!)));
  return (
    <Centre>
      <div style={{ color: C.gold, fontSize: 30, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", marginBottom: 24 }}>The whole week</div>
      {rows.map((s, i) => {
        const t = useIn(6 + i * 6, 20);
        return (
          <div key={s.symbol} style={{ display: "flex", alignItems: "center", height: 100, opacity: t, transform: `translateX(${(1 - t) * 60}px)` }}>
            <div style={{ width: 190, color: C.paper, fontSize: 40, fontWeight: 700 }}>{s.symbol.toUpperCase()}</div>
            <div style={{ flex: 1, height: 34, position: "relative" }}>
              <div style={{ position: "absolute", left: 0, top: 0, height: 34, width: `${(Math.abs(s.change7d!) / max) * 100 * t}%`, background: tone(s.change7d), borderRadius: 6 }} />
            </div>
            <div style={{ width: 170, textAlign: "right", color: tone(s.change7d), fontSize: 38, fontWeight: 700 }}>{pct(s.change7d)}</div>
          </div>
        );
      })}
    </Centre>
  );
};

export const Outro: React.FC = () => {
  const a = useIn(0), b = useIn(14);
  return (
    <Centre>
      <div style={{ color: C.gold, fontSize: 110, fontWeight: 700, opacity: a, transform: `translateY(${(1 - a) * 30}px)` }}>ebun</div>
      <div style={{ color: C.paper, fontSize: 40, marginTop: 14, opacity: b }}>Tokenized stocks on Solana, every Monday.</div>
      <div style={{ color: C.soft, fontSize: 30, marginTop: 40, opacity: b }}>Data provided by CoinGecko. Not financial advice.</div>
    </Centre>
  );
};
