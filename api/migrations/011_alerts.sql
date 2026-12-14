-- Alerts when a watched stock trips a signal. One row per person, stock, kind of signal and day, so nobody hears the same thing twice in a day.
alter table users add column alerts_off boolean not null default false;
create table alerts_sent (
  user_id bigint not null references users(telegram_id) on delete cascade,
  symbol text not null,
  kind text not null,
  day date not null default current_date,
  sent_at timestamptz not null default now(),
  primary key (user_id, symbol, kind, day)
);
