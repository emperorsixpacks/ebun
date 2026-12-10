import Groq from "groq-sdk";
import { CURRENCIES, createBill } from "@ebun/api";

const SYSTEM = `You are Ebun, a Telegram assistant that helps people create payment bills priced in a local currency (${CURRENCIES.join(", ")}). Payers later settle in any Solana token; the merchant receives USDC.
When the user describes something they are owed (e.g. "bill Tunde 15k naira for lunch"), call create_bill. Expand shorthand like "15k" to 15000. If amount or currency is missing or ambiguous, ask one short question instead of guessing. For anything unrelated, reply briefly and steer back to bills.`;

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
        },
        required: ["amount", "currency"],
      },
    },
  },
];

export interface AgentResult {
  text: string;
  billRef?: string;
}

export function createAgent(apiKey: string, model: string) {
  const groq = new Groq({ apiKey });

  return async function run(userId: number, text: string): Promise<AgentResult> {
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
      const args = JSON.parse(call.function.arguments) as { amount: number; currency: string; note?: string };
      const bill = await createBill({ creatorId: userId, amount: Number(args.amount), currency: String(args.currency), note: args.note });
      return {
        text: `Bill created: ${bill.amount.toLocaleString()} ${bill.currency}${bill.note ? ` — ${bill.note}` : ""}`,
        billRef: bill.ref,
      };
    } catch (e) {
      return { text: `I couldn't create that bill: ${(e as Error).message}` };
    }
  };
}
