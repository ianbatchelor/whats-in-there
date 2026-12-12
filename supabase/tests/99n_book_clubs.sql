-- Book Clubs: members see only the books shared with the club, and only what they need of each.
\set ON_ERROR_STOP 1
\set bea '''c3c3c3c3-0000-0000-0000-0000000000a1'''
\set cal '''c3c3c3c3-0000-0000-0000-0000000000a2'''
\set dee '''c3c3c3c3-0000-0000-0000-0000000000a3'''
\set eve '''c3c3c3c3-0000-0000-0000-0000000000a4'''

reset role;
insert into auth.users (id, email) values (:bea, 'bea.club@example.com'), (:cal, 'cal.club@example.com'),
  (:dee, 'dee.club@example.com'), (:eve, 'eve.club@example.com');
update public.profiles set display_name = 'Bea' where user_id = :bea;
update public.profiles set display_name = 'Cal' where user_id = :cal;

set role authenticated;
-- Bea has a bookshelf, a box of books on it, and a pantry.
select tests.login(:bea);
insert into tests.vars values ('bc_h', public.create_household('Bea House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'bc_h'), 'Bea Shelf', 'bookshelf');
insert into tests.vars select 'bc_shelf', id::text from public.storage_locations where name = 'Bea Shelf';
insert into public.storage_locations (household_id, name, type, parent_id) values ((select v::uuid from tests.vars where k = 'bc_h'), 'Bea Box', 'box', (select v::uuid from tests.vars where k = 'bc_shelf'));
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'bc_h'), 'Bea Pantry', 'pantry');
insert into tests.vars select 'bc_book', (public.add_stock((select v::uuid from tests.vars where k = 'bc_shelf'), 'Middlemarch', 1)).id::text;
insert into tests.vars select 'bc_boxed', (public.add_stock((select id from public.storage_locations where name = 'Bea Box'), 'Emma', 1)).id::text;
insert into tests.vars select 'bc_private', (public.add_stock((select v::uuid from tests.vars where k = 'bc_shelf'), 'My Diary', 1)).id::text;
insert into tests.vars select 'bc_beans', (public.add_stock((select id from public.storage_locations where name = 'Bea Pantry'), 'Beans', 2)).id::text;
reset role;
update public.stock_items set brand = 'George Eliot', category = 'Classic', notes = 'Signed copy, top shelf' where product_name = 'Middlemarch';
set role authenticated;
select public.set_item_details((select v::uuid from tests.vars where k = 'bc_book'), '{"rating":5,"review":"A marvel","isbn":"9780141439549"}');

-- Bea starts a club and makes a link.
insert into tests.vars values ('bc_club', public.create_book_club('Thursday readers')::text);
select tests.fails($$select public.create_book_club('   ')$$, 'violates check', 'a club needs a name');
select tests.ok((select count(*) = 1 and bool_and(is_organiser) and bool_and(people = 1) from public.my_book_clubs()), 'Bea runs her new club');
insert into tests.vars select 'bc_tok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'bc_club'));
select tests.ok((select public.book_club_link_status((select v::uuid from tests.vars where k = 'bc_club')) > now()), 'the organiser sees the link is out');

-- Sharing: only books, only on shelves she can use.
select tests.ok((select public.share_books((select v::uuid from tests.vars where k = 'bc_club'),
  array[(select v::uuid from tests.vars where k = 'bc_book'), (select v::uuid from tests.vars where k = 'bc_boxed')]) = 2), 'Bea shares two books, one of them in a box on the shelf');
select tests.fails($$select public.share_books((select v::uuid from tests.vars where k = 'bc_club'), array[(select v::uuid from tests.vars where k = 'bc_beans')])$$, 'not_found', 'beans are not a book');

-- The invitation page says only a little, signed out.
reset role;
set role anon;
select tests.login(null);
select tests.ok((select name = 'Thursday readers' and organiser_name = 'Bea' and books = 2 and people = 1
                 from public.book_club_invite_preview((select v from tests.vars where k = 'bc_tok'))), 'the invitation shows the name, organiser and counts');
select tests.ok((select count(*) = 0 from public.book_club_invite_preview('wrong')), 'a wrong link shows nothing');
select tests.fails($$select public.join_book_club((select v from tests.vars where k = 'bc_tok'))$$, 'permission denied', 'joining needs signing in');
select tests.fails($$select * from public.book_clubs$$, 'permission denied', 'signed out sees no clubs');
reset role;
set role authenticated;

-- Cal joins and sees the shelf, but nothing of Bea's home.
select tests.login(:cal);
select tests.ok((select count(*) = 0 from public.book_clubs), 'before joining Cal sees no club');
select tests.ok((select count(*) = 0 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club'))), 'or its shelf');
select tests.ok((select public.join_book_club((select v from tests.vars where k = 'bc_tok')) = (select v::uuid from tests.vars where k = 'bc_club')), 'Cal joins by the link');
select tests.ok((select public.join_book_club((select v from tests.vars where k = 'bc_tok')) is not null), 'joining twice is fine');
select tests.ok((select count(*) = 2 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club'))), 'Cal sees the two shared books');
select tests.ok((select title = 'Middlemarch' and author = 'George Eliot' and genre = 'Classic' and owner_name = 'Bea' and available
                 and rating is null and review is null
                 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club')) where title = 'Middlemarch'),
                'title, author, genre and owner show; the rating and review stay private');
select tests.ok((select count(*) = 0 from public.stock_items), 'Cal can''t read Bea''s things directly');
select tests.ok((select count(*) = 0 from public.storage_locations), 'or her shelves');
select tests.ok((select string_agg(display_name, ',' order by display_name) = 'Bea,Cal' from public.book_club_people((select v::uuid from tests.vars where k = 'bc_club'))), 'members see names only');
select tests.fails($$select public.share_books((select v::uuid from tests.vars where k = 'bc_club'), array[(select v::uuid from tests.vars where k = 'bc_private')])$$, 'not_found', 'Cal can''t share Bea''s books');
select tests.fails($$select public.make_book_club_link((select v::uuid from tests.vars where k = 'bc_club'))$$, 'not_found', 'only the organiser makes links');
select tests.fails($$select public.rename_book_club((select v::uuid from tests.vars where k = 'bc_club'), 'Mine')$$, 'not_found', 'or renames the club');
select tests.fails($$select public.leave_book_club((select v::uuid from tests.vars where k = 'bc_club'), 'c3c3c3c3-0000-0000-0000-0000000000a1')$$, 'not_found', 'a member can''t take others out');
select public.unshare_books((select v::uuid from tests.vars where k = 'bc_club'), array[(select v::uuid from tests.vars where k = 'bc_book')]);
select tests.fails($$insert into public.book_club_books (club_id, item_id, shared_by) values ((select v::uuid from tests.vars where k = 'bc_club'), (select v::uuid from tests.vars where k = 'bc_private'), 'c3c3c3c3-0000-0000-0000-0000000000a2')$$, 'permission denied', 'no sharing behind the functions');

-- Bea shares her review; Cal now sees it. Lending shows as not in.
select tests.login(:bea);
select tests.ok((select count(*) = 2 from public.book_club_books), 'Cal couldn''t unshare Bea''s book');
select public.share_books((select v::uuid from tests.vars where k = 'bc_club'), array[(select v::uuid from tests.vars where k = 'bc_book')], true);
select public.lend_stock((select v::uuid from tests.vars where k = 'bc_book'), 'Nan');
select tests.login(:cal);
select tests.ok((select rating = 5 and review = 'A marvel' and not available
                 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club')) where title = 'Middlemarch'),
                'a shared review shows, and a lent book shows as out');

-- Trial users can join and look, but need an account to share or start a club.
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select tests.login(:dee);
select tests.ok((select public.join_book_club((select v from tests.vars where k = 'bc_tok')) is not null), 'a trial user can join');
select tests.ok((select count(*) = 2 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club'))), 'and browse');
select tests.fails($$select public.create_book_club('Mine')$$, 'account_needed', 'but needs an account to start a club');
select set_config('request.jwt.claims', '', false);

-- The organiser takes Dee out; Cal leaves. Their view goes at once.
select tests.login(:bea);
select public.leave_book_club((select v::uuid from tests.vars where k = 'bc_club'), :dee);
select tests.login(:dee);
select tests.ok((select count(*) = 0 from public.book_club_shelf((select v::uuid from tests.vars where k = 'bc_club'))), 'someone taken out sees nothing');
select tests.login(:cal);
select public.leave_book_club((select v::uuid from tests.vars where k = 'bc_club'));
select tests.ok((select count(*) = 0 from public.my_book_clubs()), 'Cal has left');

-- When the organiser leaves, the next member takes over; the last one out ends the club.
select public.join_book_club((select v from tests.vars where k = 'bc_tok'));
select tests.login(:bea);
select public.leave_book_club((select v::uuid from tests.vars where k = 'bc_club'));
reset role;
select tests.ok((select count(*) = 0 from public.book_club_books where shared_by = 'c3c3c3c3-0000-0000-0000-0000000000a1'), 'her shares leave with her');
set role authenticated;
select tests.login(:cal);
select tests.ok((select is_organiser from public.my_book_clubs()), 'Cal runs the club now');
select public.leave_book_club((select v::uuid from tests.vars where k = 'bc_club'));
reset role;
select tests.ok((select count(*) = 0 from public.book_clubs where id = (select v::uuid from tests.vars where k = 'bc_club')), 'the last one out ends the club');
select tests.ok((select count(*) = 4 from public.stock_items where household_id = (select v::uuid from tests.vars where k = 'bc_h')), 'Bea''s books are still at home');

-- A club holds 50 people at most.
set role authenticated;
select tests.login(:eve);
insert into tests.vars values ('bc_big', public.create_book_club('Big club')::text);
insert into tests.vars select 'bc_bigtok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'bc_big'));
reset role;
insert into auth.users (id, email) select ('d4d4d4d4-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'many' || g || '@example.com' from generate_series(1, 50) g;
insert into public.book_club_members (club_id, user_id)
  select (select v::uuid from tests.vars where k = 'bc_big'), ('d4d4d4d4-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid from generate_series(1, 49) g;
set role authenticated;
select tests.login('d4d4d4d4-0000-0000-0000-000000000050');
select tests.fails($$select public.join_book_club((select v from tests.vars where k = 'bc_bigtok'))$$, 'club_full', 'the 51st person can''t join');
reset role;
