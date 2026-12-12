-- Brings the App Store demo household up to date (run after demo-account.sql, 2026-12 onwards):
--   * registers it for the nightly date slide (migration 20261212000007_demo_fresh.sql), and slides it
--     forward to today once;
--   * gives the fridge a realistic "Use soon" (one thing past its date, two to use soon);
--   * adds a bookshelf, a wine rack, and a Book Club with a made-up second member, Priya, who has
--     asked to borrow one of Sam's books and is lending Sam one of hers.
-- Priya's email ends in .invalid, a domain that can never receive mail, so nobody can sign in as her.
-- Safe to run again: each part skips itself if it's already there.
do $$
declare
  demo_email text := 'appreview@seewhatsinhere.com';
  friend_email text := 'priya@demo.invalid';
  uid uuid; hid uuid; pid uuid; phid uuid;
  shelf uuid; pshelf uuid; rack uuid; club uuid;
  item record; new_id uuid;
  klara uuid; hamnet uuid;
begin
  select id into uid from auth.users where email = demo_email;
  select household_id into hid from public.household_members where user_id = uid and role = 'owner';
  if hid is null then raise exception 'Run demo-account.sql first'; end if;

  -- 1. Slide everything forward from the last time anyone used it, once.
  if not exists (select 1 from public.demo_households where household_id = hid) then
    insert into public.demo_households (household_id, last_slid)
    values (hid, coalesce((select max(created_at)::date from public.stock_movements where household_id = hid), current_date));
    perform public.slide_demo_dates();
  end if;

  -- 2. A believable "Use soon": yoghurt just past, milk and eggs soon, the rest fine.
  update public.storage_locations set type = 'freezer' where household_id = hid and name = 'Garage freezer';
  update public.stock_items set use_by_date = current_date - 1 where household_id = hid and product_name = 'Greek yoghurt' and status = 'in_stock';
  update public.stock_items set use_by_date = current_date + 2 where household_id = hid and product_name = 'Semi-skimmed milk' and status = 'in_stock';
  update public.stock_items set best_before_date = current_date + 4 where household_id = hid and product_name = 'Free-range eggs' and status = 'in_stock';
  update public.stock_items set best_before_date = current_date + 18 where household_id = hid and product_name = 'Mature cheddar' and status = 'in_stock';

  -- 3. Bookshelf.
  if not exists (select 1 from public.storage_locations where household_id = hid and type = 'bookshelf') then
    insert into public.storage_locations (household_id, name, type, sort_order, created_by, created_at)
    values (hid, 'Living room bookshelf', 'bookshelf', 7, uid, now() - interval '20 days') returning id into shelf;
    for item in select * from (values
      ('Klara and the Sun', 'Kazuo Ishiguro', 'Fiction', '{"reading":"finished","rating":"5","read_again":"yes","review":"Quietly heartbreaking. Klara is one of the best narrators I''ve read."}'::jsonb, 60, -18, null::text, null::int),
      ('The Thursday Murder Club', 'Richard Osman', 'Crime', '{"reading":"finished","rating":"4","review":"Great fun, perfect for a cold weekend."}'::jsonb, 90, -40, null, null),
      ('Piranesi', 'Susanna Clarke', 'Fantasy', '{"reading":"finished","rating":"5"}'::jsonb, 120, -70, 'Jo', 12),
      ('Lessons in Chemistry', 'Bonnie Garmus', 'Fiction', '{"reading":"reading"}'::jsonb, 9, null, null, null),
      ('Small Things Like These', 'Claire Keegan', 'Fiction', '{"reading":"finished","rating":"4"}'::jsonb, 30, -25, null, null),
      ('The Salt Path', 'Raynor Winn', 'Memoir', '{"reading":"unread"}'::jsonb, null, null, null, null)
    ) as t(title, author, genre, details, started_ago, finished_ago, lent_to, lent_ago)
    loop
      insert into public.stock_items (household_id, location_id, product_name, brand, category, quantity, unit, details,
                                      lent_to, lent_on, added_at, added_by)
      values (hid, shelf, item.title, item.author, item.genre, 1, 'item',
              item.details
                || case when item.started_ago is not null then jsonb_build_object('started_on', to_char(current_date - item.started_ago, 'YYYY-MM-DD')) else '{}' end
                || case when item.finished_ago is not null then jsonb_build_object('finished_on', to_char(current_date + item.finished_ago, 'YYYY-MM-DD')) else '{}' end,
              item.lent_to, case when item.lent_to is not null then current_date - item.lent_ago end,
              now() - interval '20 days', uid)
      returning id into new_id;
      insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, created_at)
      values (hid, new_id, uid, 'add', 1, 1, now() - interval '20 days');
      if item.title = 'Klara and the Sun' then klara := new_id; end if;
    end loop;
  end if;

  -- 4. Wine rack.
  if not exists (select 1 from public.storage_locations where household_id = hid and type = 'wine') then
    insert into public.storage_locations (household_id, name, type, sort_order, created_by, created_at)
    values (hid, 'Wine rack', 'wine', 8, uid, now() - interval '20 days') returning id into rack;
    for item in select * from (values
      ('Rioja Reserva', 'Marqués de Riscal', 2019::int2, 'red', 'Tempranillo', 'Rioja', 2024::int2, 2030::int2, 2, null::text),
      ('Sancerre', 'Henri Bourgeois', 2023::int2, 'white', 'Sauvignon Blanc', 'Loire', 2024::int2, 2027::int2, 1, null),
      ('Châteauneuf-du-Pape', 'Domaine du Vieux Télégraphe', 2018::int2, 'red', 'Grenache blend', 'Rhône', 2023::int2, 2033::int2, 1, 'Our anniversary'),
      ('Nyetimber Classic Cuvée', 'Nyetimber', null::int2, 'sparkling', 'Chardonnay blend', 'England', null::int2, null::int2, 2, 'Christmas Day')
    ) as t(name, maker, vintage, colour, grape, region, dfrom, duntil, qty, saved_for)
    loop
      insert into public.stock_items (household_id, location_id, product_name, brand, quantity, unit, vintage, wine_colour, grape, region,
                                      drink_from, drink_until, saved_for, added_at, added_by)
      values (hid, rack, item.name, item.maker, item.qty, 'item', item.vintage, item.colour, item.grape, item.region,
              item.dfrom, item.duntil, item.saved_for, now() - interval '15 days', uid)
      returning id into new_id;
      insert into public.stock_movements (household_id, stock_item_id, actor_user_id, action, quantity_delta, quantity_after, created_at)
      values (hid, new_id, uid, 'add', item.qty, item.qty, now() - interval '15 days');
    end loop;
  end if;

  -- 5. Priya, a made-up friend with her own small bookshelf.
  select id into pid from auth.users where email = friend_email;
  if pid is null then
    -- No password, no sign-in method: just a name the demo can show.
    insert into auth.users (id, email) values (gen_random_uuid(), friend_email) returning id into pid;
  end if;
  update public.profiles set display_name = 'Priya' where user_id = pid;
  select household_id into phid from public.household_members where user_id = pid;
  if phid is null then
    insert into public.households (name, created_by) values ('Priya''s flat', pid) returning id into phid;
    insert into public.household_members (household_id, user_id, role) values (phid, pid, 'owner');
    insert into public.storage_locations (household_id, name, type, sort_order, created_by) values (phid, 'Bookcase', 'bookshelf', 1, pid) returning id into pshelf;
    for item in select * from (values
      ('Hamnet', 'Maggie O''Farrell', 'Historical', '{"reading":"finished","rating":"5","review":"Devastating and beautiful."}'::jsonb),
      ('Tomorrow, and Tomorrow, and Tomorrow', 'Gabrielle Zevin', 'Fiction', '{"reading":"finished","rating":"4"}'::jsonb),
      ('The Midnight Library', 'Matt Haig', 'Fiction', '{"reading":"finished","rating":"3"}'::jsonb)
    ) as t(title, author, genre, details)
    loop
      insert into public.stock_items (household_id, location_id, product_name, brand, category, quantity, unit, details, added_at, added_by)
      values (phid, pshelf, item.title, item.author, item.genre, 1, 'item', item.details, now() - interval '20 days', pid)
      returning id into new_id;
      if item.title = 'Hamnet' then hamnet := new_id; end if;
    end loop;
    insert into public.demo_households (household_id) values (phid) on conflict do nothing;
  end if;

  select id into klara from public.stock_items where household_id = hid and product_name = 'Klara and the Sun' and status = 'in_stock' limit 1;
  select id into hamnet from public.stock_items where household_id = phid and product_name = 'Hamnet' and status = 'in_stock' limit 1;

  -- 6. The Book Club, with both shelves shared, one ask waiting and one book on loan to Sam.
  if not exists (select 1 from public.book_clubs where organiser = uid) and klara is not null and hamnet is not null then
    insert into public.book_clubs (name, organiser, created_at) values ('Riverside readers', uid, now() - interval '14 days') returning id into club;
    insert into public.book_club_members (club_id, user_id, joined_at) values
      (club, uid, now() - interval '14 days'), (club, pid, now() - interval '13 days');
    insert into public.book_club_books (club_id, item_id, shared_by, shared_at, share_review)
      select club, s.id, s.added_by, now() - interval '13 days', true
      from public.stock_items s
      where s.status = 'in_stock'
        and (s.location_id = (select id from public.storage_locations where household_id = hid and type = 'bookshelf' limit 1)
             or s.location_id = (select id from public.storage_locations where household_id = phid and type = 'bookshelf' limit 1))
        and s.product_name <> 'The Salt Path';
    insert into public.loan_requests (club_id, item_id, requester, owner, message, status, created_at)
      values (club, klara, pid, uid, 'Loved your review, could I borrow it after Christmas?', 'asked', now() - interval '1 day');
    insert into public.loan_requests (club_id, item_id, requester, owner, status, created_at, answered_at, answered_by)
      values (club, hamnet, uid, pid, 'yes', now() - interval '6 days', now() - interval '5 days', pid);
    update public.stock_items set lent_to = 'Sam', lent_on = current_date - 5, lent_to_user = uid where id = hamnet;
  end if;

  raise notice 'Demo household brought up to date for %', demo_email;
end;
$$;
