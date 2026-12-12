-- Book Clubs: small private groups (friends, family, neighbours) who join by invitation link and
-- see the books each member chooses to share. Books only.
--   * Joining shares nothing. A book shows in a club only after someone who can use its bookshelf
--     shares it there.
--   * Members see the book (title, author, genre, cover), the first name of whoever shared it and
--     whether it's in. Never which shelf or room, notes, other things in the home, or emails.
--   * A rating and review show only when the sharer ticks "share my rating and review".
--   * Up to 50 people a club.
-- Safe to run once. Adds new tables and functions only; nothing existing changes.

create table public.book_clubs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  -- The organiser: makes invitation links, renames the club, takes people out. Handed on when they leave.
  organiser  uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table public.book_club_members (
  club_id   uuid not null references public.book_clubs on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index book_club_members_user_idx on public.book_club_members (user_id);

-- One link per club. Only its hash is kept.
create table public.book_club_invites (
  club_id    uuid primary key references public.book_clubs on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

-- Which books are on which club's shelf, and who put them there.
create table public.book_club_books (
  club_id      uuid not null references public.book_clubs on delete cascade,
  item_id      uuid not null references public.stock_items on delete cascade,
  shared_by    uuid not null references auth.users on delete cascade,
  shared_at    timestamptz not null default now(),
  share_review boolean not null default false,
  primary key (club_id, item_id)
);
create index book_club_books_item_idx on public.book_club_books (item_id);

-- Whether the person signed in is in the club.
create function public.in_book_club(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.book_club_members m where m.club_id = p_club and m.user_id = (select auth.uid()));
$$;

-- People trying the app without an account can look at a club they were invited to, but need an
-- account to start one or share books.
create function public.require_account()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  if coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'is_anonymous')::boolean, false) then
    raise exception 'account_needed' using errcode = 'P0001';
  end if;
  return uid;
end;
$$;

-- Whether the thing is a book: it's on a bookshelf, or in a plain box or "something else" inside one.
create function public.is_book(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stock_items i
    join public.storage_locations l on l.id = i.location_id
    left join public.storage_locations p on p.id = l.parent_id
    where i.id = p_item
      and (l.type::text = 'bookshelf' or (l.type::text in ('box', 'other') and p.type::text = 'bookshelf'))
  );
$$;

alter table public.book_clubs enable row level security;
alter table public.book_club_members enable row level security;
alter table public.book_club_invites enable row level security;
alter table public.book_club_books enable row level security;
revoke all on public.book_clubs, public.book_club_members, public.book_club_invites, public.book_club_books from anon, authenticated;

-- Reading is for members only; every change goes through the functions below.
grant select on public.book_clubs, public.book_club_members, public.book_club_books to authenticated;
create policy book_clubs_select on public.book_clubs for select to authenticated using (public.in_book_club(id));
create policy book_club_members_select on public.book_club_members for select to authenticated using (public.in_book_club(club_id));
create policy book_club_books_select on public.book_club_books for select to authenticated using (public.in_book_club(club_id));
-- book_club_invites is never readable.

-- Starts a club with the person as its organiser and first member.
create function public.create_book_club(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  cid uuid;
begin
  insert into public.book_clubs (name, organiser) values (btrim(p_name), uid) returning id into cid;
  insert into public.book_club_members (club_id, user_id) values (cid, uid);
  return cid;
end;
$$;

create function public.rename_book_club(p_club uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  update public.book_clubs set name = btrim(p_name) where id = p_club and organiser = uid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Ends the club for everyone. Books stay on their shelves at home.
create function public.delete_book_club(p_club uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.book_clubs where id = p_club and organiser = uid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Takes someone out of the club: themselves (leaving), or anyone if the organiser does it. Their
-- shared books come off the club's shelf. If the organiser leaves, the longest-standing member takes
-- over; the last one out ends the club.
create function public.leave_book_club(p_club uuid, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  who uuid := coalesce(p_user, uid);
  org uuid;
  next_org uuid;
begin
  select organiser into org from public.book_clubs where id = p_club for update;
  if not found or not public.in_book_club(p_club) or (who <> uid and org is distinct from uid) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  delete from public.book_club_members where club_id = p_club and user_id = who;
  delete from public.book_club_books where club_id = p_club and shared_by = who;

  if org is null or org = who then
    select m.user_id into next_org from public.book_club_members m
    where m.club_id = p_club order by m.joined_at, m.user_id limit 1;
    if next_org is null then
      delete from public.book_clubs where id = p_club;
    else
      update public.book_clubs set organiser = next_org where id = p_club;
    end if;
  end if;
end;
$$;

-- A new invitation link for the club. Any earlier link stops working. Organiser only.
create function public.make_book_club_link(p_club uuid)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  raw text;
begin
  if not exists (select 1 from public.book_clubs c where c.id = p_club and c.organiser = uid) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  raw := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  return query
    insert into public.book_club_invites as i (club_id, token_hash)
    values (p_club, encode(extensions.digest(raw, 'sha256'), 'hex'))
    on conflict (club_id) do update set token_hash = excluded.token_hash, created_at = now(), expires_at = now() + interval '7 days'
    returning raw, i.expires_at;
end;
$$;

-- Stops the link. People already in the club stay.
create function public.stop_book_club_link(p_club uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  if not exists (select 1 from public.book_clubs c where c.id = p_club and c.organiser = uid) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.book_club_invites where club_id = p_club;
end;
$$;

-- Until when the club's link works, so the organiser can see one is out. Organiser only.
create function public.book_club_link_status(p_club uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select i.expires_at from public.book_club_invites i join public.book_clubs c on c.id = i.club_id
  where i.club_id = p_club and c.organiser = (select auth.uid()) and i.expires_at > now();
$$;

-- What the invitation page shows before someone signs in: the club's name, who runs it, how many
-- books and people. Nothing else.
create function public.book_club_invite_preview(p_token text)
returns table (name text, organiser_name text, books int, people int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name,
         coalesce(p.display_name, 'Someone'),
         (select count(*)::int from public.book_club_books b join public.stock_items s on s.id = b.item_id
          where b.club_id = c.id and s.status = 'in_stock'),
         (select count(*)::int from public.book_club_members m where m.club_id = c.id)
  from public.book_club_invites i
  join public.book_clubs c on c.id = i.club_id
  left join public.profiles p on p.user_id = c.organiser
  where i.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and i.expires_at > now();
$$;

-- Joins the club through its link. Returns the club.
create function public.join_book_club(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
  cid uuid;
begin
  select i.club_id into cid from public.book_club_invites i
  where i.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and i.expires_at > now();
  if cid is null then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  perform 1 from public.book_clubs where id = cid for update;
  if not exists (select 1 from public.book_club_members m where m.club_id = cid and m.user_id = uid) then
    if (select count(*) from public.book_club_members m where m.club_id = cid) >= 50 then
      raise exception 'club_full' using errcode = 'P0001';
    end if;
    insert into public.book_club_members (club_id, user_id) values (cid, uid);
  end if;
  return cid;
end;
$$;

-- The clubs you're in, with how many people and books.
create function public.my_book_clubs()
returns table (id uuid, name text, is_organiser boolean, people int, books int, mine int, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.organiser = (select auth.uid()),
         (select count(*)::int from public.book_club_members m where m.club_id = c.id),
         (select count(*)::int from public.book_club_books b join public.stock_items s on s.id = b.item_id
          where b.club_id = c.id and s.status = 'in_stock'),
         (select count(*)::int from public.book_club_books b join public.stock_items s on s.id = b.item_id
          where b.club_id = c.id and s.status = 'in_stock' and b.shared_by = (select auth.uid())),
         me.joined_at
  from public.book_club_members me
  join public.book_clubs c on c.id = me.club_id
  where me.user_id = (select auth.uid())
  order by me.joined_at;
$$;

-- The people in a club: names only.
create function public.book_club_people(p_club uuid)
returns table (user_id uuid, display_name text, is_organiser boolean, books int, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, coalesce(p.display_name, 'Someone'), c.organiser = m.user_id,
         (select count(*)::int from public.book_club_books b join public.stock_items s on s.id = b.item_id
          where b.club_id = m.club_id and b.shared_by = m.user_id and s.status = 'in_stock'),
         m.joined_at
  from public.book_club_members m
  join public.book_clubs c on c.id = m.club_id
  left join public.profiles p on p.user_id = m.user_id
  where m.club_id = p_club and public.in_book_club(p_club)
  order by m.joined_at;
$$;

-- The club's shelf: only what members may see of each shared book.
create function public.book_club_shelf(p_club uuid)
returns table (
  item_id uuid, title text, author text, genre text, isbn text, cover_id bigint,
  shared_by uuid, owner_name text, available boolean, rating int, review text, shared_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.product_name, s.brand, s.category, s.details->>'isbn', (s.details->>'cover_id')::bigint,
         b.shared_by, coalesce(p.display_name, 'Someone'), s.lent_to is null,
         case when b.share_review then (s.details->>'rating')::int end,
         case when b.share_review then s.details->>'review' end,
         b.shared_at
  from public.book_club_books b
  join public.stock_items s on s.id = b.item_id and s.status = 'in_stock'
  left join public.profiles p on p.user_id = b.shared_by
  where b.club_id = p_club and public.in_book_club(p_club)
  order by s.product_name;
$$;

-- Puts books on a club's shelf (or changes whether their rating and review show). Each must be a
-- book on a shelf the person can use. Returns how many were shared.
create function public.share_books(p_club uuid, p_items uuid[], p_share_review boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_account();
  n int := 0;
  iid uuid;
begin
  if not public.in_book_club(p_club) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  foreach iid in array coalesce(p_items, '{}') loop
    if not exists (select 1 from public.stock_items s where s.id = iid and s.status = 'in_stock' and public.can_use_place(s.location_id))
       or not public.is_book(iid) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    insert into public.book_club_books (club_id, item_id, shared_by, share_review)
    values (p_club, iid, uid, coalesce(p_share_review, false))
    on conflict (club_id, item_id) do update set share_review = excluded.share_review
      where public.book_club_books.shared_by = uid;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Takes books off a club's shelf: your own shares, or books on a shelf you can use.
create function public.unshare_books(p_club uuid, p_items uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.book_club_books b
  using public.stock_items s
  where b.club_id = p_club and b.item_id = any (p_items) and s.id = b.item_id
    and (b.shared_by = uid or public.can_use_place(s.location_id));
end;
$$;

revoke all on function public.in_book_club(uuid), public.require_account(), public.is_book(uuid),
  public.create_book_club(text), public.rename_book_club(uuid, text), public.delete_book_club(uuid),
  public.leave_book_club(uuid, uuid), public.make_book_club_link(uuid), public.stop_book_club_link(uuid),
  public.book_club_link_status(uuid), public.book_club_invite_preview(text), public.join_book_club(text),
  public.my_book_clubs(), public.book_club_people(uuid), public.book_club_shelf(uuid),
  public.share_books(uuid, uuid[], boolean), public.unshare_books(uuid, uuid[]) from public, anon;
grant execute on function public.in_book_club(uuid), public.require_account(), public.is_book(uuid),
  public.create_book_club(text), public.rename_book_club(uuid, text), public.delete_book_club(uuid),
  public.leave_book_club(uuid, uuid), public.make_book_club_link(uuid), public.stop_book_club_link(uuid),
  public.book_club_link_status(uuid), public.join_book_club(text),
  public.my_book_clubs(), public.book_club_people(uuid), public.book_club_shelf(uuid),
  public.share_books(uuid, uuid[], boolean), public.unshare_books(uuid, uuid[]) to authenticated;
grant execute on function public.book_club_invite_preview(text) to anon, authenticated;
