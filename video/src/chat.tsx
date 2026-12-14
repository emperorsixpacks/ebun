import React from "react";
import { Img, staticFile, useCurrentFrame } from "remotion";
import { C } from "./theme";

// Shared by the demo videos: a Telegram-style chat drawn in code (no Telegram logos or artwork).
export const ease = (t: number) => t * t * (3 - 2 * t);
export const useIn = (start: number, len = 12) => { const f = useCurrentFrame(); return ease(Math.min(1, Math.max(0, (f - start) / len))); };

// Telegram-like chat colours, drawn from scratch.
export const T = { wall: "#8FB07C", wall2: "#B7CC8E", header: "#4F7BA3", inBg: "#FFFFFF", outBg: "#E3F7C8", text: "#17212B", soft: "#7C8B97", link: "#2481CC", btn: "rgba(35,60,45,0.55)" };

export const Heading: React.FC<{ big: string; small?: string; at?: number }> = ({ big, small, at = 0 }) => {
  const a = useIn(at, 14), b = useIn(at + 16, 14);
  return (
    <div style={{ position: "absolute", left: 72, top: 0, bottom: 0, width: 600, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ color: C.paper, fontSize: 58, fontWeight: 700, lineHeight: 1.08, opacity: a, transform: `translateY(${(1 - a) * 22}px)` }}>{big}</div>
      {small && <div style={{ color: C.soft, fontSize: 30, lineHeight: 1.3, marginTop: 24, opacity: b }}>{small}</div>}
    </div>
  );
};

export const Phone: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div style={{ position: "absolute", right: 70, top: 36, width: 430, height: 648, borderRadius: 40, background: "#0b1713", padding: 9, boxShadow: "0 30px 80px rgba(0,0,0,0.5)" }}>
    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 32, overflow: "hidden", background: `linear-gradient(160deg, ${T.wall}, ${T.wall2})`, display: "flex", flexDirection: "column" }}>
      <div style={{ background: T.header, color: "#fff", padding: "14px 20px", display: "flex", alignItems: "center", gap: 14, flexShrink: 0 }}>
        <div style={{ width: 40, height: 40, borderRadius: 20, background: C.gold, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 20 }}>{title[0]!.toLowerCase()}</div>
        <div><div style={{ fontSize: 20, fontWeight: 700 }}>{title}</div><div style={{ fontSize: 14, opacity: 0.8 }}>{subtitle}</div></div>
      </div>
      <div style={{ flex: 1, padding: "14px 12px", display: "flex", flexDirection: "column", gap: 8, justifyContent: "flex-end", position: "relative" }}>{children}</div>
    </div>
  </div>
);

export const DemoTag: React.FC<{ children?: React.ReactNode }> = ({ children = "Demo data. The messages are what the bot really sends." }) => (
  <div style={{ position: "absolute", left: 72, bottom: 34, color: C.soft, fontSize: 20 }}>{children}</div>
);

/** One chat bubble that pops in at frame `start`. Buttons hang under it the way Telegram's inline buttons do. */
export const Bubble: React.FC<{ who: "me" | "bot"; start: number; sender?: string; buttons?: string[]; children: React.ReactNode; flash?: number; photo?: string; size?: number }> = ({ who, start, sender, buttons, children, flash, photo, size = 17 }) => {
  const k = useIn(start, 8);
  const f = useCurrentFrame();
  const glow = flash === undefined ? 0 : Math.max(0, 1 - Math.abs(f - flash) / 12);
  return (
    <div style={{ alignSelf: who === "me" ? "flex-end" : "flex-start", maxWidth: 372, opacity: k, transform: `translateY(${(1 - k) * 14}px) scale(${0.97 + 0.03 * k})`, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ background: who === "me" ? T.outBg : T.inBg, color: T.text, borderRadius: 16, padding: photo ? 4 : "9px 13px", fontSize: size, lineHeight: 1.3, boxShadow: glow ? `0 0 0 ${3 * glow}px ${C.gold}` : "0 1px 1px rgba(0,0,0,0.12)", whiteSpace: "pre-wrap" }}>
        {sender && <div style={{ color: T.link, fontWeight: 700, marginBottom: 2, padding: photo ? "5px 9px 0" : 0 }}>{sender}</div>}
        {photo && <Img src={staticFile(photo)} style={{ width: "100%", borderRadius: 12, display: "block" }} />}
        {photo ? <div style={{ padding: "8px 9px 5px" }}>{children}</div> : children}
      </div>
      {buttons && (
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {buttons.map((b) => <div key={b} style={{ background: T.btn, color: "#fff", textAlign: "center", borderRadius: 10, padding: "8px 0", fontSize: 16, fontWeight: 700 }}>{b}</div>)}
        </div>
      )}
    </div>
  );
};

/** Text typed in over time, with a caret. */
export const Typed: React.FC<{ text: string; start: number }> = ({ text, start }) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - start) * 1.1)));
  return <>{text.slice(0, n)}{n < text.length && <span style={{ opacity: 0.6 }}>|</span>}</>;
};

export const Link: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: T.link, fontWeight: 700 }}>{children}</span>;


/** Telegram-flavoured HTML (<b>, <i>) as styled text, so a chat bubble shows exactly what the bot sends. */
export const Rich: React.FC<{ html: string }> = ({ html }) => {
  const unescape = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const parts = html.split(/(<\/?[bi]>)/);
  let bold = false, italic = false;
  return (
    <>
      {parts.map((p, i) => {
        if (p === "<b>") { bold = true; return null; }
        if (p === "</b>") { bold = false; return null; }
        if (p === "<i>") { italic = true; return null; }
        if (p === "</i>") { italic = false; return null; }
        return p ? <span key={i} style={{ fontWeight: bold ? 700 : 400, fontStyle: italic ? "italic" : "normal" }}>{unescape(p)}</span> : null;
      })}
    </>
  );
};
