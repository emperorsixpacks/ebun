import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT } from "./theme";

/**
 * A demo of splitting a bill in a Telegram group and paying it, in a Telegram-style chat drawn in code
 * (no Telegram logos or artwork). The Mini App screens are screenshots of the real app, taken with demo data (see public/groups).
 * The chat copy is what the bot really sends.
 */
export const GROUPS_FPS = 30, GROUPS_W = 1280, GROUPS_H = 720;
const BEAT_FRAMES = 300;

type Scene = { id: "title" | "group" | "dm" | "app" | "update" | "search" | "outro"; seconds: number };
export const GROUPS_SCENES: Scene[] = [
  { id: "title", seconds: 4 }, { id: "group", seconds: 11 }, { id: "dm", seconds: 8 }, { id: "app", seconds: 12 },
  { id: "update", seconds: 10 }, { id: "search", seconds: 6 }, { id: "outro", seconds: 5 },
];
export const groupsFrames = () => Math.round(GROUPS_SCENES.reduce((a, s) => a + s.seconds, 0) * GROUPS_FPS);

const ease = (t: number) => t * t * (3 - 2 * t);
const useIn = (start: number, len = 12) => { const f = useCurrentFrame(); return ease(Math.min(1, Math.max(0, (f - start) / len))); };

// Telegram-like chat colours, drawn from scratch.
const T = { wall: "#8FB07C", wall2: "#B7CC8E", header: "#4F7BA3", inBg: "#FFFFFF", outBg: "#E3F7C8", text: "#17212B", soft: "#7C8B97", link: "#2481CC", btn: "rgba(35,60,45,0.55)" };

const Heading: React.FC<{ big: string; small?: string; at?: number }> = ({ big, small, at = 0 }) => {
  const a = useIn(at, 14), b = useIn(at + 16, 14);
  return (
    <div style={{ position: "absolute", left: 72, top: 0, bottom: 0, width: 600, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ color: C.paper, fontSize: 58, fontWeight: 700, lineHeight: 1.08, opacity: a, transform: `translateY(${(1 - a) * 22}px)` }}>{big}</div>
      {small && <div style={{ color: C.soft, fontSize: 30, lineHeight: 1.3, marginTop: 24, opacity: b }}>{small}</div>}
    </div>
  );
};

const Phone: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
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

const DemoTag: React.FC = () => (
  <div style={{ position: "absolute", left: 72, bottom: 34, color: C.soft, fontSize: 20 }}>Demo data. The messages are what the bot really sends.</div>
);

/** One chat bubble that pops in at frame `start`. Buttons hang under it the way Telegram's inline buttons do. */
const Bubble: React.FC<{ who: "me" | "bot"; start: number; sender?: string; buttons?: string[]; children: React.ReactNode; flash?: number }> = ({ who, start, sender, buttons, children, flash }) => {
  const k = useIn(start, 8);
  const f = useCurrentFrame();
  const glow = flash === undefined ? 0 : Math.max(0, 1 - Math.abs(f - flash) / 12);
  return (
    <div style={{ alignSelf: who === "me" ? "flex-end" : "flex-start", maxWidth: 372, opacity: k, transform: `translateY(${(1 - k) * 14}px) scale(${0.97 + 0.03 * k})`, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ background: who === "me" ? T.outBg : T.inBg, color: T.text, borderRadius: 16, padding: "9px 13px", fontSize: 17, lineHeight: 1.3, boxShadow: glow ? `0 0 0 ${3 * glow}px ${C.gold}` : "0 1px 1px rgba(0,0,0,0.12)", whiteSpace: "pre-wrap" }}>
        {sender && <div style={{ color: T.link, fontWeight: 700, marginBottom: 2 }}>{sender}</div>}
        {children}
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
const Typed: React.FC<{ text: string; start: number }> = ({ text, start }) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - start) * 1.1)));
  return <>{text.slice(0, n)}{n < text.length && <span style={{ opacity: 0.6 }}>|</span>}</>;
};

const Link: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ color: T.link, fontWeight: 700 }}>{children}</span>;

const Title: React.FC = () => {
  const a = useIn(4), b = useIn(16), c = useIn(30);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.gold, fontSize: 30, fontWeight: 700, letterSpacing: 4, opacity: a }}>EBUN · GROUP PAYMENTS</div>
      <div style={{ color: C.paper, fontSize: 80, fontWeight: 700, lineHeight: 1.06, marginTop: 18, opacity: b, transform: `translateY(${(1 - b) * 24}px)` }}>Split a bill in a Telegram group.<br />Everyone pays with any token.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 28, opacity: c }}>On Solana, non-custodial, with CoinGecko prices · built for the CoinGecko Long Tail hackathon</div>
    </AbsoluteFill>
  );
};

const GroupScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Bill the group in one line" small="You're in too, so your share is covered. The leftover cent is yours." at={150} />
    <Phone title="ebun" subtitle="3 members">
      <Bubble who="me" start={8}><Typed text="/bill@with_ebun_bot @ada and @bayo 200ngn and me for coke" start={14} /></Bubble>
      <Bubble who="bot" start={96} sender="Ebun" buttons={["Pay my share", "QR code"]}>
        {"coke\n200 NGN: 0 of 2 paid\n➖ Andrew: 66.68 (host, nothing to pay)\n⬜ @ada: 66.66\n⬜ @bayo: 66.66"}
      </Bubble>
    </Phone>
    <DemoTag />
  </AbsoluteFill>
);

const DmScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Tagged people get it privately" small="With the sender's name to tap and check, and the group it came from." at={40} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="bot" start={10} buttons={["Pay"]}>
        <Link>Andrew</Link>{" (@andrew) billed you 66.66 NGN for coke in the group “ebun”.\nSee the bill in the group: "}<Link>t.me/c/…/42</Link>{"\nTap their name to check it's really them.\nPay with any Solana token, in one tap:"}
      </Bubble>
    </Phone>
    <DemoTag />
  </AbsoluteFill>
);

/** A real screenshot of the Mini App, shown inside the phone and panned down. */
const AppShot: React.FC<{ src: string; from: number; seconds: number; to: number }> = ({ src, from, seconds, to }) => {
  const f = useCurrentFrame() - from;
  const k = ease(Math.min(1, Math.max(0, f / (seconds * GROUPS_FPS))));
  const fade = interpolate(f, [0, 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#E1E7DD", opacity: fade }}>
      <Img src={staticFile(src)} style={{ width: "100%", transform: `translateY(${-to * k}px)` }} />
    </div>
  );
};

const AppScene: React.FC = () => {
  const f = useCurrentFrame();
  const step = f < 120 ? 0 : f < 270 ? 1 : 2;
  const heads = [
    ["Connect any Solana wallet", "It stays yours. The screen says what it will cost and where it goes."],
    ["Pick any token. Risky ones are blocked", "Each is priced live from CoinGecko, and a thin pool is blocked with the reason."],
    ["Sign once. USDC lands with Andrew", "Straight to his wallet, never through ours. You get a receipt."],
  ] as const;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Heading key={step} big={heads[step]![0]} small={heads[step]![1]} at={[2, 122, 272][step]!} />
      <div style={{ position: "absolute", right: 70, top: 36, width: 430, height: 648, borderRadius: 40, background: "#0b1713", padding: 9, boxShadow: "0 30px 80px rgba(0,0,0,0.5)" }}>
        <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 32, overflow: "hidden" }}>
          <div style={{ background: T.header, color: "#fff", padding: "12px 20px", fontSize: 18, fontWeight: 700, position: "relative", zIndex: 2 }}>ebun · Pay</div>
          <div style={{ position: "absolute", top: 50, left: 0, right: 0, bottom: 0 }}>
            {step === 0 && <AppShot src="groups/connect.png" from={0} seconds={3.6} to={520} />}
            {step === 1 && <AppShot src="groups/tokens.png" from={120} seconds={4.2} to={440} />}
            {step === 2 && <AppShot src="groups/receipt.png" from={270} seconds={2} to={0} />}
          </div>
        </div>
      </div>
      <DemoTag />
    </AbsoluteFill>
  );
};

const UpdateScene: React.FC = () => {
  const f = useCurrentFrame();
  const paid = f >= 60;
  const alert = f >= 170;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {!alert
        ? <Heading key="a" big="The group card updates itself" small="Same message, edited in place, the moment a payment is confirmed." at={4} />
        : <Heading key="b" big="You're told who paid, and with what" small="The token used is kept, so you can search for it later." at={172} />}
      {!alert ? (
        <Phone title="ebun" subtitle="3 members">
          <Bubble who="me" start={0}>/bill@with_ebun_bot @ada and @bayo 200ngn and me for coke</Bubble>
          <Bubble who="bot" start={0} sender="Ebun" buttons={["Pay my share", "QR code"]} flash={62}>
            {paid
              ? "coke\n200 NGN: 1 of 2 paid\n➖ Andrew: 66.68 (host, nothing to pay)\n✅ @ada: 66.66\n⬜ @bayo: 66.66"
              : "coke\n200 NGN: 0 of 2 paid\n➖ Andrew: 66.68 (host, nothing to pay)\n⬜ @ada: 66.66\n⬜ @bayo: 66.66"}
          </Bubble>
        </Phone>
      ) : (
        <Phone title="Ebun" subtitle="bot">
          <Bubble who="bot" start={172}>
            {"✅ Paid (1 of 2 done)\nAda paid 66.66 NGN for coke with 1,634 BONK. Andrew received 0.048 USDC.\n"}<Link>solscan.io/tx/…</Link>
          </Bubble>
        </Phone>
      )}
      <DemoTag />
    </AbsoluteFill>
  );
};

const SearchScene: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Heading big="Every payment is kept, and searchable" small="By person, by note, or by the token that was used." at={10} />
    <Phone title="Ebun" subtitle="bot">
      <Bubble who="me" start={6}><Typed text="/payments bonk" start={8} /></Bubble>
      <Bubble who="bot" start={50}>
        {"Received, matching “bonk”:\n\n14 Dec: Ada paid 66.66 NGN for coke with 1,634 BONK. Andrew received 0.048 USDC.\n"}<Link>solscan.io/tx/…</Link>
      </Bubble>
    </Phone>
    <DemoTag />
  </AbsoluteFill>
);

const Outro: React.FC = () => {
  const a = useIn(4), b = useIn(22);
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", padding: "0 96px" }}>
      <div style={{ color: C.paper, fontSize: 64, fontWeight: 700, lineHeight: 1.1, opacity: a }}>Non-custodial. You always sign your own payment.</div>
      <div style={{ color: C.soft, fontSize: 32, marginTop: 30, opacity: b }}>Prices, pool depth and safety checks from CoinGecko · splits, expiry and records on our side</div>
      <div style={{ color: C.gold, fontSize: 34, fontWeight: 700, marginTop: 34, opacity: b }}>@with_ebun_bot · CoinGecko Long Tail hackathon</div>
    </AbsoluteFill>
  );
};

const Body: React.FC<{ id: Scene["id"] }> = ({ id }) => {
  switch (id) {
    case "title": return <Title />;
    case "group": return <GroupScene />;
    case "dm": return <DmScene />;
    case "app": return <AppScene />;
    case "update": return <UpdateScene />;
    case "search": return <SearchScene />;
    case "outro": return <Outro />;
  }
};

export const Groups: React.FC = () => {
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
      {GROUPS_SCENES.map((s) => {
        const start = from, len = Math.round(s.seconds * GROUPS_FPS);
        from += len;
        return <Sequence key={s.id} from={start} durationInFrames={len}><Body id={s.id} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
