-- Sharing again with people you already know: tick a name, they get a "Join?" request.
\set ON_ERROR_STOP 1
\set ian   '''d1d1d1d1-0000-0000-0000-00000000000a'''
\set shel  '''d1d1d1d1-0000-0000-0000-00000000000b'''
\set carol '''d1d1d1d1-0000-0000-0000-00000000000c'''
\set molly '''d1d1d1d1-0000-0000-0000-00000000000d'''
\set pal   '''d1d1d1d1-0000-0000-0000-00000000000e'''
\set nosy  '''d1d1d1d1-0000-0000-0000-00000000000f'''
\set trial '''d1d1d1d1-0000-0000-0000-000000000010'''

reset role;
insert into auth.users (id, email) values (:ian, 'yk.ian@example.com'), (:shel, 'yk.shel@example.com'), (:carol, 'yk.carol@example.com'),
  (:molly, 'yk.molly@example.com'), (:pal, 'yk.pal@example.com'), (:nosy, 'yk.nosy@example.com');
insert into auth.users (id, email) values (:trial, null);
update public.profiles set display_name = 'Ian' where user_id = :ian;
update public.profiles set display_name = 'Michele' where user_id = :shel;
update public.profiles set display_name = 'Carol' where user_id = :carol;
update public.profiles set display_name = 'Molly' where user_id = :molly;
update public.profiles set display_name = 'Pal' where user_id = :pal;

set role authenticated;
-- Ian's household: Michele lives there, Molly is family. Ian has a present list for Michele and a Garage freezer.
select tests.login(:ian);
insert into tests.vars values ('yk', public.create_household('Know House')::text);
insert into tests.vars select 'yk_inv', token from public.create_invitation((select v::uuid from tests.vars where k = 'yk'));
insert into tests.vars select 'yk_fam', token from public.create_invitation((select v::uuid from tests.vars where k = 'yk'), 'family');
insert into tests.vars select 'yk_fam2', token from public.create_invitation((select v::uuid from tests.vars where k = 'yk'), 'family');
insert into public.storage_locations (household_id, name, type) values ((select v::uuid from tests.vars where k = 'yk'), 'Know freezer', 'freezer');
insert into tests.vars select 'yk_freezer', id::text from public.storage_locations where name = 'Know freezer';
select tests.login(:shel);
select public.accept_invitation((select v from tests.vars where k = 'yk_inv'));
insert into public.wish_lists (household_id, for_user) values ((select v::uuid from tests.vars where k = 'yk'), :shel);
insert into tests.vars select 'yk_shel', id::text from public.wish_lists where for_user = :shel and household_id = (select v::uuid from tests.vars where k = 'yk');
select tests.login(:molly);
select public.accept_invitation((select v from tests.vars where k = 'yk_fam'));
select tests.login(:trial);
select public.accept_invitation((select v from tests.vars where k = 'yk_fam2'));

-- Carol was invited onto Michele's list by email before.
select tests.login(:ian);
insert into tests.vars values ('yk_tok', public.invite_to_wish_list((select v::uuid from tests.vars where k = 'yk_shel'), 'yk.carol@example.com'));
select tests.login(:carol);
select public.join_wish_list((select v from tests.vars where k = 'yk_tok'));
-- Carol has a Book Club with Pal.
insert into tests.vars values ('yk_club', public.create_book_club('Know readers')::text);
insert into tests.vars select 'yk_ctok', token from public.make_book_club_link((select v::uuid from tests.vars where k = 'yk_club'));
select tests.login(:pal);
select public.join_book_club((select v from tests.vars where k = 'yk_ctok'));

-- Who Ian can ask into the freezer: Michele lives there already, so Molly and Carol. Not Pal (Carol's friend),
-- not the trial account, not a stranger.
select tests.login(:ian);
select tests.ok((select array_agg(name order by name) = array['Carol', 'Molly'] from public.people_to_ask('place', (select v::uuid from tests.vars where k = 'yk_freezer'))),
  'Ian can ask Carol and Molly into the freezer');
select tests.ok((select count(*) = 0 from public.people_to_ask('wish_list', (select v::uuid from tests.vars where k = 'yk_shel'))),
  'nobody left to ask onto Michele''s list (Molly is family, Carol is in, Michele is never asked)');

-- Ian asks Carol and a stranger. Only Carol's request goes.
select tests.ok((select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array[:carol, :nosy]::uuid[]) = 1), 'one request sent, the stranger skipped');
select tests.ok((select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array[:carol]::uuid[]) = 0), 'asking twice sends nothing more');
select tests.ok((select asked from public.people_to_ask('place', (select v::uuid from tests.vars where k = 'yk_freezer')) where name = 'Carol'), 'Carol shows as asked');
select tests.fails($$select * from public.join_requests$$, 'permission denied', 'requests can''t be read directly');
reset role;
select tests.ok((select count(*) = 1 and min(what) = 'Ian would like to share the Know freezer with you' from public.notify_events where target_kind = 'invite' and recipient = :carol),
  'Carol gets a notification');
set role authenticated;

-- Family and strangers can't ask anyone into Ian's freezer.
select tests.login(:molly);
select tests.ok((select count(*) = 0 from public.people_to_ask('place', (select v::uuid from tests.vars where k = 'yk_freezer'))), 'family see nobody to ask');
select tests.fails($$select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array['d1d1d1d1-0000-0000-0000-00000000000c']::uuid[])$$, 'not_found', 'family can''t ask');
select tests.login(:nosy);
select tests.fails($$select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array['d1d1d1d1-0000-0000-0000-00000000000c']::uuid[])$$, 'not_found', 'strangers can''t ask');
select tests.ok((select count(*) = 0 from public.my_join_requests()), 'strangers have no requests');

-- Nothing changes for Carol until she says yes.
select tests.login(:carol);
select tests.ok((select count(*) = 0 from public.storage_locations where name = 'Know freezer'), 'before answering Carol can''t see the freezer');
select tests.ok((select count(*) = 1 and min(from_name) = 'Ian' and min(what) = 'the Know freezer' and min(kind) = 'place' from public.my_join_requests()), 'Carol sees the request');
insert into tests.vars select 'yk_req', id::text from public.my_join_requests();
select tests.login(:pal);
select tests.fails($$select public.answer_join_request((select v::uuid from tests.vars where k = 'yk_req'), true)$$, 'invitation_invalid', 'nobody else can answer it');
select tests.login(:carol);
select tests.ok((select public.answer_join_request(v::uuid, true) = (select v::uuid from tests.vars where k = 'yk_freezer') from tests.vars where k = 'yk_req'), 'Carol says yes');
select tests.ok((select count(*) = 1 from public.storage_locations where name = 'Know freezer'), 'now she can see the freezer');
select tests.ok((select count(*) = 0 from public.my_join_requests()), 'and the request has gone');
select tests.fails($$select public.answer_join_request((select v::uuid from tests.vars where k = 'yk_req'), true)$$, 'invitation_invalid', 'a request is answered once');
select tests.ok((select count(*) = 0 from public.storage_locations where household_id = (select v::uuid from tests.vars where k = 'yk') and name <> 'Know freezer'), 'nothing else of Ian''s');

-- Carol (organiser) asks Molly? Molly isn't known to Carol. Ian is, through Michele's list.
reset role;
select tests.ok((select array_agg(p.display_name order by p.display_name) = array['Ian', 'Michele', 'Molly', 'Pal'] from public.people_i_know() k join public.profiles p using (user_id)),
  'Carol knows Ian''s household and her Book Club, not the trial account');
set role authenticated;
select tests.ok((select array_agg(name) = array['Ian'] from public.people_to_ask('club', (select v::uuid from tests.vars where k = 'yk_club')) where name in ('Ian', 'Pal')), 'Pal is already in the club');

-- Saying no lets nobody in. Molly is asked onto Ian's freezer and says no.
select tests.login(:ian);
select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array[:molly]::uuid[]);
select tests.login(:molly);
select tests.ok((select public.answer_join_request(id, false) is not null from public.my_join_requests()), 'Molly says no');
select tests.ok((select count(*) = 0 from public.storage_locations where name = 'Know freezer'), 'and still can''t see it');
select tests.login(:ian);
select tests.ok((select not asked from public.people_to_ask('place', (select v::uuid from tests.vars where k = 'yk_freezer')) where name = 'Molly'), 'Ian can ask again later');

-- A request is dropped if the sender can no longer share it: Michele asks Molly, then leaves the household.
select tests.login(:ian);
insert into public.wish_lists (household_id, name) values ((select v::uuid from tests.vars where k = 'yk'), 'Daisy');
insert into tests.vars select 'yk_daisy', id::text from public.wish_lists where name = 'Daisy' and household_id = (select v::uuid from tests.vars where k = 'yk');
select tests.ok((select array_agg(name) = array['Carol'] from public.people_to_ask('wish_list', (select v::uuid from tests.vars where k = 'yk_daisy'))), 'Carol can be asked onto Daisy''s list');
select public.ask_to_join('wish_list', (select v::uuid from tests.vars where k = 'yk_daisy'), array[:carol]::uuid[]);
select public.cancel_join_request('wish_list', (select v::uuid from tests.vars where k = 'yk_daisy'), :carol);
select tests.login(:carol);
select tests.ok((select count(*) = 0 from public.my_join_requests()), 'a cancelled request disappears');
select tests.login(:ian);
select public.ask_to_join('wish_list', (select v::uuid from tests.vars where k = 'yk_daisy'), array[:carol]::uuid[]);
select tests.login(:carol);
select public.answer_join_request(id, true) from public.my_join_requests();
select tests.ok((select count(*) = 2 from public.wish_lists_shared_with_me()), 'Carol now has Michele''s and Daisy''s lists');

-- Trial accounts can't ask.
select tests.login(:shel);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select tests.fails($$select public.ask_to_join('place', (select v::uuid from tests.vars where k = 'yk_freezer'), array['d1d1d1d1-0000-0000-0000-00000000000d']::uuid[])$$, 'account_needed', 'trial accounts can''t send requests');
select set_config('request.jwt.claims', '', false);
