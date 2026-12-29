-- Reminders for things lent out a long time.
\set ON_ERROR_STOP 1
\set ian   '''f4f4f4f4-0000-0000-0000-0000000000a1'''
\set shel  '''f4f4f4f4-0000-0000-0000-0000000000a2'''
-- 10 am in London on a winter's day, and 7 am (too early).
\set at10  '''2027-03-15 10:00:00+00'''
\set at7   '''2027-03-15 07:00:00+00'''

reset role;
insert into auth.users (id, email) values (:ian, 'lendr1@example.com'), (:shel, 'lendr2@example.com');

set role authenticated;
select tests.login(:ian);
insert into tests.vars values ('lr', public.create_household('Lend House')::text);
insert into tests.vars select 'lr_inv', token from public.create_invitation((select v::uuid from tests.vars where k = 'lr'));
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'lr'), 'Shed', 'shed');
insert into tests.vars select 'lr_shed', id::text from public.storage_locations where name = 'Shed' and household_id = (select v::uuid from tests.vars where k = 'lr');
select public.add_stock((select v::uuid from tests.vars where k = 'lr_shed'), 'Drill', 1);
select public.add_stock((select v::uuid from tests.vars where k = 'lr_shed'), 'Ladder', 1);
select public.add_stock((select v::uuid from tests.vars where k = 'lr_shed'), 'Tent', 1);
select public.add_stock((select v::uuid from tests.vars where k = 'lr_shed'), 'Saw', 1);
select tests.login(:shel);
select public.accept_invitation((select v from tests.vars where k = 'lr_inv'));

select tests.login(:ian);   select public.register_push_device(repeat('a', 64));
select tests.login(:shel);  select public.register_push_device(repeat('b', 64));

-- Ian lends the drill and ladder, Shel lends the tent. The saw stays home.
select tests.login(:ian);
select public.lend_stock((select id from public.stock_items where product_name = 'Drill' and household_id = (select v::uuid from tests.vars where k = 'lr')), 'Carol Smith');
select public.lend_stock((select id from public.stock_items where product_name = 'Ladder' and household_id = (select v::uuid from tests.vars where k = 'lr')), 'Sam');
select tests.login(:shel);
select public.lend_stock((select id from public.stock_items where product_name = 'Tent' and household_id = (select v::uuid from tests.vars where k = 'lr')), 'Gus');

reset role;
-- Drill away since 1 January, ladder since 1 March, tent since 1 February.
update public.stock_items set lent_on = date '2027-01-01' where product_name = 'Drill' and household_id = (select v::uuid from tests.vars where k = 'lr');
update public.stock_items set lent_on = date '2027-03-01' where product_name = 'Ladder' and household_id = (select v::uuid from tests.vars where k = 'lr');
update public.stock_items set lent_on = date '2027-02-01' where product_name = 'Tent' and household_id = (select v::uuid from tests.vars where k = 'lr');

select tests.ok((select count(*) = 0 from public.lent_reminders_due(:at7)), 'nothing before 9 am');

select tests.ok((select total = 1 and items->0->>'name' = 'Drill' and items->0->>'to' = 'Carol Smith' and day = date '2027-03-15'
                 from public.lent_reminders_due(:at10) where recipient = :ian),
                'Ian hears about the drill (2 months away) but not the ladder (2 weeks)');
select tests.ok((select count(*) = 0 from public.lent_reminders_due(:at10) where recipient = :shel),
                'Shel''s tent has been away 6 weeks, under the 2 months she starts with');

-- Shel chooses a month.
set role authenticated;
select tests.login(:shel);
insert into public.notify_prefs (lent_after_months) values (1);
select tests.fails($$update public.notify_prefs set lent_after_months = 5$$, 'check', 'only the offered choices');
reset role;
select tests.ok((select items->0->>'name' = 'Tent' from public.lent_reminders_due(:at10) where recipient = :shel), 'a month is Shel''s choice');

-- Once sent, not again that month.
insert into public.lent_reminders_sent (user_id, item_id, day)
  select :ian, id, date '2027-03-15' from public.stock_items where product_name = 'Drill' and household_id = (select v::uuid from tests.vars where k = 'lr');
select tests.ok((select count(*) = 0 from public.lent_reminders_due(:at10) where recipient = :ian), 'one a day');
select tests.ok((select count(*) = 0 from public.lent_reminders_due('2027-04-10 10:00:00+01') where recipient = :ian), 'not again within the month');
select tests.ok((select count(*) = 1 from public.lent_reminders_due('2027-04-16 10:00:00+01') where recipient = :ian), 'again a month later');

-- Back home: no more.
set role authenticated;
select tests.login(:ian);
select public.lend_stock((select id from public.stock_items where product_name = 'Drill' and household_id = (select v::uuid from tests.vars where k = 'lr')), null);
reset role;
select tests.ok((select count(*) = 0 from public.lent_reminders_due('2027-04-16 10:00:00+01') where recipient = :ian), 'nothing once it''s back');

-- Never, and paused.
update public.notify_prefs set lent_after_months = 0 where user_id = :shel;
select tests.ok((select count(*) = 0 from public.lent_reminders_due(:at10) where recipient = :shel), 'never means never');

-- Not for the app.
set role authenticated;
select tests.login(:ian);
select tests.fails($$select * from public.lent_reminders_due()$$, 'permission', 'the app can''t ask for these');
select tests.fails($$select * from public.lent_reminders_sent$$, 'permission', 'or see what was sent');
reset role;
