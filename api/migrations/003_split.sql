-- Split bills: one bill, several equal shares, each paid by a different person straight to the merchant.
alter table bills add column shares int not null default 1 check (shares between 1 and 50);
-- Where the "x of y paid" card lives in a group chat, so we can edit it as people pay.
alter table bills add column chat_id bigint;
alter table bills add column message_id bigint;

-- Previously one confirmed quote closed the bill. Now each person can pay their share once.
drop index quotes_one_confirmed_per_bill;
create unique index quotes_one_confirmed_per_payer on quotes (bill_ref, payer_id) where status = 'confirmed';
