-- A place can belong to one person; two people at home can lend each other books through a Book Club.
\set ON_ERROR_STOP 1
\set ian  '''f8f8f8f8-0000-0000-0000-0000000000e1'''
\set mich '''f8f8f8f8-0000-0000-0000-0000000000e2'''
\set out  '''f8f8f8f8-0000-0000-0000-0000000000e3'''

reset role;
insert into auth.users (id, email) values (:ian, 'ian.own@example.com'), (:mich, 'mich.own@example.com'), (:out, 'out.own@example.com');
update public.profiles set display_name = 'Ian' where user_id = :ian;
update public.profiles set display_name = 'Michele' where user_id = :mich;

set role authenticated;
select tests.login(:ian);
insert into tests.vars values ('po_h', public.create_household('Shared Home')::text);
reset role;
insert into public.household_members (household_id, user_id, role) values ((select v::uuid from tests.vars where k = 'po_h'), :mich, 'member');
set role authenticated;
select tests.login(:ian);
insert into public.storage_locations (household_id, name, type) values
  ((select v::uuid from tests.vars where k = 'po_h'), 'Ian shelf', 'bookshelf'),
  ((select v::uuid from tests.vars where k = 'po_h'), 'Mich shelf', 'bookshelf'),
  ((select v::uuid from tests.vars where k = 'po_h'), 'Hall shelf', 'bookshelf');
insert into public.storage_locations (household_id, name, type, parent_id) values
  ((select v::uuid from tests.vars where k = 'po_h'), 'Ian box', 'box', (select id from public.storage_locations where name = 'Ian shelf'));
insert into tests.vars select 'po_b1', (public.add_stock((select id from public.storage_locations where name = 'Ian shelf'), 'Ian novel', 1)).id::text;
insert into tests.vars select 'po_b2', (public.add_stock((select id from public.storage_locations where name = 'Mich shelf'), 'Mich novel', 1)).id::text;
insert into tests.vars select 'po_b3', (public.add_stock((select id from public.storage_locations where name = 'Hall shelf'), 'Hall novel', 1)).id::text;
insert into tests.vars values ('po_club', public.create_book_club('Home readers')::text);
insert into tests.vars select 'po_tok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'po_club'));
select public.share_books((select v::uuid from tests.vars where k = 'po_club'), array[(select v::uuid from tests.vars where k = 'po_b1')]);
select tests.login(:mich);
select public.join_book_club((select v from tests.vars where k = 'po_tok'));
select public.share_books((select v::uuid from tests.vars where k = 'po_club'), array[(select v::uuid from tests.vars where k = 'po_b3')]);

-- Before anyone owns a shelf, it's everyone's: Michele can't borrow from it.
select tests.fails($$select public.ask_to_borrow((select v::uuid from tests.vars where k = 'po_club'), (select v::uuid from tests.vars where k = 'po_b1'))$$,
  'own_book', 'an everyone''s shelf is Michele''s too');

-- Each claims their own shelf.
select tests.login(:ian);
select public.set_place_owner((select id from public.storage_locations where name = 'Ian shelf'), :ian);
select tests.login(:mich);
select public.set_place_owner((select id from public.storage_locations where name = 'Mich shelf'), :mich);
select tests.fails($$select public.set_place_owner((select id from public.storage_locations where name = 'Ian shelf'), 'f8f8f8f8-0000-0000-0000-0000000000e2')$$,
  'not_yours', 'Michele can''t take Ian''s shelf');
select tests.fails($$select public.set_place_owner((select id from public.storage_locations where name = 'Ian box'), 'f8f8f8f8-0000-0000-0000-0000000000e2')$$,
  'follows_its_place', 'a box follows its place');
select tests.ok(public.place_owner((select id from public.storage_locations where name = 'Ian box')) = :ian, 'the box inside is Ian''s');
select tests.ok((select owner = :ian from public.storage_locations where name = 'Ian shelf'), 'everyone at home still sees Ian''s shelf and whose it is');

-- Only the owner shares from their shelf.
select tests.fails($$select public.share_books((select v::uuid from tests.vars where k = 'po_club'), array[(select v::uuid from tests.vars where k = 'po_b1')])$$,
  'not_found', 'Michele can''t share Ian''s book');
select public.share_books((select v::uuid from tests.vars where k = 'po_club'), array[(select v::uuid from tests.vars where k = 'po_b2')]);

-- Michele borrows from Ian; she can't answer for him.
insert into tests.vars select 'po_r1', public.ask_to_borrow((select v::uuid from tests.vars where k = 'po_club'), (select v::uuid from tests.vars where k = 'po_b1'))::text;
select tests.fails($$select public.answer_borrow((select v::uuid from tests.vars where k = 'po_r1'), true)$$, 'not_found', 'Michele can''t say yes for Ian');
select tests.ok((select count(*) = 1 and bool_and(side = 'borrower') from public.my_loans() where id = (select v::uuid from tests.vars where k = 'po_r1')),
  'Michele sees it only as the borrower');
select tests.login(:ian);
select public.answer_borrow((select v::uuid from tests.vars where k = 'po_r1'), true);
reset role;
select tests.ok((select lent_to_user = :mich from public.stock_items where id = (select v::uuid from tests.vars where k = 'po_b1')), 'Ian lent it to Michele');

-- And the other way round.
set role authenticated;
select tests.login(:ian);
select tests.ok(public.ask_to_borrow((select v::uuid from tests.vars where k = 'po_club'), (select v::uuid from tests.vars where k = 'po_b2')) is not null, 'Ian can ask Michele');

-- Claiming the hall shelf stops Michele's share of it.
select public.set_place_owner((select id from public.storage_locations where name = 'Hall shelf'), :ian);
reset role;
select tests.ok((select count(*) = 0 from public.book_club_books where item_id = (select v::uuid from tests.vars where k = 'po_b3')), 'shares by others stop when a place is claimed');

-- Someone from outside can't touch ownership; leaving gives places back to everyone.
set role authenticated;
select tests.login(:out);
select tests.fails($$select public.set_place_owner((select id from public.storage_locations where name = 'Hall shelf' limit 1), null)$$, 'not_found', 'outsiders can''t');
reset role;
delete from public.household_members where user_id = :mich and household_id = (select v::uuid from tests.vars where k = 'po_h');
select tests.ok((select owner is null from public.storage_locations where name = 'Mich shelf'), 'Michele''s shelf goes back to everyone when she leaves');
