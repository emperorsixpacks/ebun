-- A bill is now a set of slots: one amount owed by one person. Equal, custom and join-first splits all use them.
-- Slot status: open (nobody has it), pending (a payer is paying it now), paid, covered (the host's own share).
create table bill_slots (
  id serial primary key,
  bill_ref text not null references bills(ref),
  position int not null,
  label text not null default '',
  amount numeric(20,2) not null check (amount > 0),
  -- when set, only this person may pay the slot (join-first splits)
  user_id bigint references users(telegram_id),
  status text not null default 'open' check (status in ('open','pending','paid','covered')),
  claimed_at timestamptz
);
create index bill_slots_bill_idx on bill_slots (bill_ref);

-- People who tapped Join on a bill that is still collecting.
create table bill_members (
  bill_ref text not null references bills(ref),
  user_id bigint not null references users(telegram_id),
  joined_at timestamptz not null default now(),
  primary key (bill_ref, user_id)
);

alter table bills add column mode text not null default 'equal' check (mode in ('equal','custom','join'));
alter table bills drop constraint bills_status_check;
alter table bills add constraint bills_status_check check (status in ('collecting','open','paid','cancelled'));

alter table quotes add column slot_id int references bill_slots(id);
drop index quotes_one_confirmed_per_payer;
-- A slot can only ever be paid once.
create unique index quotes_one_confirmed_per_slot on quotes (slot_id) where status = 'confirmed';

-- Bills made before slots existed: one slot per old share, then attach their confirmed payments in order.
insert into bill_slots (bill_ref, position, amount)
  select b.ref, g, ceil(b.amount / b.shares * 100) / 100 from bills b cross join lateral generate_series(1, b.shares) g;
with cq as (select id, bill_ref, row_number() over (partition by bill_ref order by created_at) rn from quotes where status = 'confirmed'),
     pairing as (select cq.id qid, s.id sid from cq join bill_slots s on s.bill_ref = cq.bill_ref and s.position = cq.rn)
update quotes set slot_id = p.sid from pairing p where quotes.id = p.qid;
update bill_slots set status = 'paid' where id in (select slot_id from quotes where slot_id is not null and status = 'confirmed');
