-- Slides the demo household's dates forward once a night (03:00 UTC: 3 am in winter, 4 am in summer).
-- Run once in the SQL editor after migration 20261212000007_demo_fresh.sql. Running it again replaces
-- the job rather than adding a second one.
select cron.schedule('slide-demo-dates', '0 3 * * *', $$select public.slide_demo_dates()$$);
