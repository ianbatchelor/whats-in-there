-- Family jobs: repeating jobs and "I'll do it" on list entries, for home and family alike.
\set ON_ERROR_STOP 1
\set ian   '''e7e7e7e7-0000-0000-0000-00000000000a'''
\set shel  '''e7e7e7e7-0000-0000-0000-00000000000b'''
\set molly '''e7e7e7e7-0000-0000-0000-00000000000c'''
\set pal   '''e7e7e7e7-0000-0000-0000-00000000000d'''

reset role;
insert into auth.users (id, email) values (:ian, 'ji@example.com'), (:shel, 'js@example.com'), (:molly, 'jm@example.com'), (:pal, 'jp@example.com');

set role authenticated;
select tests.login(:ian);
insert into tests.vars values ('fj', public.create_household('Jobs House')::text);
insert into tests.vars select 'fj_fam', token from public.create_invitation((select v::uuid from tests.vars where k = 'fj'), 'family');
insert into tests.vars select 'fj_home', token from public.create_invitation((select v::uuid from tests.vars where k = 'fj'));
select tests.login(:shel);
select public.accept_invitation((select v from tests.vars where k = 'fj_home'));
select tests.login(:molly);
select public.accept_invitation((select v from tests.vars where k = 'fj_fam'));

-- Michele makes the family jobs list and adds a job that comes round every autumn.
select tests.login(:shel);
insert into public.lists (title, kind, visibility, household_id, category) values ('Family jobs', 'todo', 'family', (select v::uuid from tests.vars where k = 'fj'), 'household');
insert into public.list_entries (list_id, text, repeat) select id, 'Clear the gutters', 'autumn' from public.lists where title = 'Family jobs';
insert into public.list_entries (list_id, text) select id, 'Fix the gate' from public.lists where title = 'Family jobs';
select tests.fails($$insert into public.list_entries (list_id, text, repeat) select id, 'Odd', 'm13' from public.lists where title = 'Family jobs'$$,
                   'check', 'only seasons and months 1-12 repeat');

-- Molly (family, own home) sees it and says she'll do it.
select tests.login(:molly);
select tests.ok((select count(*) = 2 from public.list_entries), 'family see the jobs');
update public.list_entries set claimed_by = :molly where text = 'Fix the gate';
select tests.ok((select claimed_by = :molly from public.list_entries where text = 'Fix the gate'), 'family can say they''ll do one');
select tests.fails($$update public.list_entries set claimed_by = 'e7e7e7e7-0000-0000-0000-00000000000a' where text = 'Clear the gutters'$$,
                   'only say you''ll do a job yourself', 'nobody can sign someone else up');
update public.list_entries set repeat = 'm3' where text = 'Clear the gutters';
update public.list_entries set repeat = 'autumn' where text = 'Clear the gutters';
select tests.ok((select repeat = 'autumn' from public.list_entries where text = 'Clear the gutters'), 'family can change when a job comes round');

-- Done: it's nobody's any more, and who did it is recorded.
update public.list_entries set done_at = now() where text = 'Fix the gate';
select tests.ok((select claimed_by is null and done_by = :molly from public.list_entries where text = 'Fix the gate'), 'done clears the claim');

-- A repeating job, ticked off again later, records the new time and person.
reset role;
alter table public.list_entries disable trigger list_entries_stamp;
update public.list_entries set done_at = now() - interval '1 year', done_by = :ian where text = 'Clear the gutters';
alter table public.list_entries enable trigger list_entries_stamp;
set role authenticated;
select tests.login(:shel);
update public.list_entries set done_at = now() where text = 'Clear the gutters';
select tests.ok((select done_at > now() - interval '1 minute' and done_by = :shel from public.list_entries where text = 'Clear the gutters'),
                'a repeating job ticked off again gets the new time');
-- A one-off job keeps its first tick.
reset role;
alter table public.list_entries disable trigger list_entries_stamp;
update public.list_entries set done_at = now() - interval '1 day' where text = 'Fix the gate';
alter table public.list_entries enable trigger list_entries_stamp;
set role authenticated;
update public.list_entries set done_at = now() where text = 'Fix the gate';
select tests.ok((select done_at < now() - interval '1 hour' and done_by = :molly from public.list_entries where text = 'Fix the gate'),
                'a one-off job keeps when it was first done');
-- Anyone can say "not me" to their own claim, or clear one.
update public.list_entries set done_at = null, claimed_by = :shel where text = 'Fix the gate';
update public.list_entries set claimed_by = null where text = 'Fix the gate';
select tests.ok((select claimed_by is null from public.list_entries where text = 'Fix the gate'), 'a claim can be let go');

select tests.login(:pal);
select tests.ok((select count(*) = 0 from public.list_entries), 'strangers see no jobs');
update public.list_entries set claimed_by = :pal;
select tests.login(:shel);
select tests.ok((select count(*) = 0 from public.list_entries where claimed_by is not null), 'or claim them');

-- Pick people: Michele picks exactly who sees a list from home and family.
select tests.login(:shel);
insert into public.lists (title, kind, visibility) values ('Picked jobs', 'todo', 'group');
select tests.ok(public.set_list_people((select id from public.lists where title = 'Picked jobs'), array[:molly, :pal]::uuid[]) = 1,
                'only people from home or family can be picked');
select tests.login(:molly);
select tests.ok((select count(*) = 1 from public.lists where title = 'Picked jobs'), 'Molly was picked and sees it');
select tests.fails($$select public.set_list_people((select id from public.lists where title = 'Picked jobs'), '{}')$$, 'not_found', 'only the owner picks');
select tests.login(:ian);
select tests.ok((select count(*) = 0 from public.lists where title = 'Picked jobs'), 'Ian wasn''t picked');
select tests.login(:pal);
select tests.ok((select count(*) = 0 from public.lists where title = 'Picked jobs'), 'nor a stranger');
select tests.login(:shel);
select tests.ok(public.set_list_people((select id from public.lists where title = 'Picked jobs'), array[:ian]::uuid[]) = 1, 'picks can change');
select tests.login(:molly);
select tests.ok((select count(*) = 0 from public.lists where title = 'Picked jobs'), 'unpicked, Molly stops seeing it');
select tests.login(:ian);
select tests.ok((select count(*) = 1 from public.lists where title = 'Picked jobs'), 'and Ian sees it');

-- Every day, week or month.
select tests.login(:shel);
insert into public.list_entries (list_id, text, repeat) select id, 'Feed the cat', 'daily' from public.lists where title = 'Family jobs';
insert into public.list_entries (list_id, text, repeat) select id, 'Bins out', 'weekly' from public.lists where title = 'Family jobs';
insert into public.list_entries (list_id, text, repeat) select id, 'Check the smoke alarms', 'monthly' from public.lists where title = 'Family jobs';
select tests.ok((select count(*) = 3 from public.list_entries where repeat in ('daily', 'weekly', 'monthly')), 'jobs can come round every day, week or month');
select tests.fails($$insert into public.list_entries (list_id, text, repeat) select id, 'Odd', 'hourly' from public.lists where title = 'Family jobs'$$,
                   'check', 'but not every hour');
