-- "Only me": a place hidden from everyone else at home.
\set ON_ERROR_STOP 1
\set ann '''f9f9f9f9-0000-0000-0000-0000000000f1'''
\set bob '''f9f9f9f9-0000-0000-0000-0000000000f2'''
\set gus '''f9f9f9f9-0000-0000-0000-0000000000f3'''

reset role;
insert into auth.users (id, email) values (:ann, 'ann.private@example.com'), (:bob, 'bob.private@example.com'), (:gus, 'gus.private@example.com');

set role authenticated;
select tests.login(:ann);
insert into tests.vars values ('om_h', public.create_household('Private Home')::text);
reset role;
insert into public.household_members (household_id, user_id, role) values
  ((select v::uuid from tests.vars where k = 'om_h'), :bob, 'member'),
  ((select v::uuid from tests.vars where k = 'om_h'), :gus, 'family');
set role authenticated;
select tests.login(:ann);
insert into public.storage_locations (household_id, name, type) values
  ((select v::uuid from tests.vars where k = 'om_h'), 'Ann drawer', 'desk'),
  ((select v::uuid from tests.vars where k = 'om_h'), 'Shared fridge', 'fridge');
insert into public.storage_locations (household_id, name, type, parent_id) values
  ((select v::uuid from tests.vars where k = 'om_h'), 'Ann tin', 'box', (select id from public.storage_locations where name = 'Ann drawer'));
insert into tests.vars select 'om_diary', (public.add_stock((select id from public.storage_locations where name = 'Ann drawer'), 'Diary', 1)).id::text;
insert into tests.vars select 'om_ring', (public.add_stock((select id from public.storage_locations where name = 'Ann tin'), 'Ring', 1)).id::text;
insert into tests.vars select 'om_milk', (public.add_stock((select id from public.storage_locations where name = 'Shared fridge'), 'Milk', 1)).id::text;
insert into tests.vars select 'om_drawer', id::text from public.storage_locations where name = 'Ann drawer';
insert into tests.vars select 'om_tin', id::text from public.storage_locations where name = 'Ann tin';

-- Only the owner can make a place private.
select tests.fails($$select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), true)$$, 'not_yours', 'an everyone''s place can''t be hidden');
select public.set_place_owner((select v::uuid from tests.vars where k = 'om_drawer'), :ann);
select tests.login(:bob);
select tests.fails($$select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), true)$$, 'not_yours', 'Bob can''t hide Ann''s place');
select tests.login(:ann);
select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), true);

-- Ann still sees everything.
select tests.ok((select count(*) = 3 from public.storage_locations where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Ann sees all her places');
select tests.ok((select count(*) = 3 from public.stock_items where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Ann sees all her things');

-- Bob sees only the shared fridge, and can't act on Ann's things.
select tests.login(:bob);
select tests.ok((select array_agg(name order by name) = array['Shared fridge'] from public.storage_locations where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Bob doesn''t see the drawer or the tin in it');
select tests.ok((select array_agg(product_name) = array['Milk'] from public.stock_items where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Bob doesn''t see the diary or the ring');
select tests.ok((select count(*) = 1 from public.stock_movements where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Bob sees only the milk''s history');
select tests.ok(not public.can_use_place((select v::uuid from tests.vars where k = 'om_tin')), 'a box follows its private place');
select tests.fails($$select public.remove_stock((select v::uuid from tests.vars where k = 'om_diary'), 1)$$, 'not_found', 'Bob can''t use up the diary');
select tests.fails($$select public.add_stock((select v::uuid from tests.vars where k = 'om_drawer'), 'Sneaky', 1)$$, 'not_found', 'Bob can''t add to the drawer');
select tests.fails($$select public.make_place_link((select v::uuid from tests.vars where k = 'om_drawer'))$$, 'not_found', 'Bob can''t share the drawer');
select tests.fails($$select public.set_place_owner((select v::uuid from tests.vars where k = 'om_drawer'), null)$$, 'not_found', 'Bob can''t change whose it is');
update public.storage_locations set name = 'Mine now' where id = (select v::uuid from tests.vars where k = 'om_drawer');
reset role;
select tests.ok((select name = 'Ann drawer' from public.storage_locations where id = (select v::uuid from tests.vars where k = 'om_drawer')), 'Bob can''t rename it');
select tests.ok((select array_agg(user_id) = array[:ann::uuid] from public.place_users((select v::uuid from tests.vars where k = 'om_drawer'))), 'only Ann hears about the drawer');
select tests.ok((select count(*) = 2 from public.place_users((select id from public.storage_locations where name = 'Shared fridge'))), 'both hear about the fridge');

-- Family (presents only) still see no places at all.
set role authenticated;
select tests.login(:gus);
select tests.ok((select count(*) = 0 from public.storage_locations where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'family see no places');

-- Showing it again, or giving it to everyone, makes it visible.
select tests.login(:ann);
select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), false);
select tests.login(:bob);
select tests.ok((select count(*) = 3 from public.stock_items where household_id = (select v::uuid from tests.vars where k = 'om_h')), 'Bob sees it once it''s shown again');
select tests.login(:ann);
select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), true);
select public.set_place_owner((select v::uuid from tests.vars where k = 'om_drawer'), null);
reset role;
select tests.ok((select not only_owner from public.storage_locations where id = (select v::uuid from tests.vars where k = 'om_drawer')), 'giving it to everyone shows it');

-- When Ann leaves, a private place goes with her: removed from the home, still hidden.
set role authenticated;
select tests.login(:ann);
select public.set_place_owner((select v::uuid from tests.vars where k = 'om_drawer'), :ann);
select public.set_place_private((select v::uuid from tests.vars where k = 'om_drawer'), true);
reset role;
delete from public.household_members where user_id = :ann and household_id = (select v::uuid from tests.vars where k = 'om_h');
select tests.ok((select archived_at is not null and only_owner from public.storage_locations where id = (select v::uuid from tests.vars where k = 'om_drawer')), 'Ann''s private drawer is removed and stays hidden');
set role authenticated;
select tests.login(:bob);
select tests.ok((select count(*) = 0 from public.stock_items where product_name in ('Diary', 'Ring')), 'Bob still can''t see what was in it');
reset role;
