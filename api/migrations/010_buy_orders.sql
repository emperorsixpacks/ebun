-- Buying a tokenized stock with any token: one row per quote, like `quotes` but the stock lands in the buyer's own wallet.
create table buy_orders (
  id text primary key,
  user_id bigint not null references users(telegram_id),
  symbol text not null,
  stock_mint text not null,
  wallet text not null,
  input_mint text not null,
  in_amount numeric(40,0) not null,
  usd_amount numeric(12,2) not null,
  expect_out numeric(40,0) not null,
  min_out numeric(40,0) not null,
  message_b64 text not null,
  expires_at timestamptz not null,
  signature text,
  status text not null default 'issued' check (status in ('issued','submitted','confirmed','failed')),
  created_at timestamptz not null default now()
);
create index buy_orders_user_idx on buy_orders (user_id, created_at desc);
-- When the person accepted the tokenized-stocks notice. Quotes are refused until then.
alter table users add column buy_ack_at timestamptz;
