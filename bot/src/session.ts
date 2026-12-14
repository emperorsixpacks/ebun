import { db } from "@ebun/api";

/** One side of one exchange. Only plain text is kept: no tool traces, so a session stays small and holds nothing sensitive. */
export interface Turn { role: "user" | "assistant"; content: string }

/** How long a conversation stays open without a message, and how much of it the agent sees. */
export const SESSION_MINUTES = 30;
export const MAX_TURNS = 12;
const MAX_CHARS = 1200;

/** Add an exchange and keep only the latest turns, each cut to a sensible length. Pure, so it can be tested. */
export function addExchange(turns: Turn[], user: string, assistant: string): Turn[] {
  const cut = (s: string) => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS)}…` : s);
  return [...turns, { role: "user" as const, content: cut(user) }, { role: "assistant" as const, content: cut(assistant) }].slice(-MAX_TURNS);
}

/** The person's open conversation, or nothing if it has gone quiet. Any failure just means no memory this time. */
export async function loadSession(userId: number): Promise<Turn[]> {
  try {
    const r = await db().query<{ turns: Turn[] }>(`select turns from chat_sessions where user_id = $1 and updated_at > now() - make_interval(mins => $2)`, [userId, SESSION_MINUTES]);
    return Array.isArray(r.rows[0]?.turns) ? r.rows[0]!.turns.filter((t) => (t.role === "user" || t.role === "assistant") && typeof t.content === "string") : [];
  } catch (e) { console.error("session not loaded:", e instanceof Error ? e.message : e); return []; }
}

export async function saveExchange(userId: number, before: Turn[], user: string, assistant: string): Promise<void> {
  try {
    await db().query(
      `insert into chat_sessions (user_id, turns, updated_at) values ($1, $2::jsonb, now())
       on conflict (user_id) do update set turns = excluded.turns, updated_at = now()`,
      [userId, JSON.stringify(addExchange(before, user, assistant))],
    );
  } catch (e) { console.error("session not saved:", e instanceof Error ? e.message : e); }
}
