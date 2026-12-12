-- "Threw it away": the last of something taken out as thrown away is marked discarded, with a
-- note on its history line; undo brings it back; ordinary take-outs are unchanged.
\set ON_ERROR_STOP 1
\set alice '''aaaaaaaa-0000-0000-0000-000000000001'''
\set bob   '''bbbbbbbb-0000-0000-0000-000000000002'''

set role authenticated;
select tests.login(:alice);
insert into tests.vars select 'binned', (public.add_stock((select v::uuid from tests.vars where k = 'garage'), 'Old sausages', 2)).id::text;

select public.remove_stock((select v::uuid from tests.vars where k = 'binned'), 1, null, true);
select tests.ok((select status from public.stock_items where id = (select v::uuid from tests.vars where k = 'binned')) = 'in_stock', 'throwing away some leaves the rest in stock');
select tests.ok((select notes from public.stock_movements where stock_item_id = (select v::uuid from tests.vars where k = 'binned') order by created_at desc, id limit 1) = 'thrown away', 'the history line says thrown away');

select public.remove_stock((select v::uuid from tests.vars where k = 'binned'), 1, null, true);
select tests.ok((select status from public.stock_items where id = (select v::uuid from tests.vars where k = 'binned')) = 'discarded', 'throwing away the last marks it discarded, not used up');

select public.undo_movement((select id from public.stock_movements where stock_item_id = (select v::uuid from tests.vars where k = 'binned') and action = 'remove' order by created_at desc limit 1));
select tests.ok((select status from public.stock_items where id = (select v::uuid from tests.vars where k = 'binned')) = 'in_stock', 'undo brings a thrown-away thing back');

insert into tests.vars select 'eaten', (public.add_stock((select v::uuid from tests.vars where k = 'garage'), 'Fish pie', 1)).id::text;
select public.remove_stock((select v::uuid from tests.vars where k = 'eaten'), 1);
select tests.ok((select status from public.stock_items where id = (select v::uuid from tests.vars where k = 'eaten')) = 'used_up', 'an ordinary take-out still marks it used up');
select tests.ok((select notes from public.stock_movements where stock_item_id = (select v::uuid from tests.vars where k = 'eaten') and action = 'remove') is null, 'and leaves no note');

select tests.login(:bob);
select tests.fails($$select public.remove_stock((select v::uuid from tests.vars where k = 'eaten'), 1, null, true)$$, 'not_found', 'another household cannot throw your things away');
