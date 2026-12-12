-- Book details on things, and the date something was lent.
\set ON_ERROR_STOP 1
\set rea '''a1a1a1a1-0000-0000-0000-0000000000e1'''
\set oth '''b2b2b2b2-0000-0000-0000-0000000000e2'''

reset role;
insert into auth.users (id, email) values (:rea, 'reader@example.com'), (:oth, 'other@example.com');

set role authenticated;
select tests.login(:rea);
insert into tests.vars values ('rh', public.create_household('Reader House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'rh'), 'Reader Shelf', 'bookshelf');
insert into tests.vars select 'r_shelf', id::text from public.storage_locations where name = 'Reader Shelf';
insert into tests.vars select 'r_book', (public.add_stock((select v::uuid from tests.vars where k = 'r_shelf'), 'The Hobbit', 1)).id::text;

select tests.ok((select details = '{}'::jsonb from public.stock_items where id = (select v::uuid from tests.vars where k = 'r_book')), 'new things start with no details');

select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'),
  '{"isbn":"9780261102217","cover_id":12345,"reading":"finished","rating":5,"read_again":"yes","review":"Lovely","started_on":"2026-01-02","finished_on":"2026-01-20","review_x":null}'::jsonb - 'review_x');
select tests.ok((select details->>'reading' = 'finished' and (details->>'rating')::int = 5 and version = 2
                 from public.stock_items where id = (select v::uuid from tests.vars where k = 'r_book')), 'book details are saved');

select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"reading":"reading","review":"","rating":null}'::jsonb);
select tests.ok((select details = '{"reading":"reading"}'::jsonb
                 from public.stock_items where id = (select v::uuid from tests.vars where k = 'r_book')), 'blank and null details are cleared');

select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"rating":6}')$$, 'violates check', 'a rating above 5 is refused');
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"reading":"skimmed"}')$$, 'violates check', 'an unknown reading status is refused');
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"isbn":"12345"}')$$, 'violates check', 'a malformed ISBN is refused');
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"colour":"red"}')$$, 'violates check', 'an unknown detail is refused');
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"started_on":"2026-02-01","finished_on":"2026-01-01"}')$$, 'violates check', 'finishing before starting is refused');
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{}', 1)$$, 'version_conflict', 'saving from a stale copy is refused');

-- Lent dates
select tests.fails($$select public.set_lent_on((select v::uuid from tests.vars where k = 'r_book'), current_date)$$, 'not_found', 'a date lent needs it to be lent');
select public.lend_stock((select v::uuid from tests.vars where k = 'r_book'), 'Sam');
select public.set_lent_on((select v::uuid from tests.vars where k = 'r_book'), current_date - 10);
select tests.ok((select lent_on = current_date - 10 from public.stock_items where id = (select v::uuid from tests.vars where k = 'r_book')), 'the date lent can be set');
select tests.fails($$select public.set_lent_on((select v::uuid from tests.vars where k = 'r_book'), current_date + 1)$$, 'invalid_date', 'a date lent in the future is refused');

-- ---------- Other households ----------
select tests.login(:oth);
select tests.fails($$select public.set_item_details((select v::uuid from tests.vars where k = 'r_book'), '{"rating":1}')$$, 'not_found', 'cannot change another household''s book');
select tests.fails($$select public.set_lent_on((select v::uuid from tests.vars where k = 'r_book'), current_date)$$, 'not_found', 'cannot change another household''s loan');

reset role;
