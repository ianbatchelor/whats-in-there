-- Android phones: Google's notification addresses are kept exactly as given, next to iPhone ones.
\set ON_ERROR_STOP 1
\set andy '''f3f3f3f3-0000-0000-0000-0000000000a1'''
\set fcm  '''dKq3Zx_9-AbC:APA91bHx_Long-Token_With_CAPS_and-dashes_0123456789'''

reset role;
insert into auth.users (id, email) values (:andy, 'andy@example.com');

set role authenticated;
select tests.login(:andy);
select public.register_push_device(:fcm, 'android');
select tests.ok((select token = :fcm and platform = 'android' from public.push_devices), 'an Android token keeps its capitals');
select public.register_push_device(upper(repeat('d', 64)));
select tests.ok((select count(*) = 1 from public.push_devices where token = repeat('d', 64) and platform = 'ios'), 'an iPhone token still defaults to ios, lower case');
select tests.fails($$select public.register_push_device('not a token!', 'android')$$, 'check', 'odd characters are refused');
select tests.fails($$select public.register_push_device(repeat('e', 64), 'android')$$, 'check', 'an Apple-shaped token cannot be marked android');
select tests.fails($$select public.register_push_device(repeat('f', 64), 'windows')$$, 'check', 'only iPhone and Android');
select public.forget_push_device(:fcm);
select tests.ok((select count(*) = 1 from public.push_devices), 'signing out forgets the Android phone');
select public.forget_push_device(repeat('d', 64));
reset role;
