import { esc, NA, pct, price, usd } from "./format.js";
import { RANGES, type Range } from "./chart.js";
import { ENDPOINT_PURPOSE, type Usage } from "./usage.js";
import type { CategoryStat, Trade } from "./analytics.js";
import type { Profile, Stock } from "./data.js";
import { whatsMoving, type Signal } from "./signals.js";

const CSS = `
:root{--paper:#EEF1EA;--ink:#0F2A22;--soft:#4a6359;--mint:#1F7A50;--signal:#C8372D;--gold:#F0B429;--ground:#e2e7dc}
*{box-sizing:border-box}body{margin:0;background:var(--ground);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--mint)}main{max-width:1180px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:28px;margin:6px 0}h2{font-size:18px;margin:22px 0 8px}.soft{color:var(--soft)}.small{font-size:13px}
.card{background:var(--paper);border-radius:12px;padding:16px;margin:12px 0;box-shadow:0 1px 0 rgba(15,42,34,.08)}
.grid{width:100%;border-collapse:collapse}.grid th,.grid td{padding:10px 6px;font-size:14px;text-align:right;border-bottom:1px solid rgba(15,42,34,.1);white-space:nowrap}
.grid th:first-child,.grid td:first-child{text-align:left}.grid th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--soft)}
.grid tr.row{cursor:pointer}.grid tr.row:hover{background:rgba(15,42,34,.04)}.up{color:var(--mint);font-weight:600}.down{color:var(--signal);font-weight:600}
.name{display:flex;align-items:center;gap:10px}.name img{width:26px;height:26px;border-radius:50%}.take{white-space:normal;text-align:left;color:var(--soft);min-width:190px;font-size:12.5px;line-height:1.35}
input{width:100%;padding:11px 12px;border-radius:8px;border:1px solid rgba(15,42,34,.2);background:#fff;font:inherit;margin:8px 0 4px}
pre{background:#0F2A22;color:#EEF1EA;padding:12px;border-radius:8px;overflow:auto;font-size:12.5px;white-space:pre-wrap;word-break:break-all}
button,.btn{background:var(--gold);color:var(--ink);border:0;border-radius:8px;padding:8px 14px;font:600 14px system-ui;cursor:pointer;text-decoration:none;display:inline-block}
.tabs a{margin-right:8px}.tabs a.on{font-weight:800;text-decoration:none;color:var(--ink)}img.chart{max-width:100%;height:auto;border-radius:12px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.stats b{display:block;font-size:19px}
footer{margin-top:30px}.share button,.share .btn{margin:0 6px 6px 0}.frame{border:0;width:100%;height:430px;border-radius:12px;background:var(--paper)}img.card-img{width:100%;max-width:1200px;border-radius:12px;display:block}`;

const shell = (title: string, body: string, head = "") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${head}<style>${CSS}</style></head><body><main>${body}
<footer class="small soft">Prices, volume, liquidity and holder data provided by <a href="https://www.coingecko.com?utm_source=ebun&utm_medium=referral" rel="noopener">CoinGecko</a>. <a href="/coingecko">How we use it</a>. Not financial advice.</footer></main></body></html>`;

/** What a pasted link shows in Telegram, WhatsApp, X, Slack and iMessage. */
const preview = (o: { title: string; description: string; image: string; url: string }) =>
  `<meta property="og:type" content="website"><meta property="og:site_name" content="Ebun Stocks"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}">` +
  `<meta property="og:image" content="${esc(o.image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:url" content="${esc(o.url)}">` +
  `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(o.title)}"><meta name="twitter:description" content="${esc(o.description)}"><meta name="twitter:image" content="${esc(o.image)}">`;

/**
 * An email-safe block: a table with inline styles, absolute image links, the picture linked to the page,
 * and the numbers repeated as text underneath, so it still says something when the mail app blocks images.
 */
export interface EmailInput {
  title: string; alt: string; image: string; link: string; summary: string;
  /** Key numbers shown as real text cells under the picture. */
  stats?: { label: string; value: string; tone?: "up" | "down" }[];
  /** A table of stocks, one row each, as real text (for digests). */
  rows?: Stock[];
  button?: string;
}

const tone = (t?: "up" | "down") => (t === "down" ? "#C8372D" : t === "up" ? "#1F7A50" : "#0F2A22");
const toneOf = (v: number | null): "up" | "down" | undefined => (v === null ? undefined : v < 0 ? "down" : "up");

export function emailBlock(o: EmailInput): string {
  const stats = o.stats?.length
    ? `<tr><td style="padding:0 20px 10px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${o.stats
        .map((x) => `<td style="padding:4px 18px 4px 0;font-size:12px;color:#4a6359">${esc(x.label)}<br><b style="font-size:17px;color:${tone(x.tone)}">${esc(x.value)}</b></td>`)
        .join("")}</tr></table></td></tr>`
    : "";
  const rows = o.rows?.length
    ? `<tr><td style="padding:0 20px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px">${o.rows
        .map((x) => `<tr><td style="padding:6px 0;border-top:1px solid #d5dccf;font-weight:bold">${esc(x.symbol.toUpperCase())}</td><td style="padding:6px 0;border-top:1px solid #d5dccf;text-align:right">${esc(price(x.price))}</td><td style="padding:6px 0;border-top:1px solid #d5dccf;text-align:right;font-weight:bold;color:${tone(toneOf(x.change7d))}">${esc(pct(x.change7d))}</td></tr>`)
        .join("")}</table><div style="font-size:11px;color:#4a6359;padding-top:4px">price · 7 days</div></td></tr>`
    : "";
  return `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#EEF1EA;border-radius:12px;font-family:Arial,Helvetica,sans-serif;color:#0F2A22">` +
    `<tr><td style="padding:16px 20px 8px;font-size:20px;font-weight:bold">${esc(o.title)}</td></tr>` +
    `<tr><td><a href="${esc(o.link)}"><img src="${esc(o.image)}" width="600" alt="${esc(o.alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>` +
    `<tr><td style="padding:12px 20px;font-size:15px;line-height:1.5">${esc(o.summary)}</td></tr>` + stats + rows +
    `<tr><td style="padding:4px 20px 16px"><a href="${esc(o.link)}" style="background:#F0B429;color:#0F2A22;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">${esc(o.button ?? "Open the interactive chart")}</a></td></tr>` +
    `<tr><td style="padding:0 20px 16px;font-size:12px;color:#4a6359">Data provided by <a href="https://www.coingecko.com?utm_source=ebun&utm_medium=referral" style="color:#4a6359">CoinGecko</a>. Not financial advice.</td></tr></table>`;
}

/** The email versions of a stock: still and animated, plus a plain-text fallback. */
export function stockEmail(s: Stock, range: Range, origin: string) {
  const k = encodeURIComponent(s.symbol);
  const link = `${origin}/s/${k}?range=${range}`;
  const summary = `${s.name} is ${price(s.price)} (${pct(s.change24h)} today, ${pct(s.change7d)} over 7 days). ${s.takeaway}`;
  const base = {
    title: `${s.name} (${s.symbol.toUpperCase()})`, alt: summary, link, summary: s.takeaway,
    stats: [
      { label: "Price", value: price(s.price) }, { label: "24h", value: pct(s.change24h), tone: toneOf(s.change24h) },
      { label: "7d", value: pct(s.change7d), tone: toneOf(s.change7d) }, { label: "24h volume", value: usd(s.volume24h) }, { label: "Pool liquidity", value: usd(s.liquidity) },
    ],
  };
  return {
    title: base.title, link,
    still: emailBlock({ ...base, image: `${origin}/share/${k}.png?range=${range}` }),
    animated: emailBlock({ ...base, image: `${origin}/share/${k}.gif?range=${range}` }),
    plain: `${s.name}: ${summary} ${link}`,
  };
}

/** The email version of a group of stocks (the market's biggest moves, or a picked list): picture plus a text table. */
export function groupEmail(o: { title: string; blurb: string; stocks: Stock[]; link: string; image: string }) {
  const lines = o.stocks.map((x) => `${x.symbol.toUpperCase()} ${price(x.price)} (${pct(x.change7d)} 7d)`).join("; ");
  return {
    title: o.title, link: o.link,
    still: emailBlock({ title: o.title, alt: `${o.title}: ${lines}`, image: o.image, link: o.link, summary: o.blurb, rows: o.stocks, button: "See them all" }),
    plain: `${o.title}: ${lines} ${o.link}`,
  };
}

/** A string as a JavaScript literal that is safe inside a <script> block: `<` can't close the tag. */
const jsStr = (v: string) => JSON.stringify(v).replace(/</g, "\\u003c");

/** Copy and share buttons. The email buttons copy a ready block that pastes into Gmail, Apple Mail or Outlook as a picture. */
const shareBar = (url: string, text: string, email: { still: string; animated?: string; plain: string }, previewHref?: string) => {
  const u = encodeURIComponent(url), t = encodeURIComponent(text);
  const mail = (label: string, html: string) => `<button onclick="cpHtml(${esc(JSON.stringify(html))},${esc(JSON.stringify(email.plain))},this)">${label}</button>`;
  return `<div class="card"><b>Share this</b><p class="small soft">Paste the link anywhere and it unfolds into the card above. The email buttons copy a ready block: paste it straight into your email.</p>
<p class="share"><button id="ns" style="display:none" onclick="nativeShare(this)">Share…</button><button onclick="cp(${esc(JSON.stringify(url))},this)">Copy link</button>
<a class="btn" href="https://t.me/share/url?url=${u}&text=${t}" target="_blank" rel="noopener">Telegram</a>
<a class="btn" href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener">WhatsApp</a>
<a class="btn" href="https://twitter.com/intent/tweet?url=${u}&text=${t}" target="_blank" rel="noopener">X</a>
${mail(email.animated ? "Copy for email (still)" : "Copy for email", email.still)}${email.animated ? mail("Copy for email (animated)", email.animated) : ""}</p>
${email.animated ? '<p class="small soft">Animated plays in Gmail and Apple Mail. Outlook on a computer shows only the first frame, so use the still one there.</p>' : ""}${previewHref ? `<p class="small"><a href="${esc(previewHref)}">Preview the email and copy it by hand</a>, if a button doesn\'t paste properly.</p>` : ""}</div>
<script>
function flash(b){const o=b.textContent;b.textContent='Copied';setTimeout(()=>b.textContent=o,1400)}
if(navigator.share)document.getElementById('ns').style.display='';
function nativeShare(){navigator.share({title:document.title,text:${jsStr(text)},url:${jsStr(url)}}).catch(()=>{})}
function cp(v,b){(navigator.clipboard?navigator.clipboard.writeText(v):Promise.reject()).then(()=>flash(b),()=>{const a=document.createElement('textarea');a.value=v;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();flash(b)})}
function cpHtml(html,plain,b){
  if(window.ClipboardItem&&navigator.clipboard&&navigator.clipboard.write){
    navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]).then(()=>flash(b),()=>legacy(html,b));
  }else legacy(html,b)}
function legacy(html,b){const d=document.createElement('div');d.contentEditable='true';d.innerHTML=html;d.style.position='fixed';d.style.left='-9999px';document.body.appendChild(d);const r=document.createRange();r.selectNodeContents(d);const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('copy');s.removeAllRanges();d.remove();flash(b)}
</script>`;
};

const cls = (v: number | null) => (v === null ? "" : v < 0 ? "down" : "up");

/** Share of 24h transactions that were buys, e.g. "56% buys", or the not-available text. */
const buyShare = (s: Stock) => (s.pressure24h && s.pressure24h.buys + s.pressure24h.sells > 0 ? `${Math.round((s.pressure24h.buys / (s.pressure24h.buys + s.pressure24h.sells)) * 100)}% buys` : NA);

const categoryLine = (cats: Record<string, CategoryStat>) => {
  const part = (c?: CategoryStat) => (c ? `<b>${esc(c.name)}</b>: ${usd(c.marketCap)} market cap (<span class="${cls(c.change24h)}">${pct(c.change24h)}</span> in 24h), ${usd(c.volume24h)} traded in 24h` : "");
  const parts = [part(cats["tokenized-stock"]), part(cats["xstocks-ecosystem"])].filter(Boolean);
  return parts.length ? `<div class="card small">${parts.join('<br>')}<br><span class="soft">Category figures from CoinGecko, across every chain.</span></div>` : "";
};

const movingStrip = (stocks: Stock[]) => {
  const moving = whatsMoving(stocks, 6);
  if (!moving.length) return "";
  return `<h2>What's moving</h2><div class="card">${moving.map((m) => `<p style="margin:6px 0"><a href="/s/${encodeURIComponent(m.stock.symbol)}"><b>${esc(m.stock.symbol.toUpperCase())}</b></a> ${m.signals.map((x) => esc(x.text.replace(new RegExp(`^${m.stock.symbol.toUpperCase()} `), ""))).join(" · ")}</p>`).join("")}<p class="small soft">Picked by fixed rules from CoinGecko's numbers: a move of 5% or more, a fast hour, buyers and sellers pulling against the price, or trading well above the pool's size. It describes what happened, it doesn't predict.</p></div>`;
};

export function dashboard(stocks: Stock[], cats: Record<string, CategoryStat> = {}): string {
  const rows = stocks
    .map(
      (s) => `<tr class="row" data-k="${esc(`${s.symbol} ${s.name}`.toLowerCase())}" onclick="location='/s/${encodeURIComponent(s.symbol)}'">
<td><span class="name">${s.image ? `<img src="${esc(s.image)}" alt="" loading="lazy">` : ""}<span><b>${esc(s.name)}</b><br><span class="soft small">${esc(s.symbol.toUpperCase())}</span></span></span></td>
<td>${price(s.price)}</td><td class="${cls(s.change24h)}">${pct(s.change24h)}</td><td class="${cls(s.change7d)}">${pct(s.change7d)}</td>
<td>${usd(s.volume24h)}</td><td>${usd(s.liquidity)}</td><td>${buyShare(s)}</td><td class="take">${esc(s.takeaway)}</td></tr>`,
    )
    .join("");
  return shell(
    "Ebun Stocks: tokenized stocks on Solana",
    `<h1>Tokenized stocks on Solana</h1>
<p class="soft">${stocks.length} stocks that trade onchain on Solana, with price, moves, volume and pool liquidity from CoinGecko. Each line is written from the numbers shown, nothing else. "${NA}" means CoinGecko has no value right now.</p>
${categoryLine(cats)}
${movingStrip(stocks)}
<input id="q" placeholder="Search by name or ticker" autocomplete="off">
<div class="card" style="overflow-x:auto"><table class="grid"><thead><tr><th>Stock</th><th>Price</th><th>24h</th><th>7d</th><th>24h volume</th><th>Pool liquidity</th><th>Buys, 24h</th><th style="text-align:left">Takeaway</th></tr></thead><tbody id="t">${rows}</tbody></table></div>
<script>document.getElementById('q').oninput=e=>{const v=e.target.value.toLowerCase().trim();for(const r of document.querySelectorAll('#t tr'))r.style.display=r.dataset.k.includes(v)?'':'none'}</script>`,
  );
}

const yesNo = (v: boolean | null) => (v === null ? NA : v ? "yes" : "no");
const num0 = (v: number | null) => (v === null ? NA : v.toLocaleString("en-US", { maximumFractionDigits: 0 }));

/** The extra CoinGecko panels on a stock page. Each is left out when CoinGecko had nothing for it. */
function analyticsPanels(s: Stock, profile?: Profile, trades?: Trade[], signals?: Signal[], history?: { maxDrawdown90d: number | null }): string {
  const out: string[] = [];
  if (signals?.length) out.push(`<h2>Signals</h2><div class="card"><ul style="margin:0;padding-left:18px">${signals.map((x) => `<li${x.level === "watch" ? ' style="font-weight:600"' : ""}>${esc(x.text)}</li>`).join("")}</ul><p class="small soft">Each line comes from a fixed rule applied to CoinGecko's numbers. Bold ones are worth a look now. They describe what happened and don't predict what comes next.</p></div>`);
  if (history?.maxDrawdown90d !== null && history?.maxDrawdown90d !== undefined) {
    const move = profile?.change30d === null || profile?.change30d === undefined ? "30-day change not available" : `${pct(profile.change30d)} over 30 days`;
    out.push(`<h2>Recent price history</h2><div class="card"><p>${esc(move)}. The largest drop from a previous peak over 90 days was <b class="${cls(history.maxDrawdown90d)}">${pct(history.maxDrawdown90d)}</b>.</p><p class="small soft">The 90-day drop is calculated from CoinGecko chart prices, using onchain history where available. It describes the past and does not predict future prices.</p></div>`);
  }
  const p = s.pressure24h;
  if (p && p.buys + p.sells > 0) {
    const total = p.buys + p.sells, buyPct = Math.round((p.buys / total) * 100);
    out.push(`<h2>Buying and selling, 24h</h2><div class="card"><div style="display:flex;height:14px;border-radius:7px;overflow:hidden"><div style="width:${buyPct}%;background:var(--mint)"></div><div style="flex:1;background:var(--signal)"></div></div>
<div class="stats" style="margin-top:12px">${`<div><span class="soft small">Buys</span><b class="up">${num0(p.buys)}</b></div><div><span class="soft small">Sells</span><b class="down">${num0(p.sells)}</b></div><div><span class="soft small">Buyers</span><b>${num0(p.buyers)}</b></div><div><span class="soft small">Sellers</span><b>${num0(p.sellers)}</b></div>`}</div>
<p class="small soft">Transactions in the stock's main pool. ${s.change1h !== null ? `Price in the last hour: <span class="${cls(s.change1h)}">${pct(s.change1h)}</span>. ` : ""}From CoinGecko's onchain data.</p></div>`);
  }
  if (profile) {
    const f = (label: string, v: string, c = "") => `<div><span class="soft small">${label}</span><b class="${c}">${esc(v)}</b></div>`;
    out.push(`<h2>Size and history</h2><div class="card stats">${f("Market cap", usd(s.marketCap ?? profile.marketCap))}${f("CoinGecko rank", profile.rank === null ? NA : `#${num0(profile.rank)}`)}${f("From its high", pct(profile.athChangePct), cls(profile.athChangePct))}${f("30 days", pct(profile.change30d), cls(profile.change30d))}${f("1 year", pct(profile.change1y), cls(profile.change1y))}</div>`);
    const d = profile.gtDetails;
    out.push(`<h2>Safety, holders and who controls it</h2><div class="card stats">${f("CoinGecko safety score", profile.gtScore === null ? NA : `${Math.round(profile.gtScore)}/100`)}${f("Holders", num0(profile.holders))}${f("Top 10 wallets hold", profile.top10Pct === null ? NA : `${profile.top10Pct.toFixed(1)}%`)}${f("Issuer can create more", yesNo(profile.mintable))}${f("Issuer can freeze accounts", yesNo(profile.freezable))}</div>
<p class="small soft">${d ? `Score parts: pool ${d.pool === null ? NA : Math.round(d.pool)}, trading ${d.transaction === null ? NA : Math.round(d.transaction)}, age ${d.creation === null ? NA : Math.round(d.creation)}, information ${d.info === null ? NA : Math.round(d.info)}, holders ${d.holders === null ? NA : Math.round(d.holders)} (each out of 100). ` : ""}A tokenized stock is issued by a company that can usually still create tokens and freeze accounts, so check who that is before you buy.${profile.website ? ` <a href="${esc(profile.website)}" rel="noopener">Issuer site</a>.` : ""}${profile.twitter ? ` <a href="https://x.com/${encodeURIComponent(profile.twitter)}" rel="noopener">@${esc(profile.twitter)}</a>.` : ""}</p>`);
  }
  if (trades && trades.length) {
    out.push(`<h2>Latest trades</h2><div class="card"><table class="grid"><thead><tr><th>When (UTC)</th><th>Side</th><th>Size</th><th>Where</th></tr></thead><tbody>${trades
      .map((t) => `<tr><td>${esc(t.at.slice(11, 19))}</td><td class="${t.kind === "buy" ? "up" : "down"}">${t.kind}</td><td>${usd(t.usd)}</td><td>${esc(t.dex || NA)}</td></tr>`)
      .join("")}</tbody></table><p class="small soft">Trades of $100 or more, from CoinGecko's onchain trade feed.</p></div>`);
  }
  return out.join("\n");
}

export function stockPage(s: Stock, range: Range, origin: string, extra: { profile?: Profile; trades?: Trade[]; signals?: Signal[]; history?: { maxDrawdown90d: number | null } } = {}): string {
  const k = encodeURIComponent(s.symbol);
  const page = `${origin}/s/${k}?range=${range}`;
  const embed = `${origin}/embed/${k}?range=${range}`;
  const png = `${origin}/share/${k}.png?range=${range}`;
  const gif = `${origin}/share/${k}.gif?range=${range}`;
  const mail = stockEmail(s, range, origin);
  const emailPng = mail.still, emailGif = mail.animated, plain = mail.plain;
  const emailSvg = `<a href="${embed}"><img src="${origin}/embed/${k}.svg?range=${range}" alt="${esc(s.name)} price, ${range}" width="640"></a>`;
  const iframeSnippet = `<iframe src="${embed}" width="640" height="420" style="border:0" loading="lazy" title="${esc(s.name)} chart"></iframe>`;
  const tabs = RANGES.map((r) => `<a href="/s/${k}?range=${r}" class="${r === range ? "on" : ""}">${r}</a>`).join("");
  const stat = (label: string, v: string, c = "") => `<div><span class="soft small">${label}</span><b class="${c}">${esc(v)}</b></div>`;
  const desc = `${s.takeaway} Data provided by CoinGecko.`;
  return shell(
    `${s.name} · Ebun Stocks`,
    `<p><a href="/">← All stocks</a></p><h1>${esc(s.name)} <span class="soft">${esc(s.symbol.toUpperCase())}</span></h1>
<p>${esc(s.takeaway)}</p>
<div class="card stats">${stat("Price", price(s.price))}${stat("24h", pct(s.change24h), cls(s.change24h))}${stat("7d", pct(s.change7d), cls(s.change7d))}${stat("24h volume", usd(s.volume24h))}${stat("Pool liquidity", usd(s.liquidity))}</div>
<div class="tabs">${tabs}</div>
<iframe class="frame" src="/embed/${k}?range=${range}" title="${esc(s.name)} interactive chart"></iframe>
${shareBar(page, `${s.name} (${s.symbol.toUpperCase()}): ${s.takeaway}`, { still: emailPng, animated: emailGif, plain }, `/email/${k}?range=${range}`)}
${analyticsPanels(s, extra.profile, extra.trades, extra.signals, extra.history)}
<h2>The share card</h2>
<img class="card-img" src="${png}" alt="${esc(s.name)} share card" width="1200" height="630">
<p class="small soft">Animated version for email and chats: <a href="${gif}">${gif}</a> · <a href="${png}&theme=dark">dark card</a></p>
<h2>Put it on your site or in an email</h2>
<p class="soft small"><b>Email block</b> (for a newsletter tool that takes HTML, such as Mailchimp or Substack; the animated version):</p><pre>${esc(emailGif)}</pre>
<p class="soft small"><b>Plain image</b> (lightest, works everywhere):</p><pre>${esc(emailSvg)}</pre>
<p class="soft small"><b>Interactive chart</b> for web pages (hover it):</p><pre>${esc(iframeSnippet)}</pre>
<p class="small soft">Token address: <code>${esc(s.address)}</code></p>`,
    preview({ title: `${s.name}: ${price(s.price)} (${pct(s.change7d)} 7d)`, description: desc, image: png, url: page }),
  );
}

const picks = (stocks: Stock[]) =>
  `<div class="card" style="overflow-x:auto"><table class="grid"><thead><tr><th>Stock</th><th>Price</th><th>24h</th><th>7d</th><th>24h volume</th></tr></thead><tbody>${stocks
    .map((s) => `<tr class="row" onclick="location='/s/${encodeURIComponent(s.symbol)}'"><td><b>${esc(s.name)}</b> <span class="soft small">${esc(s.symbol.toUpperCase())}</span></td><td>${price(s.price)}</td><td class="${cls(s.change24h)}">${pct(s.change24h)}</td><td class="${cls(s.change7d)}">${pct(s.change7d)}</td><td>${usd(s.volume24h)}</td></tr>`)
    .join("")}</tbody></table></div>`;

/** A shareable page for a set of stocks: the market's biggest moves, or a list somebody picked. */
export function groupPage(opts: { title: string; blurb: string; stocks: Stock[]; origin: string; path: string; imagePath: string }): string {
  const page = `${opts.origin}${opts.path}`;
  const image = `${opts.origin}${opts.imagePath}`;
  const mail = groupEmail({ title: opts.title, blurb: opts.blurb, stocks: opts.stocks, link: page, image });
  const email = mail.still;
  return shell(
    `${opts.title} · Ebun Stocks`,
    `<p><a href="/">← All stocks</a></p><h1>${esc(opts.title)}</h1><p class="soft">${esc(opts.blurb)}</p>
<img class="card-img" src="${esc(opts.imagePath)}" alt="${esc(opts.title)}" width="1200" height="630">
${shareBar(page, `${opts.title} on Solana`, { still: email, plain: mail.plain }, opts.path === "/m" ? "/email/market" : opts.path.replace(/^\/l\?/, "/email/list?"))}
${picks(opts.stocks)}`,
    preview({ title: opts.title, description: `${opts.blurb} Data provided by CoinGecko.`, image, url: page }),
  );
}

/** The interactive chart for web pages, framed by other sites. Draws from /api/.../chart; hover shows the price at that time. */
export function embedPage(s: Stock, range: Range): string {
  const k = encodeURIComponent(s.symbol);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.name)} chart</title><style>
body{margin:0;background:#EEF1EA;color:#0F2A22;font:14px system-ui,sans-serif}.w{padding:12px 14px}h1{font-size:17px;margin:0}.p{font-size:26px;font-weight:800}
.u{color:#1F7A50;font-weight:700}.d{color:#C8372D;font-weight:700}.t a{margin-right:8px;color:#4a6359;text-decoration:none}.t a.on{color:#0F2A22;font-weight:800}
svg{width:100%;height:auto;display:block;touch-action:none}.f{font-size:11px;color:#4a6359}</style></head><body><div class="w">
<h1>${esc(s.name)} <span class="f">${esc(s.symbol.toUpperCase())}</span></h1><div><span class="p" id="p">${price(s.price)}</span> <span id="c"></span> <span class="f" id="when"></span></div>
<div class="t">${RANGES.map((r) => `<a href="?range=${r}" data-r="${r}" class="${r === range ? "on" : ""}">${r}</a>`).join("")}</div>
<svg id="g" viewBox="0 0 640 260"><text x="320" y="130" text-anchor="middle" fill="#4a6359">Loading…</text></svg>
<div class="f">Data provided by <a href="https://www.coingecko.com?utm_source=ebun&utm_medium=referral" target="_blank" rel="noopener">CoinGecko</a> · <a href="/s/${k}" target="_blank">Open dashboard</a></div></div>
<script>
const W=640,H=260,P={l:12,r:12,t:12,b:12};let pts=[];
const fmt=v=>'$'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:v>=1?2:6});
function draw(){const g=document.getElementById('g');if(pts.length<2){g.innerHTML='<text x="320" y="130" text-anchor="middle" fill="#4a6359">Chart not available</text>';return}
const lo=Math.min(...pts.map(p=>p.c)),hi=Math.max(...pts.map(p=>p.c)),sp=hi-lo||hi||1,t0=pts[0].t,t1=pts.at(-1).t;
const xy=pts.map(p=>[P.l+(p.t-t0)/(t1-t0||1)*(W-P.l-P.r),P.t+(1-(p.c-lo)/sp)*(H-P.t-P.b)]);
const chg=(pts.at(-1).c-pts[0].c)/pts[0].c*100,col=chg<0?'#C8372D':'#1F7A50',d=xy.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join(' ');
g.innerHTML='<path d="'+d+' L'+xy.at(-1)[0]+' '+(H-P.b)+' L'+xy[0][0]+' '+(H-P.b)+'Z" fill="'+col+'" fill-opacity=".12"/><path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="2.5" stroke-linejoin="round"/><line id="x" y1="0" y2="'+H+'" stroke="#0F2A22" stroke-opacity=".3" visibility="hidden"/><circle id="o" r="5" fill="'+col+'" visibility="hidden"/>';
show(pts.length-1);g.onpointermove=e=>{const r=g.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W;let b=0;xy.forEach((q,i)=>{if(Math.abs(q[0]-x)<Math.abs(xy[b][0]-x))b=i});show(b,true)};g.onpointerleave=()=>show(pts.length-1);
function show(i,hover){const q=xy[i],x=document.getElementById('x'),o=document.getElementById('o');x.setAttribute('x1',q[0]);x.setAttribute('x2',q[0]);o.setAttribute('cx',q[0]);o.setAttribute('cy',q[1]);x.setAttribute('visibility',hover?'visible':'hidden');o.setAttribute('visibility',hover?'visible':'hidden');
document.getElementById('p').textContent=fmt(pts[i].c);const c=(pts[i].c-pts[0].c)/pts[0].c*100;const e=document.getElementById('c');e.textContent=(c>0?'+':'')+c.toFixed(2)+'%';e.className=c<0?'d':'u';document.getElementById('when').textContent=new Date(pts[i].t*1000).toLocaleString()}}
async function load(r){const res=await fetch('/api/stocks/${k}/chart?range='+r);pts=res.ok?(await res.json()).points:[];draw();for(const a of document.querySelectorAll('.t a'))a.className=a.dataset.r===r?'on':''}
for(const a of document.querySelectorAll('.t a'))a.onclick=e=>{e.preventDefault();load(a.dataset.r)};load('${range}');
</script></body></html>`;
}

/** A page showing the email exactly as it will look, to copy from: a button, or select it with the mouse and press Ctrl+C. */
export function emailPreviewPage(o: { title: string; back: string; variants: { label: string; html: string }[]; plain: string }): string {
  const cards = o.variants
    .map((v, i) => `<h2>${esc(v.label)}</h2>
<div class="card" style="background:#fff"><div id="v${i}">${v.html}</div></div>
<p><button onclick="cpHtml(${esc(JSON.stringify(v.html))},${esc(JSON.stringify(o.plain))},this)">Copy this</button>
<button onclick="pick('v${i}',this)">Select it for me</button>
<button onclick="cp(${esc(JSON.stringify(v.html))},this)">Copy the HTML code</button></p>`)
    .join("");
  return shell(
    `Email: ${o.title}`,
    `<p><a href="${esc(o.back)}">← Back</a></p><h1>Email: ${esc(o.title)}</h1>
<ol class="soft"><li>Press <b>Copy this</b>, then paste into a new email (Ctrl+V).</li><li>If your browser blocks that, press <b>Select it for me</b>, then press Ctrl+C and paste into the email.</li><li>For newsletter tools that ask for HTML (Mailchimp, Substack), use <b>Copy the HTML code</b>.</li></ol>${cards}
<script>
function flash(b){const o=b.textContent;b.textContent='Copied';setTimeout(()=>b.textContent=o,1400)}
function cp(v,b){(navigator.clipboard?navigator.clipboard.writeText(v):Promise.reject()).then(()=>flash(b),()=>{const a=document.createElement('textarea');a.value=v;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();flash(b)})}
function cpHtml(html,plain,b){if(window.ClipboardItem&&navigator.clipboard&&navigator.clipboard.write){navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]).then(()=>flash(b),()=>pick(null,b,html))}else pick(null,b,html)}
function pick(id,b,html){let n=id&&document.getElementById(id);if(!n){n=document.createElement('div');n.innerHTML=html;n.style.position='fixed';n.style.left='-9999px';document.body.appendChild(n)}const r=document.createRange();r.selectNodeContents(n);const s=getSelection();s.removeAllRanges();s.addRange(r);if(!id){document.execCommand('copy');s.removeAllRanges();n.remove();flash(b)}else b.textContent='Selected: now press Ctrl+C'}
</script>`,
  );
}

/** "How Ebun uses CoinGecko": every endpoint, what it drives, and live request counts. `sources` are the usage of each running service. */
export function usagePage(sources: { name: string; usage: Usage | null }[]): string {
  const merged = new Map<string, { requests: number; failed: number }>();
  for (const s of sources) for (const e of s.usage?.endpoints ?? []) {
    const m = merged.get(e.endpoint) ?? { requests: 0, failed: 0 };
    merged.set(e.endpoint, { requests: m.requests + e.requests, failed: m.failed + e.failed });
  }
  const forPurpose = (match: string, exact?: boolean) => [...merged].filter(([k]) => (exact ? k === match : k.includes(match)));
  const rows = ENDPOINT_PURPOSE.map((p) => {
    const hits = forPurpose(p.match, p.exact);
    const n = hits.reduce((a, [, v]) => a + v.requests, 0), f = hits.reduce((a, [, v]) => a + v.failed, 0);
    return `<tr><td style="text-align:left">${esc(p.product)}</td><td style="text-align:left"><code>${esc(p.match)}</code></td><td class="take" style="color:var(--ink)">${esc(p.purpose)}</td><td>${n.toLocaleString()}</td><td>${f ? `<span class="down">${f}</span>` : "0"}</td></tr>`;
  }).join("");
  const total = [...merged.values()].reduce((a, v) => a + v.requests, 0);
  const since = sources.map((s) => s.usage?.since).filter(Boolean).sort()[0];
  const unreachable = sources.filter((s) => !s.usage).map((s) => s.name);
  return shell("How Ebun uses CoinGecko", `
<h1>How Ebun uses CoinGecko</h1>
<p class="soft">Every price, change, volume, liquidity figure, safety flag, chart and holder count in Ebun comes from the CoinGecko API. If CoinGecko has no value we say "not available". We never fill a gap with a guess.</p>
<div class="card"><div class="stats">
  <div><b>${total.toLocaleString()}</b><span class="small soft">requests${since ? ` since ${esc(new Date(since).toUTCString())}` : ""}</span></div>
  <div><b>${ENDPOINT_PURPOSE.length}</b><span class="small soft">CoinGecko endpoints</span></div>
  <div><b>2</b><span class="small soft">products: Pay and Stocks</span></div>
</div>${unreachable.length ? `<p class="small soft">Counts for ${esc(unreachable.join(", "))} could not be read just now.</p>` : ""}</div>
<table class="grid"><thead><tr><th>Product</th><th>Endpoint</th><th style="text-align:left">What it drives</th><th>Requests</th><th>Failed</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Using it carefully</h2>
<ul class="soft">
<li>Responses are cached: the stock list for 1 minute, the token-address map for 6 hours, price history for 5 minutes, holder and pool detail for 10 minutes, daily candles for 30 minutes, token safety for 10 minutes and exchange rates for 1 minute.</li>
<li>Many people asking at once share one request. If CoinGecko errors, the last good answer is served instead of an error.</li>
<li>Payment quotes always use a fresh price, and the swap is refused if it falls more than 3% short of CoinGecko's price.</li>
<li>Token safety fails closed: a token CoinGecko can't vouch for is not accepted for payment.</li>
</ul>
<p class="small soft">Counts are for this running server and reset when it restarts. Machine-readable: <a href="/api/usage">/api/usage</a>.</p>`);
}
