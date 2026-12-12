-- Book Clubs, step 3: the waiting list and the catalogue for Book Wish Lists.
\set ON_ERROR_STOP 1
\set jo  '''f6f6f6f6-0000-0000-0000-0000000000c1'''
\set kit '''f6f6f6f6-0000-0000-0000-0000000000c2'''
\set lou '''f6f6f6f6-0000-0000-0000-0000000000c3'''
\set max '''f6f6f6f6-0000-0000-0000-0000000000c4'''

reset role;
insert into auth.users (id, email) values (:jo, 'jo.extra@example.com'), (:kit, 'kit.extra@example.com'),
  (:lou, 'lou.extra@example.com'), (:max, 'max.extra@example.com');
update public.profiles set display_name = 'Jo' where user_id = :jo;
update public.profiles set display_name = 'Kit' where user_id = :kit;
update public.profiles set display_name = 'Lou' where user_id = :lou;
update public.profiles set display_name = 'Max' where user_id = :max;

set role authenticated;
select tests.login(:jo);
insert into tests.vars values ('ex_h', public.create_household('Jo House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'ex_h'), 'Jo Shelf', 'bookshelf');
insert into tests.vars select 'ex_book', (public.add_stock((select id from public.storage_locations where name = 'Jo Shelf'), 'Piranesi', 1)).id::text;
insert into tests.vars values ('ex_club', public.create_book_club('Extras club')::text);
insert into tests.vars select 'ex_tok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'ex_club'));
select public.share_books((select v::uuid from tests.vars where k = 'ex_club'), array[(select v::uuid from tests.vars where k = 'ex_book')]);
select public.register_push_device(repeat('1', 64));
select tests.login(:kit); select public.join_book_club((select v from tests.vars where k = 'ex_tok')); select public.register_push_device(repeat('2', 64));
select tests.login(:lou); select public.join_book_club((select v from tests.vars where k = 'ex_tok')); select public.register_push_device(repeat('3', 64));
select tests.login(:max); select public.join_book_club((select v from tests.vars where k = 'ex_tok'));

-- The catalogue shows other people's books, not your own, and nothing to outsiders.
select tests.ok((select count(*) = 1 and bool_and(title = 'Piranesi' and owner_name = 'Jo' and club_name = 'Extras club') from public.book_club_catalogue()), 'Max sees Jo''s book in the catalogue');
select tests.login(:jo);
select tests.ok((select count(*) = 0 from public.book_club_catalogue()), 'your own books aren''t listed for you');

-- Kit borrows it; Lou then Max join the queue, in order.
select tests.login(:kit);
insert into tests.vars select 'ex_r1', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ex_club'), (select v::uuid from tests.vars where k = 'ex_book'))::text;
select tests.login(:jo);
select public.answer_borrow((select v::uuid from tests.vars where k = 'ex_r1'), true);
select tests.login(:lou);
select public.ask_to_borrow((select v::uuid from tests.vars where k = 'ex_club'), (select v::uuid from tests.vars where k = 'ex_book'));
select pg_sleep(0.01);
select tests.login(:max);
select public.ask_to_borrow((select v::uuid from tests.vars where k = 'ex_club'), (select v::uuid from tests.vars where k = 'ex_book'));
select tests.ok((select my_place = 2 and waiting = 2 from public.book_club_shelf((select v::uuid from tests.vars where k = 'ex_club'))), 'Max is second in line');
select tests.login(:lou);
select tests.ok((select my_place = 1 and place_in_line = 1 and book_out from public.book_club_shelf((select v::uuid from tests.vars where k = 'ex_club')), public.my_loans()), 'Lou is first, and knows it''s out');
select tests.login(:jo);
select tests.ok((select array_agg(other_name order by ord) = array['Lou', 'Max']
                 from (select other_name, row_number() over () as ord from public.my_loans() where status = 'asked') q), 'Jo sees the queue oldest first');

-- Jo confirms it's back: Lou, first in line, and Jo hear about it. Max doesn't.
select tests.login(:kit);
select public.give_back((select v::uuid from tests.vars where k = 'ex_r1'));
select tests.login(:jo);
select public.confirm_back((select v::uuid from tests.vars where k = 'ex_r1'));
reset role;
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :lou and what = 'Piranesi is back with Jo, and you''re first in line'), 'Lou hears it''s back');
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :jo and what = 'Lou is next in line for Piranesi'), 'Jo hears who''s next');
select tests.ok((select count(*) = 0 from public.notify_events where recipient = :max and what like '%first in line%'), 'Max waits his turn');

-- Outsiders get nothing.
insert into auth.users (id, email) values ('f6f6f6f6-0000-0000-0000-0000000000c8', 'out2.extra@example.com');
set role authenticated;
select tests.login('f6f6f6f6-0000-0000-0000-0000000000c8');
select tests.ok((select count(*) = 0 from public.book_club_catalogue()), 'someone in no club sees nothing');
reset role;
