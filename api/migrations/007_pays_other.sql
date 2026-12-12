-- A bill can pay out to a wallet that isn't the creator's: a friend organising a split, or a shop's own wallet.
alter table bills add column pays_other boolean not null default false;
