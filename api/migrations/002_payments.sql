-- Where a merchant receives USDC. Copied onto each bill when it is created.
alter table users add column payout_wallet text;

-- One row per quote we issue to a payer. We keep the exact unsigned message so we can
-- later check that what the wallet signed is what we issued.
create table quotes (
  id text primary key,
  bill_ref text not null references bills(ref),
  payer_id bigint not null references users(telegram_id),
  payer_wallet text not null,
  input_mint text not null,
  in_amount numeric(40,0) not null,
  usdc_required numeric(20,0) not null,
  min_out numeric(20,0) not null,
  merchant_wallet text not null,
  message_b64 text not null,
  expires_at timestamptz not null,
  signature text,
  status text not null default 'issued' check (status in ('issued','submitted','confirmed','failed')),
  created_at timestamptz not null default now()
);
create index quotes_bill_idx on quotes (bill_ref);
-- A bill can only ever be settled once.
create unique index quotes_one_confirmed_per_bill on quotes (bill_ref) where status = 'confirmed';
