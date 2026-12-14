-- Bills may be priced in US dollars too.
alter table bills drop constraint if exists bills_currency_check;
alter table bills add constraint bills_currency_check check (currency in ('NGN','EUR','GBP','CAD','AUD','MYR','PHP','USD'));
