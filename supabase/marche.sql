-- Marché : comptes, collections, annonces, messages. Aucun paiement ne passe par le site.
create table public.optcg_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  pseudo text not null check (pseudo ~ '^[[:alnum:]_.-]{3,20}$'),
  city text not null check (char_length(city) between 1 and 80),
  dept text check (char_length(dept) <= 3),
  lat real not null check (lat between -90 and 90), lng real not null check (lng between -180 and 180), -- centre de la commune, jamais l'adresse
  show_cards boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index optcg_profiles_pseudo on public.optcg_profiles (lower(pseudo));
create table public.optcg_collections (
  user_id uuid primary key references public.optcg_profiles(id) on delete cascade,
  cards jsonb not null default '{}' check (jsonb_typeof(cards) = 'object' and pg_column_size(cards) < 100000),
  updated_at timestamptz not null default now()
);
create table public.optcg_listings (
  id uuid primary key default gen_random_uuid(),
  seller uuid not null references public.optcg_profiles(id) on delete cascade,
  card text not null check (card ~ '^(((OP|ST|EB|PRB)[0-9]{2}|P)-[0-9]{3}(_v[0-9]{1,2})?|DON_[a-z0-9-]{1,90})$'),
  base text generated always as (regexp_replace(card, '_v[0-9]+$', '')) stored,
  qty int not null default 1 check (qty between 1 and 99),
  price int not null check (price between 5 and 2000000), -- en centimes, pour une carte
  state text not null check (state in ('neuve','tres_bon','bon','abimee')),
  lang text not null check (lang in ('fr','en','jp')),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'active' check (status in ('active','sold')),
  created_at timestamptz not null default now()
);
create index optcg_listings_base on public.optcg_listings (base) where status = 'active';
create index optcg_listings_recent on public.optcg_listings (created_at desc) where status = 'active';
create index optcg_listings_seller on public.optcg_listings (seller);
create table public.optcg_threads (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.optcg_listings(id) on delete set null,
  card text not null,
  buyer uuid not null references public.optcg_profiles(id) on delete cascade,
  seller uuid not null references public.optcg_profiles(id) on delete cascade,
  buyer_read timestamptz not null default now(), seller_read timestamptz not null default '-infinity',
  last_at timestamptz not null default now(), created_at timestamptz not null default now(),
  check (buyer <> seller), unique (listing_id, buyer)
);
create index optcg_threads_buyer on public.optcg_threads (buyer, last_at desc);
create index optcg_threads_seller on public.optcg_threads (seller, last_at desc);
create table public.optcg_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.optcg_threads(id) on delete cascade,
  sender uuid not null references public.optcg_profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index optcg_messages_thread on public.optcg_messages (thread_id, id);
create index optcg_messages_sender on public.optcg_messages (sender, created_at desc);
create table public.optcg_blocks (
  blocker uuid not null references public.optcg_profiles(id) on delete cascade,
  blocked uuid not null references public.optcg_profiles(id) on delete cascade,
  primary key (blocker, blocked)
);
create index optcg_blocks_blocked on public.optcg_blocks (blocked);
create table public.optcg_reports (
  id bigint generated always as identity primary key,
  reporter uuid references public.optcg_profiles(id) on delete set null,
  target uuid, listing_id uuid, thread_id uuid,
  reason text not null check (char_length(reason) between 3 and 500),
  created_at timestamptz not null default now()
);
create index optcg_reports_reporter on public.optcg_reports (reporter);

alter table public.optcg_profiles enable row level security;
alter table public.optcg_collections enable row level security;
alter table public.optcg_listings enable row level security;
alter table public.optcg_threads enable row level security;
alter table public.optcg_messages enable row level security;
alter table public.optcg_blocks enable row level security;
alter table public.optcg_reports enable row level security;
revoke all on public.optcg_profiles, public.optcg_collections, public.optcg_listings, public.optcg_threads, public.optcg_messages, public.optcg_blocks, public.optcg_reports from public, anon, authenticated;

-- Chacun gère directement son profil, sa collection et ses annonces. Tout le reste passe par les fonctions.
grant select (id, pseudo, city, dept, show_cards, created_at) on public.optcg_profiles to anon, authenticated;
grant insert (id, pseudo, city, dept, lat, lng, show_cards) on public.optcg_profiles to authenticated;
grant update (pseudo, city, dept, lat, lng, show_cards) on public.optcg_profiles to authenticated;
create policy "profils visibles" on public.optcg_profiles for select to anon, authenticated using (true);
create policy "creer son profil" on public.optcg_profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "modifier son profil" on public.optcg_profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update on public.optcg_collections to authenticated;
create policy "collection : la sienne ou partagee" on public.optcg_collections for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.optcg_profiles p where p.id = user_id and p.show_cards));
create policy "creer sa collection" on public.optcg_collections for insert to authenticated with check (user_id = (select auth.uid()));
create policy "modifier sa collection" on public.optcg_collections for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, delete on public.optcg_listings to authenticated;
grant insert (seller, card, qty, price, state, lang, note) on public.optcg_listings to authenticated;
grant update (qty, price, state, lang, note, status) on public.optcg_listings to authenticated;
create policy "voir ses annonces" on public.optcg_listings for select to authenticated using (seller = (select auth.uid()));
create policy "creer son annonce" on public.optcg_listings for insert to authenticated with check (seller = (select auth.uid()));
create policy "modifier son annonce" on public.optcg_listings for update to authenticated using (seller = (select auth.uid())) with check (seller = (select auth.uid()));
create policy "supprimer son annonce" on public.optcg_listings for delete to authenticated using (seller = (select auth.uid()));

create function public.optcg_listing_limit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.optcg_listings where seller = new.seller and status = 'active') >= 500 then raise exception 'trop_annonces'; end if;
  return new;
end $$;
create trigger optcg_listing_limit before insert on public.optcg_listings for each row execute function public.optcg_listing_limit();

create function public.optcg_km(a1 double precision, o1 double precision, a2 double precision, o2 double precision)
returns int language sql immutable set search_path = '' as $$
  select round(12742 * asin(sqrt(least(1, power(sin(radians(a2 - a1) / 2), 2) + cos(radians(a1)) * cos(radians(a2)) * power(sin(radians(o2 - o1) / 2), 2)))))::int;
$$;

-- Annonces en cours. La position vient du profil de la personne connectée, ou de la ville donnée.
create function public.optcg_market(p_codes text[] default null, p_lang text default null, p_state text default null, p_max int default null, p_km int default null,
  p_lat double precision default null, p_lng double precision default null, p_seller uuid default null, p_sort text default 'recent', p_limit int default 40, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); la double precision := p_lat; lo double precision := p_lng;
begin
  if la is null and me is not null then select lat, lng into la, lo from public.optcg_profiles where id = me; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) - 'n' order by q.n), '[]') from (
    select x.*, row_number() over (order by case when p_sort = 'prix' then x.price end, case when p_sort = 'distance' then x.km end nulls last, x.created_at desc) n from (
      select l.id, l.card, l.qty, l.price, l.state, l.lang, l.note, l.created_at, l.seller, p.pseudo, p.city, p.dept, l.seller = me as mine,
        case when la is null then null else public.optcg_km(la, lo, p.lat, p.lng) end km
      from public.optcg_listings l join public.optcg_profiles p on p.id = l.seller
      where l.status = 'active' and (p_codes is null or l.base = any(p_codes)) and (p_lang is null or l.lang = p_lang)
        and (p_state is null or array_position(array['neuve','tres_bon','bon','abimee'], l.state) <= array_position(array['neuve','tres_bon','bon','abimee'], p_state))
        and (p_max is null or l.price <= p_max) and (p_seller is null or l.seller = p_seller)
        and not exists (select 1 from public.optcg_blocks b where (b.blocker = me and b.blocked = l.seller) or (b.blocker = l.seller and b.blocked = me))
    ) x where p_km is null or x.km <= p_km
    order by n limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  ) q);
end $$;

-- Pour chaque carte en vente : nombre d'exemplaires et prix le plus bas.
create function public.optcg_prices() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(base, jsonb_build_array(n, m)), '{}') from (select base, sum(qty) n, min(price) m from public.optcg_listings where status = 'active' group by base) x;
$$;

create function public.optcg_send(p_body text, p_thread uuid default null, p_listing uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t public.optcg_threads; l public.optcg_listings; other uuid;
begin
  if me is null or not exists (select 1 from public.optcg_profiles where id = me) then raise exception 'non_connecte'; end if;
  if char_length(trim(coalesce(p_body, ''))) not between 1 and 1000 then raise exception 'message_invalide'; end if;
  if (select count(*) from public.optcg_messages where sender = me and created_at > now() - interval '10 minutes') >= 30 then raise exception 'trop_messages'; end if;
  if p_thread is not null then select * into t from public.optcg_threads where id = p_thread and me in (buyer, seller); if t.id is null then raise exception 'conversation_inconnue'; end if;
  else
    select * into l from public.optcg_listings where id = p_listing and status = 'active'; if l.id is null then raise exception 'annonce_finie'; end if;
    if l.seller = me then raise exception 'ta_propre_annonce'; end if;
    select * into t from public.optcg_threads where listing_id = l.id and buyer = me;
  end if;
  other := case when t.id is null then l.seller when t.buyer = me then t.seller else t.buyer end;
  if exists (select 1 from public.optcg_blocks where (blocker = me and blocked = other) or (blocker = other and blocked = me)) then raise exception 'bloque'; end if;
  if t.id is null then
    if (select count(*) from public.optcg_threads where buyer = me and created_at > now() - interval '1 day') >= 40 then raise exception 'trop_messages'; end if;
    insert into public.optcg_threads (listing_id, card, buyer, seller) values (l.id, l.card, me, l.seller) returning * into t;
  end if;
  insert into public.optcg_messages (thread_id, sender, body) values (t.id, me, trim(p_body));
  update public.optcg_threads set last_at = now(), buyer_read = case when buyer = me then now() else buyer_read end, seller_read = case when seller = me then now() else seller_read end where id = t.id;
  return t.id;
end $$;

create function public.optcg_inbox() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.last_at desc), '[]') from (
    select t.id, t.card, t.last_at, t.seller = auth.uid() as selling, p.id as other, p.pseudo, l.price, l.status,
      (select m.body from public.optcg_messages m where m.thread_id = t.id order by m.id desc limit 1) as last,
      (select count(*) from public.optcg_messages m where m.thread_id = t.id and m.sender <> auth.uid() and m.created_at > case when t.seller = auth.uid() then t.seller_read else t.buyer_read end) as unread
    from public.optcg_threads t join public.optcg_profiles p on p.id = case when t.seller = auth.uid() then t.buyer else t.seller end left join public.optcg_listings l on l.id = t.listing_id
    where auth.uid() in (t.buyer, t.seller) order by t.last_at desc limit 100) q;
$$;

create function public.optcg_open(p_thread uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.optcg_threads set buyer_read = case when buyer = auth.uid() then now() else buyer_read end, seller_read = case when seller = auth.uid() then now() else seller_read end where id = p_thread and auth.uid() in (buyer, seller);
  if not found then raise exception 'conversation_inconnue'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.id), '[]') from (select m.id, m.body, m.created_at, m.sender = auth.uid() as mine from public.optcg_messages m where m.thread_id = p_thread order by m.id desc limit 200) q);
end $$;

create function public.optcg_block(p_user uuid, p_on boolean default true) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_user = auth.uid() then raise exception 'non_connecte'; end if;
  if p_on then insert into public.optcg_blocks values (auth.uid(), p_user) on conflict do nothing; else delete from public.optcg_blocks where blocker = auth.uid() and blocked = p_user; end if;
end $$;

create function public.optcg_report(p_reason text, p_target uuid default null, p_listing uuid default null, p_thread uuid default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if (select count(*) from public.optcg_reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 20 then raise exception 'trop_messages'; end if;
  insert into public.optcg_reports (reporter, target, listing_id, thread_id, reason) values (auth.uid(), p_target, p_listing, p_thread, trim(p_reason));
end $$;

-- Efface le compte et tout ce qui va avec.
create function public.optcg_delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin if auth.uid() is null then raise exception 'non_connecte'; end if; delete from auth.users where id = auth.uid(); end $$;

revoke all on function public.optcg_listing_limit(), public.optcg_km(double precision,double precision,double precision,double precision), public.optcg_market(text[],text,text,int,int,double precision,double precision,uuid,text,int,int), public.optcg_prices(), public.optcg_send(text,uuid,uuid), public.optcg_inbox(), public.optcg_open(uuid), public.optcg_block(uuid,boolean), public.optcg_report(text,uuid,uuid,uuid), public.optcg_delete_me() from public, anon, authenticated;
grant execute on function public.optcg_market(text[],text,text,int,int,double precision,double precision,uuid,text,int,int), public.optcg_prices() to anon, authenticated;
grant execute on function public.optcg_send(text,uuid,uuid), public.optcg_inbox(), public.optcg_open(uuid), public.optcg_block(uuid,boolean), public.optcg_report(text,uuid,uuid,uuid), public.optcg_delete_me() to authenticated;
