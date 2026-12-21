-- December 2026 security review: the shared-place photo rule, invitations by email, trial clean-up.
\set ON_ERROR_STOP 1
\set ian   '''f8f8f8f8-0000-0000-0000-00000000000a'''
\set eve   '''f8f8f8f8-0000-0000-0000-00000000000e'''
\set old   '''f8f8f8f8-0000-0000-0000-00000000000f'''
\set busy  '''f8f8f8f8-0000-0000-0000-000000000010'''

reset role;
insert into auth.users (id, email) values (:ian, 'sx.ian@example.com'), (:eve, 'sx.eve@example.com');
insert into auth.users (id, email, is_anonymous, created_at, last_sign_in_at) values
  (:old,  null, true, now() - interval '90 days', now() - interval '90 days'),
  (:busy, null, true, now() - interval '90 days', now() - interval '90 days');
insert into auth.sessions (user_id, created_at, updated_at, refreshed_at) values
  (:old,  now() - interval '90 days', now() - interval '90 days', null),
  (:busy, now() - interval '90 days', now() - interval '2 days', now() - interval '2 days');

-- Ian's household has a photo of something private.
set role authenticated;
select tests.login(:ian);
insert into tests.vars values ('sx_home', public.create_household('Ian Home')::text);
reset role;
insert into storage.objects (bucket_id, name, owner)
  values ('item-photos', (select v from tests.vars where k = 'sx_home') || '/private.jpg', :ian);

-- Eve, in her own household, names a place exactly like its own photo path. The old rule compared the
-- place's name with its photo path, so this opened every photo in the bucket.
set role authenticated;
select tests.login(:eve);
insert into tests.vars values ('sx_eve', public.create_household('Eve Home')::text);
insert into public.storage_locations (household_id, name, type)
  values ((select v::uuid from tests.vars where k = 'sx_eve'), 'x', 'shed');
update public.storage_locations
  set name = household_id::text || '/places/x.jpg', image_path = household_id::text || '/places/x.jpg'
  where household_id = (select v::uuid from tests.vars where k = 'sx_eve');
select tests.ok((select count(*) = 0 from storage.objects
                 where name like (select v from tests.vars where k = 'sx_home') || '/%'),
                'a place named like its photo path does not open other households'' photos');

-- Trial accounts can't email invitations; real accounts still can.
select tests.login(:ian);
insert into public.wish_lists (household_id, name, kind) values ((select v::uuid from tests.vars where k = 'sx_home'), 'Ideas', 'presents');
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select tests.fails($$select public.invite_to_wish_list((select id from public.wish_lists where name = 'Ideas' and household_id = (select v::uuid from tests.vars where k = 'sx_home')), 'a@example.com')$$,
                   'account_needed', 'trial accounts can''t email invitations');
select set_config('request.jwt.claims', '', false);
select tests.ok(public.invite_to_wish_list((select id from public.wish_lists where name = 'Ideas' and household_id = (select v::uuid from tests.vars where k = 'sx_home')), 'a@example.com') is not null,
                'real accounts still can');

-- Only the server can list stale trial accounts, and only unused ones are picked.
select tests.fails($$select public.stale_trial_users()$$, 'permission denied', 'the app can''t list trial accounts');
select tests.fails($$select public.check_location_parent()$$, 'permission denied', 'trigger helpers can''t be called');
reset role;
select tests.ok(has_function_privilege('service_role', 'public.stale_trial_users(integer, integer)', 'execute'), 'the server can');
select tests.ok((select array_agg(u) = array[:old]::uuid[] from public.stale_trial_users(60, 50) u),
                'only the trial account unused for 60 days is picked; real and recently used ones are not');
