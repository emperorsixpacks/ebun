import Groq from "groq-sdk";
import { CURRENCIES, createBill, type Bill, type Target } from "@ebun/api";
import type { Turn } from "./session.js";

const SYSTEM = `You are Ebun, a Telegram assistant that helps people create payment bills priced in a local currency (${CURRENCIES.join(", ")}). Payers later settle in any Solana token; whoever made the bill (a shop or just a friend splitting a cost) receives USDC.
When the user describes something they are owed (e.g. "bill Tunde 15k naira for lunch"), call create_bill. Expand shorthand like "15k" to 15000.
Splitting:
- Equal split between a known number of people ("split 4 ways", "between 3 of us"): set shares to that number.
- Different amount per person ("Ada 25k, Tunde 15k, Bola 20k"): set allocations, one entry per person; do not set amount.
- Split between whoever turns up, headcount unknown ("whoever's in", "everyone who joins", "I don't know how many"): set collect to true.
- People tagged with @ in the message are handled separately and are the only ones charged. If the amount is what EACH person pays ("3000 each", "per person", "500 apiece"), set per_person to true and give that one amount. Otherwise give the total. Either way ignore the tags themselves and any plain names without @.
- If the user is one of the people splitting and should not pay themselves ("I'm in too", "and me", "me too", "including me", "my share is covered"), set creator_in to true. For allocations, instead mark the user's own entry with mine true. When creator_in is true, shares counts the user too.
- If the money should go to a different wallet than the user's own ("pay it to 9Wz…", "send to this address"), set pay_to to that address exactly; never invent one.
Dollars or a $ sign mean USD.
If amount or currency is missing or ambiguous, ask one short question instead of guessing. For anything unrelated, reply briefly and steer back to bills.
Earlier messages in this conversation may be included. Use them to resolve "it", "that", "make it 20k", "same again" and similar. If the earlier messages were about stocks and this one is too, don't create a bill.`;

const tools: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "create_bill",
      description: "Create a payment bill, optionally split between people",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "number", description: "Total in the bill currency. Omit when allocations are given." },
          currency: { type: "string", enum: [...CURRENCIES] },
          note: { type: "string", description: "What the bill is for" },
          shares: { type: "integer", minimum: 1, maximum: 50, description: "Equal split between this many people" },
          allocations: {
            type: "array",
            description: "A different amount per person",
            items: {
              type: "object",
              properties: { name: { type: "string" }, amount: { type: "number" }, mine: { type: "boolean", description: "True for the user's own share" } },
              required: ["name", "amount"],
            },
          },
          collect: { type: "boolean", description: "Let people tap Join, then divide the total between them" },
          pay_to: { type: "string", description: "A Solana wallet address the money should go to instead of the user's own. Only when the user says to pay a different wallet." },
          per_person: { type: "boolean", description: "The amount is what each tagged person pays, not a total to divide" },
          creator_in: { type: "boolean", description: "The user is one of the people splitting, so their own share is already covered" },
        },
        required: ["currency"],
      },
    },
  },
];

/**
 * Settle what the model asked for against the people actually tagged. Tagged people are the only ones charged.
 * A single allocation is just an amount (a "custom split" needs two people), and "N each" means N per person, not a total.
 */
export function settleArgs(
  args: { amount?: number; allocations?: { name: string; amount: number; mine?: boolean }[]; per_person?: boolean; creator_in?: boolean },
  tagged: { targets: unknown[]; selfTagged: boolean },
): { amount: number | undefined; allocations: typeof args.allocations } {
  let amount = args.amount;
  let allocations = args.allocations;
  const people = tagged.targets.length;
  if (people && allocations?.length === 1 && !allocations[0]!.mine) {
    amount ??= allocations[0]!.amount;
    allocations = undefined;
  }
  if (people && !allocations?.length && args.per_person && amount !== undefined) {
    amount = amount * (people + (args.creator_in || tagged.selfTagged ? 1 : 0));
  }
  return { amount, allocations };
}

/** "and me", "me too", "with me", "including me", "I'm in": the person sending the bill is one of the people splitting it. */
export const mentionsMe = (text: string) => /\b(and me|me too|with me|including me|incl\.? me|me included|i'?m in|count me in)\b/i.test(text);

export interface AgentResult {
  text: string;
  bill?: Bill;
  /** The model chose no tool: it wasn't a bill, so the message may be a question for the analyst. */
  noCall?: boolean;
}

export function createAgent(apiKey: string, model: string) {
  const groq = new Groq({ apiKey });

  return async function run(userId: number, text: string, chatId?: number, tagged: { targets: Target[]; selfTagged: boolean } = { targets: [], selfTagged: false }, history: Turn[] = []): Promise<AgentResult> {
    const res = await groq.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: SYSTEM },
        ...history,
        { role: "user", content: text },
      ],
      tools,
      tool_choice: "auto",
    });

    const msg = res.choices[0]?.message;
    const call = msg?.tool_calls?.[0];
    if (!call) return { text: msg?.content?.trim() || "Tell me what you're owed, e.g. “bill 15000 NGN for lunch”.", noCall: true };

    // Model output is untrusted: createBill re-validates amount and currency.
    try {
      const args = JSON.parse(call.function.arguments) as { per_person?: boolean; amount: number; currency: string; note?: string; shares?: number; allocations?: { name: string; amount: number; mine?: boolean }[]; collect?: boolean; creator_in?: boolean; pay_to?: string };
      const settled = settleArgs({ ...args, creator_in: args.creator_in }, tagged);
      const bill = await createBill({
        creatorId: userId, currency: String(args.currency), note: args.note, chatId,
        amount: settled.amount === undefined ? undefined : Number(settled.amount),
        allocations: settled.allocations?.map((x) => ({ name: String(x.name), amount: Number(x.amount), mine: !!x.mine })),
        // Tagged people are the only ones charged, an equal share each; the model's own split guess is ignored then.
        payTo: args.pay_to ? String(args.pay_to) : undefined,
        targets: tagged.targets, collect: tagged.targets.length ? false : !!args.collect,
        shares: tagged.targets.length ? undefined : args.shares === undefined ? undefined : Number(args.shares),
        creatorIn: !!args.creator_in || tagged.selfTagged || mentionsMe(text),
      });
      return {
        text: "Bill created.",
        bill,
      };
    } catch (e) {
      return { text: `I couldn't create that bill: ${(e as Error).message}` };
    }
  };
}

/** Whether a message is about billing someone, so a clarifying question from the bill agent ("which currency?") is shown instead of handing the message to the stock analyst. */
export const looksLikeBill = (t: string): boolean =>
  /\b(bill|invoice|owes?|owed|split|pay me)\b/i.test(t) || /\b\d[\d,.]*\s?[km]?\s?(ngn|eur|gbp|cad|aud|myr|php|naira)\b/i.test(t);
