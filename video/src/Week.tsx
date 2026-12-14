import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Busiest, Holders, Intro, Mover, Outro, Roundup } from "./scenes";
import { C, FONT } from "./theme";
import { FPS, type WeekProps } from "./types";

/** The fonts ship with the project, because a server has none installed. */
function useFonts() {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    Promise.all([
      new FontFace("Lib", `url(${staticFile("fonts/LiberationSans-Regular.ttf")})`, { weight: "400" }).load(),
      new FontFace("Lib", `url(${staticFile("fonts/LiberationSans-Bold.ttf")})`, { weight: "700" }).load(),
    ]).then((fs) => { fs.forEach((f) => document.fonts.add(f)); continueRender(handle); }, () => continueRender(handle));
  }, [handle]);
}

const Caption: React.FC<{ text: string }> = ({ text }) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [4, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 40, right: 40, bottom: 120, minHeight: 170, padding: "22px 26px", background: C.panel, borderRadius: 22, color: C.paper, fontFamily: FONT, fontSize: 36, lineHeight: 1.3, opacity: t, transform: `translateY(${(1 - t) * 20}px)` }}>
      {text}
    </div>
  );
};

export const Week: React.FC<WeekProps> = ({ facts, scenes }) => {
  useFonts();
  let from = 0;
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 14, background: C.gold }} />
      <div style={{ position: "absolute", top: 54, left: 48, color: C.soft, fontSize: 28, fontWeight: 700, letterSpacing: 2 }}>EBUN STOCKS</div>
      {scenes.map((sc, i) => {
        const dur = Math.round(sc.seconds * FPS);
        const start = from;
        from += dur;
        return (
          <Sequence key={i} from={start} durationInFrames={dur}>
            {sc.audio ? <Audio src={sc.audio} /> : null}
            {sc.kind === "intro" && <Intro facts={facts} />}
            {(sc.kind === "gainer" || sc.kind === "loser") && <Mover facts={facts} scene={sc} />}
            {sc.kind === "busiest" && <Busiest facts={facts} scene={sc} />}
            {sc.kind === "holders" && <Holders facts={facts} scene={sc} />}
            {sc.kind === "roundup" && <Roundup facts={facts} />}
            {sc.kind === "outro" && <Outro />}
            <Caption text={sc.text} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
