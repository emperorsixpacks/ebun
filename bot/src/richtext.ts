import { esc } from "./sender.js";

/**
 * Dress a plain analyst answer for Telegram: bullets, stock tickers and percentages in bold, the closing remark in italics.
 * The model only writes plain text. All markup is added here, after escaping, so nothing it writes can break the message.
 */
/**
 * Remove what the model sometimes echoes into its answer: a raw tool call like propose_watch({...}), a pretend button like [Buy NVDAX],
 * and its own "tap the button" sentence. The bot shows real buttons and its own note when there are any.
 */
export function withoutModelNoise(text: string): string {
  return text
    .replace(/propose_\w+\s*\([^\n]*\)/gi, "")
    .replace(/^\s*\[[^\]\n]{1,60}\]\s*$/gm, "")
    .replace(/^.*\btap the button\b.*$/gim, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function richText(text: string, symbols: string[]): string {
  text = withoutModelNoise(text);
  const ticker = symbols.length ? new RegExp(`\\b(${[...new Set(symbols)].filter((s) => /^[A-Z0-9]{2,12}$/.test(s)).join("|")})\\b`, "g") : undefined;
  const dress = (line: string) => {
    let s = esc(line).replace(/^\s*[-•*]\s+/, "• ");
    if (ticker) s = s.replace(ticker, "<b>$1</b>");
    // A signed or plain percentage, e.g. +3.22% or 2.14%, but not inside a tag we just wrote.
    return s.replace(/(^|[\s(≈~])([+\-−]?\d[\d,.]*\s?%)/g, "$1<b>$2</b>");
  };
  const paragraphs = text.trim().split(/\n{2,}/);
  const hasList = (p: string) => /^\s*[-•*]\s/m.test(p);
  return paragraphs
    .map((p, i) => {
      const body = p.split("\n").map(dress).join("\n");
      // After a list, the last paragraph is the analyst's own view: set it apart in italics.
      return paragraphs.length > 1 && i === paragraphs.length - 1 && !hasList(p) && paragraphs.slice(0, -1).some(hasList) ? `<i>${body}</i>` : body;
    })
    .join("\n\n");
}
