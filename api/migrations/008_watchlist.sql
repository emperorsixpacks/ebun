-- Stocks a person is tracking, and the weekly recap preferences.
create table watchlist (
  user_id bigint not null references users(telegram_id) on delete cascade,
  symbol text not null,
  added_at timestamptz not null default now(),
  primary key (user_id, symbol)
);
alter table users add column recap_off boolean not null default false;
alter table users add column recap_sent_at timestamptz;
