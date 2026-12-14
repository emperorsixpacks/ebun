-- A bill's Pay button is good for 30 minutes from when it opens for payment.
-- Null means it never expires (bills made before this existed, and splits still collecting people).
alter table bills add column if not exists expires_at timestamptz;
alter table bills add column if not exists expiry_shown boolean not null default false;
