-- The demo household's dates slide forward each night; nobody else's do.
\set ON_ERROR_STOP 1
\set sam  '''f7f7f7f7-0000-0000-0000-0000000000d1'''
\set real '''f7f7f7f7-0000-0000-0000-0000000000d2'''

reset role;
insert into auth.users (id, email) values (:sam, 'sam.demo@example.com'), (:real, 'real.person@example.com');

set role authenticated;
select tests.login(:sam);
insert into tests.vars values ('dm_h', public.create_household('Demo House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'dm_h'), 'Demo fridge', 'fridge');
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'dm_h'), 'Demo books', 'bookshelf');
insert into tests.vars select 'dm_cheese', (public.add_stock((select id from public.storage_locations where name = 'Demo fridge'), 'Demo cheddar', 1)).id::text;
insert into tests.vars select 'dm_book', (public.add_stock((select id from public.storage_locations where name = 'Demo books'), 'Demo novel', 1)).id::text;
insert into public.shopping_items (household_id, name) values ((select v::uuid from tests.vars where k = 'dm_h'), 'Demo bread');
select tests.login(:real);
insert into tests.vars values ('rl_h', public.create_household('Real House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'rl_h'), 'Real fridge', 'fridge');
insert into tests.vars select 'rl_cheese', (public.add_stock((select id from public.storage_locations where name = 'Real fridge'), 'Real cheddar', 1)).id::text;

-- Set the scene as if the demo was filled in 10 days ago.
reset role;
update public.stock_items set best_before_date = current_date - 4, added_at = now() - interval '12 days'
  where id in ((select v::uuid from tests.vars where k = 'dm_cheese'), (select v::uuid from tests.vars where k = 'rl_cheese'));
update public.stock_items set lent_on = current_date - 3, lent_to = 'Jo',
  details = jsonb_build_object('started_on', to_char(current_date - 20, 'YYYY-MM-DD'), 'finished_on', to_char(current_date - 2, 'YYYY-MM-DD'))
  where id = (select v::uuid from tests.vars where k = 'dm_book');
update public.stock_movements set created_at = now() - interval '12 days' where household_id = (select v::uuid from tests.vars where k = 'dm_h');
update public.shopping_items set added_at = now() - interval '11 days' where household_id = (select v::uuid from tests.vars where k = 'dm_h');
insert into public.demo_households (household_id, last_slid) values ((select v::uuid from tests.vars where k = 'dm_h'), current_date - 10);

-- Nobody but the database can slide dates or see which households are demos.
set role authenticated;
select tests.login(:real);
select tests.fails('select public.slide_demo_dates()', 'permission denied', 'people can''t slide dates');
select tests.fails('select * from public.demo_households', 'permission denied', 'people can''t read the demo list');

reset role;
select tests.ok(public.slide_demo_dates() = 1, 'one demo household slid');
select tests.ok((select best_before_date = current_date + 6 from public.stock_items where id = (select v::uuid from tests.vars where k = 'dm_cheese')), 'demo cheddar moves on 10 days');
select tests.ok((select added_at between now() - interval '2 days 1 minute' and now() - interval '1 day 23 hours' from public.stock_items where id = (select v::uuid from tests.vars where k = 'dm_cheese')), 'added 2 days ago again');
select tests.ok((select lent_on = current_date and details->>'started_on' = to_char(current_date - 10, 'YYYY-MM-DD')
                        and details->>'finished_on' = to_char(current_date, 'YYYY-MM-DD')
                 from public.stock_items where id = (select v::uuid from tests.vars where k = 'dm_book')), 'past dates move but never past today');
select tests.ok((select bool_and(created_at <= now() and created_at > now() - interval '3 days') from public.stock_movements where household_id = (select v::uuid from tests.vars where k = 'dm_h')), 'activity moves, never into the future');
select tests.ok((select added_at between now() - interval '1 day 1 minute' and now() - interval '23 hours' from public.shopping_items where household_id = (select v::uuid from tests.vars where k = 'dm_h')), 'shopping list moves too');
select tests.ok((select best_before_date = current_date - 4 from public.stock_items where id = (select v::uuid from tests.vars where k = 'rl_cheese')), 'a real household is untouched');
select tests.ok((select last_slid = current_date from public.demo_households), 'remembers today');
select tests.ok(public.slide_demo_dates() = 0, 'a second run the same day does nothing');
select tests.ok((select bool_and(tgenabled = 'O') from pg_trigger where tgname in ('shopping_items_stamp', 'lists_stamp', 'list_entries_stamp')), 'stamp triggers are back on');

-- Shopping still stamps its own times afterwards.
set role authenticated;
select tests.login(:real);
insert into public.shopping_items (household_id, name) values ((select v::uuid from tests.vars where k = 'rl_h'), 'Real milk');
select tests.ok((select added_at > now() - interval '1 minute' and added_by = :real from public.shopping_items where name = 'Real milk'), 'new shopping is stamped as before');
reset role;
