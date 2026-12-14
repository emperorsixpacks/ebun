-- What the bot and a person said recently, so the agent can follow a conversation ("buy it", "what about gold?").
-- One row per person; old turns fall away on their own (see bot/src/session.ts).
create table chat_sessions (
  user_id bigint primary key references users(telegram_id) on delete cascade,
  turns jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
