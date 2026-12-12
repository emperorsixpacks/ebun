-- A bill sent from inline mode lives in a message Telegram identifies by an inline message id, not chat + message id.
alter table bills add column inline_message_id text;
