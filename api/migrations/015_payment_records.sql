-- What a payer paid with, kept on the payment itself so it can be listed and searched later.
alter table quotes add column if not exists input_symbol text;
alter table quotes add column if not exists input_decimals int;
alter table quotes add column if not exists confirmed_at timestamptz;
create index if not exists quotes_confirmed_idx on quotes (confirmed_at desc) where status = 'confirmed';
