import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey, Transaction } from "@solana/web3.js";
import { buildTestTx, toBytes } from "./tx";

/**
 * Test 2: Phantom universal links (https://docs.phantom.com/phantom-deeplinks).
 * The user leaves Telegram for Phantom and comes back through `redirect_link`.
 * State must survive that round trip, so it lives in localStorage.
 */
const KEY = "ebun.phantom";
interface State { secret: string; phantomPk?: string; session?: string; wallet?: string }
const load = (): State | null => JSON.parse(localStorage.getItem(KEY) ?? "null");
const save = (s: State) => localStorage.setItem(KEY, JSON.stringify(s));

const redirect = (stage: string) => `${location.origin}/?test&stage=${stage}`;
const open = (url: string) => { location.href = url; };

export function startConnect() {
  const kp = nacl.box.keyPair();
  save({ secret: bs58.encode(kp.secretKey) });
  const q = new URLSearchParams({
    app_url: location.origin,
    dapp_encryption_public_key: bs58.encode(kp.publicKey),
    redirect_link: redirect("connect"),
    cluster: "devnet",
  });
  open(`https://phantom.app/ul/v1/connect?${q}`);
}

export async function startSign() {
  const s = load();
  if (!s?.session || !s.phantomPk || !s.wallet) throw new Error("Connect with Phantom first");
  const shared = nacl.box.before(bs58.decode(s.phantomPk), bs58.decode(s.secret));
  const tx = await buildTestTx(new PublicKey(s.wallet));
  const nonce = nacl.randomBytes(24);
  const payload = nacl.box.after(new TextEncoder().encode(JSON.stringify({ transaction: bs58.encode(await toBytes(tx)), session: s.session })), nonce, shared);
  const q = new URLSearchParams({
    dapp_encryption_public_key: bs58.encode(nacl.box.keyPair.fromSecretKey(bs58.decode(s.secret)).publicKey),
    nonce: bs58.encode(nonce),
    redirect_link: redirect("sign"),
    payload: bs58.encode(payload),
  });
  open(`https://phantom.app/ul/v1/signTransaction?${q}`);
}

/** Call on page load. Returns a result message if we were just redirected back from Phantom. */
export function handleRedirect(): string | null {
  const p = new URLSearchParams(location.search);
  const stage = p.get("stage");
  if (!stage) return null;
  history.replaceState(null, "", `${location.pathname}?test`);
  if (p.get("errorCode")) throw new Error(`Phantom: ${p.get("errorMessage") ?? p.get("errorCode")}`);

  const s = load();
  if (!s) throw new Error("Came back from Phantom but lost our session state (different browser context?)");
  const data = p.get("data"), nonce = p.get("nonce");
  if (!data || !nonce) throw new Error("Redirect had no payload");

  if (stage === "connect") {
    const phantomPk = p.get("phantom_encryption_public_key");
    if (!phantomPk) throw new Error("Redirect had no Phantom key");
    const shared = nacl.box.before(bs58.decode(phantomPk), bs58.decode(s.secret));
    const plain = nacl.box.open.after(bs58.decode(data), bs58.decode(nonce), shared);
    if (!plain) throw new Error("Could not decrypt Phantom response");
    const r = JSON.parse(new TextDecoder().decode(plain)) as { public_key: string; session: string };
    save({ ...s, phantomPk, session: r.session, wallet: r.public_key });
    return `connected ${r.public_key} via deep link`;
  }

  const shared = nacl.box.before(bs58.decode(s.phantomPk!), bs58.decode(s.secret));
  const plain = nacl.box.open.after(bs58.decode(data), bs58.decode(nonce), shared);
  if (!plain) throw new Error("Could not decrypt Phantom response");
  const { transaction } = JSON.parse(new TextDecoder().decode(plain)) as { transaction: string };
  const signed = Transaction.from(bs58.decode(transaction));
  return `signed via deep link (${signed.signatures.filter((x) => x.signature).length} signature)`;
}

export const phantomConnected = () => !!load()?.session;
