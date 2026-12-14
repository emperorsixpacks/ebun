-- When each person last got their weekly video, so a rerun of the job never sends twice.
alter table users add column video_sent_at timestamptz;
