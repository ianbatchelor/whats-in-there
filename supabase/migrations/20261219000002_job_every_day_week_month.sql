-- Family jobs can also come round every day, week (Monday to Sunday) or month. Only the words a
-- job's repeat may hold change; nothing about who can see or change a job does.
alter table public.list_entries drop constraint if exists list_entries_repeat_word;
alter table public.list_entries
  add constraint list_entries_repeat_word
  check (repeat is null or repeat ~ '^(daily|weekly|monthly|spring|summer|autumn|winter|m([1-9]|1[0-2]))$');
