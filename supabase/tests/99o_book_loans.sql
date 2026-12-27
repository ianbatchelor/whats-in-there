-- Book Clubs, step 2: asking to borrow, yes or no, loans on both sides, and one reminder.
\set ON_ERROR_STOP 1
\set fay '''e5e5e5e5-0000-0000-0000-0000000000b1'''
\set gus '''e5e5e5e5-0000-0000-0000-0000000000b2'''
\set hal '''e5e5e5e5-0000-0000-0000-0000000000b3'''
\set ida '''e5e5e5e5-0000-0000-0000-0000000000b4'''

reset role;
insert into auth.users (id, email) values (:fay, 'fay.loan@example.com'), (:gus, 'gus.loan@example.com'),
  (:hal, 'hal.loan@example.com'), (:ida, 'ida.loan@example.com');
update public.profiles set display_name = 'Fay Jones' where user_id = :fay;
update public.profiles set display_name = 'Gus' where user_id = :gus;
update public.profiles set display_name = 'Hal' where user_id = :hal;
update public.profiles set display_name = 'Ida' where user_id = :ida;

set role authenticated;
-- Fay and Ida live together; Fay has the shelf and runs the club. Gus and Hal are friends.
select tests.login(:fay);
insert into tests.vars values ('ln_h', public.create_household('Fay House')::text);
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'ln_h'), 'Fay Shelf', 'bookshelf');
insert into tests.vars select 'ln_book', (public.add_stock((select id from public.storage_locations where name = 'Fay Shelf'), 'Rebecca', 1)).id::text;
insert into tests.vars select 'ln_other', (public.add_stock((select id from public.storage_locations where name = 'Fay Shelf'), 'Persuasion', 1)).id::text;
insert into tests.vars values ('ln_club', public.create_book_club('Loan club')::text);
insert into tests.vars select 'ln_tok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'ln_club'));
select public.share_books((select v::uuid from tests.vars where k = 'ln_club'),
  array[(select v::uuid from tests.vars where k = 'ln_book'), (select v::uuid from tests.vars where k = 'ln_other')]);
select public.register_push_device(repeat('f', 64));
reset role;
insert into public.household_members (household_id, user_id, role) values ((select v::uuid from tests.vars where k = 'ln_h'), :ida, 'member');
set role authenticated;
select tests.login(:gus); select public.join_book_club((select v from tests.vars where k = 'ln_tok')); select public.register_push_device(repeat('9', 64));
select tests.login(:hal); select public.join_book_club((select v from tests.vars where k = 'ln_tok'));

-- Gus asks.
select tests.login(:gus);
insert into tests.vars select 'ln_req', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'), 'Could I have it for my holiday?')::text;
select tests.fails($$select public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'))$$, 'already_asked', 'one request at a time');
select tests.ok((select my_status = 'asked' and not with_me from public.book_club_shelf((select v::uuid from tests.vars where k = 'ln_club')) where title = 'Rebecca'), 'the shelf shows Gus has asked');
select tests.ok((select side = 'borrower' and other_name = 'Fay' and status = 'asked' from public.my_loans()), 'Gus sees his request, with Fay''s first name');
select tests.fails($$select * from public.loan_requests$$, 'permission denied', 'requests are never read directly');
select tests.fails($$select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req'), true)$$, 'not_found', 'Gus can''t say yes to himself');

-- Fay can't ask for her own book; Hal can't see Gus's request.
select tests.login(:fay);
select tests.fails($$select public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'))$$, 'own_book', 'no borrowing your own book');
select tests.ok((select side = 'owner' and other_name = 'Gus' and message = 'Could I have it for my holiday?' from public.my_loans()), 'Fay sees the request and message');
reset role;
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :fay and target_kind = 'book_club' and what = 'Gus asked to borrow Rebecca'), 'Fay is told');
set role authenticated;
select tests.login(:hal);
select tests.ok((select count(*) = 0 from public.my_loans()), 'other members don''t see it');

-- Ida, who lives with Fay, says yes. The book is lent to Gus by name and account.
select tests.login(:ida);
select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req'), true);
select tests.ok((select lent_to = 'Gus' and lent_on = current_date and lent_to_user = :gus from public.stock_items where product_name = 'Rebecca'), 'yes lends it to Gus');
select tests.ok((select count(*) = 1 from public.stock_movements where notes = 'Gus' and action = 'lend'), 'and it''s in the history');
reset role;
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :gus and what = 'Ida said yes: Rebecca is yours to borrow'), 'Gus is told yes');
set role authenticated;
select tests.login(:gus);
select tests.ok((select my_status = 'yes' and with_me and not available from public.book_club_shelf((select v::uuid from tests.vars where k = 'ln_club')) where title = 'Rebecca'), 'Gus has it');

-- Hal asks too while it's out; Fay says no.
select tests.login(:hal);
insert into tests.vars select 'ln_req2', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'))::text;
select tests.login(:fay);
select tests.fails($$select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req2'), true)$$, 'already_lent', 'a lent book can''t be lent twice');
select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req2'), false);
select tests.login(:hal);
select tests.ok((select status = 'no' from public.my_loans()), 'Hal sees the no');
insert into tests.vars select 'ln_req3', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_other'))::text;
select public.cancel_borrow((select v::uuid from tests.vars where k = 'ln_req3'));
select tests.ok((select count(*) = 1 from public.my_loans() where status = 'cancelled'), 'Hal can withdraw a request');

-- A month later, one gentle reminder, never two.
reset role;
update public.loan_requests set answered_at = now() - interval '31 days' where id = (select v::uuid from tests.vars where k = 'ln_req');
select public.queue_loan_reminders();
select public.queue_loan_reminders();
-- No quiet hours for Gus, so the check below passes at any time of day (CI runs overnight too).
set role authenticated;
select tests.login(:gus);
insert into public.notify_prefs (quiet_from, quiet_to) values (0, 0);
reset role;
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :gus and what like 'No rush:%Rebecca from Fay%'), 'one reminder after a month');
select tests.ok((select count(*) >= 1 from public.notifications_due(interval '0 seconds') where target_kind = 'book_club' and list_title = 'Loan club'), 'the sender names the club');
set role authenticated;

-- Gus says he's given it back. It stays lent until Fay's side confirms.
select tests.login(:gus);
select public.give_back((select v::uuid from tests.vars where k = 'ln_req'));
select tests.ok((select status = 'yes' and given_back_at is not null from public.my_loans() where title = 'Rebecca'), 'Gus has said it''s back');
reset role;
select tests.ok((select lent_to = 'Gus' and lent_to_user = :gus from public.stock_items where product_name = 'Rebecca'), 'but it stays lent until the owner agrees');
select tests.ok((select count(*) = 1 from public.notify_events where recipient = :fay and what = 'Gus says Rebecca is back. Tap to confirm'), 'Fay is asked to confirm');
set role authenticated;
select tests.fails($$select public.confirm_back((select v::uuid from tests.vars where k = 'ln_req'))$$, 'not_found', 'Gus can''t confirm it himself');

-- Fay says not yet; Gus says again; then Fay confirms.
select tests.login(:fay);
select public.not_back_yet((select v::uuid from tests.vars where k = 'ln_req'));
select tests.ok((select given_back_at is null from public.my_loans() where id = (select v::uuid from tests.vars where k = 'ln_req')), 'Fay can say it isn''t back yet');
select tests.login(:gus);
select public.give_back((select v::uuid from tests.vars where k = 'ln_req'));
select tests.login(:fay);
select public.confirm_back((select v::uuid from tests.vars where k = 'ln_req'));
select tests.ok((select lent_to is null and lent_to_user is null from public.stock_items where product_name = 'Rebecca'), 'Fay confirms: it''s home');
select tests.ok((select status = 'returned' from public.my_loans() where id = (select v::uuid from tests.vars where k = 'ln_req')), 'the loan is closed');
select tests.login(:gus);
select tests.fails($$select public.give_back((select v::uuid from tests.vars where k = 'ln_req'))$$, 'not_found', 'only once');

-- The owner's own "It's back" closes a loan too.
select tests.login(:gus);
insert into tests.vars select 'ln_req4', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'))::text;
select tests.login(:fay);
select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req4'), true);
select public.lend_stock((select v::uuid from tests.vars where k = 'ln_book'), null);
select tests.ok((select status = 'returned' from public.my_loans() where id = (select v::uuid from tests.vars where k = 'ln_req4')), 'It''s back closes the loan');
select tests.ok((select lent_to_user is null from public.stock_items where product_name = 'Rebecca'), 'and clears the borrower');

-- Lending by name to someone else drops the account link.
select tests.login(:gus);
insert into tests.vars select 'ln_req5', public.ask_to_borrow((select v::uuid from tests.vars where k = 'ln_club'), (select v::uuid from tests.vars where k = 'ln_book'))::text;
select tests.login(:fay);
select public.answer_borrow((select v::uuid from tests.vars where k = 'ln_req5'), true);
select public.lend_stock((select v::uuid from tests.vars where k = 'ln_book'), 'Mum');
select tests.ok((select lent_to = 'Mum' and lent_to_user is null from public.stock_items where product_name = 'Rebecca'), 'lending to Mum ends Gus''s loan');
select tests.ok((select status = 'returned' from public.my_loans() where id = (select v::uuid from tests.vars where k = 'ln_req5')), 'and closes it');
reset role;
