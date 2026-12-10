create table users (
  telegram_id bigint primary key,
  username text,
  first_name text,
  created_at timestamptz not null default now()
);

create table bills (
  ref text primary key,
  creator_id bigint not null references users(telegram_id),
  amount numeric(20,2) not null check (amount > 0),
  currency text not null check (currency in ('NGN','EUR','GBP','CAD','AUD','MYR','PHP')),
  note text not null default '',
  merchant_wallet text,
  status text not null default 'open' check (status in ('open','paid','cancelled')),
  paid_signature text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index bills_creator_idx on bills (creator_id);

-- One-time links that sign a user into the web app when Telegram's Mini App can't be used.
create table auth_links (
  token_hash text primary key,
  telegram_id bigint not null references users(telegram_id),
  expires_at timestamptz not null,
  used_at timestamptz
);
