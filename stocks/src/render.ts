import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
// @ts-expect-error gifenc ships no types
import gifenc from "gifenc";

const { GIFEncoder, quantize, applyPalette } = gifenc as { GIFEncoder: () => any; quantize: (rgba: Uint8Array, n: number) => number[][]; applyPalette: (rgba: Uint8Array, palette: number[][]) => Uint8Array };

const font = (f: string) => new URL(`../assets/fonts/${f}`, import.meta.url).pathname;
const fontFiles = [font("LiberationSans-Regular.ttf"), font("LiberationSans-Bold.ttf")].filter((p) => { try { readFileSync(p); return true; } catch { return false; } });

const draw = (svg: string, width?: number) =>
  new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Liberation Sans" }, ...(width ? { fitTo: { mode: "width" as const, value: width } } : {}) }).render();

/** PNG bytes for an SVG. */
export const toPng = (svg: string, width?: number): Uint8Array => draw(svg, width).asPng();

/** An animated GIF from SVG frames. The last frame is held so the finished card is readable. */
export function toGif(frames: string[], width = 600, delayMs = 70, holdMs = 2200): Uint8Array {
  const gif = GIFEncoder();
  frames.forEach((svg, i) => {
    const img = draw(svg, width);
    const rgba = img.pixels;
    const palette = quantize(rgba, 256);
    gif.writeFrame(applyPalette(rgba, palette), img.width, img.height, { palette, delay: i === frames.length - 1 ? holdMs : delayMs, repeat: 0 });
  });
  gif.finish();
  return gif.bytes();
}
