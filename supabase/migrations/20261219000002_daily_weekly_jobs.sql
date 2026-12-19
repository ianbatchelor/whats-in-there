-- Jobs can also come round every day, week or month, as well as every season or a month of the year.
-- Only the allowed words change; everything else about repeating jobs works as before.
alter table public.list_entries drop constraint if exists list_entries_repeat_word;
alter table public.list_entries add constraint list_entries_repeat_word
  check (repeat is null or repeat ~ '^(daily|weekly|monthly|spring|summer|autumn|winter|m([1-9]|1[0-2]))$');
