-- A share can be reserved for a tagged person. By Telegram id when we know it, otherwise by @username.
alter table bill_slots add column username text;
