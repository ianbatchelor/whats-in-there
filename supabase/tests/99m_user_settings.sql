-- Home layout settings are private to each person.
\set ON_ERROR_STOP 1
\set una '''a1a1a1a1-0000-0000-0000-0000000000f1'''
\set dos '''b2b2b2b2-0000-0000-0000-0000000000f2'''

reset role;
insert into auth.users (id, email) values (:una, 'una.settings@example.com'), (:dos, 'dos.settings@example.com');

set role authenticated;
select tests.login(:una);
insert into public.user_settings (home) values ('{"hidden":["garage"],"order":["bookshelf"]}');
select tests.ok((select home->'hidden' = '["garage"]'::jsonb from public.user_settings where user_id = :una), 'your own Home layout is saved');
update public.user_settings set home = '{"hidden":[]}' where user_id = :una;
select tests.ok((select home = '{"hidden":[]}'::jsonb from public.user_settings), 'and can be changed');
select tests.fails($$insert into public.user_settings (user_id, home) values ('b2b2b2b2-0000-0000-0000-0000000000f2', '{}')$$, 'row-level security', 'cannot save settings for someone else');
select tests.fails($$insert into public.user_settings (home) values ('{}')$$, 'duplicate key', 'one row each');
select tests.fails($$update public.user_settings set home = '[1,2]'$$, 'violates check', 'settings must be an object');

select tests.login(:dos);
select tests.ok((select count(*) = 0 from public.user_settings), 'cannot see anyone else''s settings');
update public.user_settings set home = '{"hidden":["fridge"]}' where user_id = :una;
select tests.login(:una);
select tests.ok((select home = '{"hidden":[]}'::jsonb from public.user_settings), 'cannot change anyone else''s settings');

reset role;
