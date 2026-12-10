import Groq from "groq-sdk";
import { CURRENCIES, createBill, type Bill } from "@ebun/api";

const SYSTEM = `You are Ebun, a Telegram assistant that helps people create payment bills priced in a local currency (${CURRENCIES.join(", ")}). Payers later settle in any Solana token; the merchant receives USDC.
When the user describes something they are owed (e.g. "bill Tunde 15k naira for lunch"), call create_bill. Expand shorthand like "15k" to 15000. If the bill is to be split between several people ("split 4 ways", "between 3 of us"), set shares to the number of people paying, counting the user if they are paying too; otherwise leave it out. If amount or currency is missing or ambiguous, ask one short question instead of guessing. For anything unrelated, reply briefly and steer back to bills.`;

const tools: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "create_bill",
      description: "Create a payment bill",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "number", description: "Amount in the bill currency" },
          currency: { type: "string", enum: [...CURRENCIES] },
          note: { type: "string", description: "What the bill is for" },
          shares: { type: "integer", minimum: 1, maximum: 50, description: "Number of equal shares when the bill is split between people. Omit for a single payer." },
        },
        required: ["amount", "currency"],
      },
    },
  },
];

export interface AgentResult {
  text: string;
  bill?: Bill;
}

export function createAgent(apiKey: string, model: string) {
  const groq = new Groq({ apiKey });

  return async function run(userId: number, text: string, chatId?: number): Promise<AgentResult> {
    const res = await groq.chat.completions.create({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: text },
      ],
      tools,
      tool_choice: "auto",
    });

    const msg = res.choices[0]?.message;
    const call = msg?.tool_calls?.[0];
    if (!call) return { text: msg?.content?.trim() || "Tell me what you're owed, e.g. “bill 15000 NGN for lunch”." };

    // Model output is untrusted: createBill re-validates amount and currency.
    try {
      const args = JSON.parse(call.function.arguments) as { amount: number; currency: string; note?: string; shares?: number };
      const bill = await createBill({ creatorId: userId, amount: Number(args.amount), currency: String(args.currency), note: args.note, shares: args.shares === undefined ? undefined : Number(args.shares), chatId });
      return {
        text: "Bill created.",
        bill,
      };
    } catch (e) {
      return { text: `I couldn't create that bill: ${(e as Error).message}` };
    }
  };
}
