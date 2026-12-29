-- Lots, offres de prix et liste des membres.
create function public.optcg_items_ok(i jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(i) = 'object' and (select count(*) between 1 and 100 and bool_and(k ~ '^(((OP|ST|EB|PRB)[0-9]{2}|P)-[0-9]{3}(_v[0-9]{1,2})?|DON_[a-z0-9-]{1,90})$' and v ~ '^[1-9][0-9]?$') from jsonb_each_text(i) e(k, v));
$$;
create function public.optcg_bases(c text, i jsonb) returns text[] language sql immutable set search_path = '' as $$
  select case when i is null then array[regexp_replace(c, '_v[0-9]+$', '')] else (select array_agg(distinct regexp_replace(k, '_v[0-9]+$', '')) from jsonb_object_keys(i) k) end;
$$;
revoke all on function public.optcg_items_ok(jsonb), public.optcg_bases(text, jsonb) from public, anon;
grant execute on function public.optcg_items_ok(jsonb), public.optcg_bases(text, jsonb) to authenticated;

alter table public.optcg_listings add column items jsonb check (items is null or public.optcg_items_ok(items)), add column title text check (char_length(title) <= 60);
alter table public.optcg_listings add column bases text[] generated always as (public.optcg_bases(card, items)) stored;
create index optcg_listings_bases on public.optcg_listings using gin (bases) where status = 'active';
grant insert (items, title), update (title) on public.optcg_listings to authenticated;
alter table public.optcg_threads add column items jsonb check (items is null or public.optcg_items_ok(items));
alter table public.optcg_messages add column offer int check (offer between 5 and 2000000), add column answer text check (answer in ('attente','oui','non','remplacee'));

create or replace function public.optcg_market(p_codes text[] default null, p_lang text default null, p_state text default null, p_max int default null, p_km int default null,
  p_lat double precision default null, p_lng double precision default null, p_seller uuid default null, p_sort text default 'recent', p_limit int default 40, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); la double precision := p_lat; lo double precision := p_lng;
begin
  if la is null and me is not null then select lat, lng into la, lo from public.optcg_profiles where id = me; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) - 'n' order by q.n), '[]') from (
    select x.*, row_number() over (order by case when p_sort = 'prix' then x.price end, case when p_sort = 'distance' then x.km end nulls last, x.created_at desc) n from (
      select l.id, l.card, l.items, l.title, l.qty, l.price, l.state, l.lang, l.note, l.created_at, l.seller, p.pseudo, p.city, p.dept, l.seller = me as mine,
        case when la is null then null else public.optcg_km(la, lo, p.lat, p.lng) end km
      from public.optcg_listings l join public.optcg_profiles p on p.id = l.seller
      where l.status = 'active' and (p_codes is null or l.bases && p_codes) and (p_lang is null or l.lang = p_lang)
        and (p_state is null or array_position(array['neuve','tres_bon','bon','abimee'], l.state) <= array_position(array['neuve','tres_bon','bon','abimee'], p_state))
        and (p_max is null or l.price <= p_max) and (p_seller is null or l.seller = p_seller)
        and not exists (select 1 from public.optcg_blocks b where (b.blocker = me and b.blocked = l.seller) or (b.blocker = l.seller and b.blocked = me))
    ) x where p_km is null or x.km <= p_km
    order by n limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  ) q);
end $$;
create or replace function public.optcg_prices() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(base, jsonb_build_array(n, m)), '{}') from (select base, sum(qty) n, min(price) m from public.optcg_listings where status = 'active' and items is null group by base) x;
$$;

create function public.optcg_members(p_q text default null, p_sort text default 'recent', p_limit int default 40, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); la real; lo real;
begin
  select lat, lng into la, lo from public.optcg_profiles where id = me; if la is null then raise exception 'non_connecte'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) - 'n' order by q.n), '[]') from (
    select x.*, row_number() over (order by case when p_sort = 'distance' then x.km end, case when p_sort = 'ventes' then -x.sale end, x.created_at desc) n from (
      select p.id, p.pseudo, p.city, p.dept, p.show_cards, p.created_at, public.optcg_km(la, lo, p.lat, p.lng) km,
        (select count(*) from public.optcg_listings l where l.seller = p.id and l.status = 'active') sale,
        case when p.show_cards then (select sum(v::int) from public.optcg_collections c, jsonb_each_text(c.cards) e(k, v) where c.user_id = p.id) end cards
      from public.optcg_profiles p where p.id <> me and (coalesce(p_q, '') = '' or strpos(lower(p.pseudo), lower(p_q)) > 0 or strpos(lower(p.city), lower(p_q)) > 0)
        and not exists (select 1 from public.optcg_blocks b where (b.blocker = me and b.blocked = p.id) or (b.blocker = p.id and b.blocked = me))
    ) x order by n limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) q);
end $$;

-- Offre de prix : sur une annonce, sur des cartes d'une collection visible, ou contre-offre dans une conversation.
create function public.optcg_offer(p_price int, p_body text default '', p_listing uuid default null, p_user uuid default null, p_items jsonb default null, p_thread uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t public.optcg_threads; l public.optcg_listings; other uuid; c jsonb;
begin
  if me is null or not exists (select 1 from public.optcg_profiles where id = me) then raise exception 'non_connecte'; end if;
  if p_price is null or p_price not between 5 and 2000000 or char_length(coalesce(p_body, '')) > 900 then raise exception 'message_invalide'; end if;
  if (select count(*) from public.optcg_messages where sender = me and created_at > now() - interval '10 minutes') >= 30 then raise exception 'trop_messages'; end if;
  if p_thread is not null then
    select * into t from public.optcg_threads where id = p_thread and me in (buyer, seller); if t.id is null then raise exception 'conversation_inconnue'; end if;
    other := case when t.buyer = me then t.seller else t.buyer end;
  elsif p_listing is not null then
    select * into l from public.optcg_listings where id = p_listing and status = 'active'; if l.id is null then raise exception 'annonce_finie'; end if;
    if l.seller = me then raise exception 'ta_propre_annonce'; end if; other := l.seller;
    select * into t from public.optcg_threads where listing_id = l.id and buyer = me;
  else
    if p_user is null or p_user = me or p_items is null or not public.optcg_items_ok(p_items) then raise exception 'message_invalide'; end if; other := p_user;
    select k.cards into c from public.optcg_collections k join public.optcg_profiles p on p.id = k.user_id where k.user_id = p_user and p.show_cards;
    if c is null or exists (select 1 from jsonb_each_text(p_items) e(k, v) where coalesce((c ->> e.k)::int, 0) < e.v::int) then raise exception 'pas_visible'; end if;
    select * into t from public.optcg_threads where listing_id is null and buyer = me and seller = p_user and items = p_items order by last_at desc limit 1;
  end if;
  if exists (select 1 from public.optcg_blocks where (blocker = me and blocked = other) or (blocker = other and blocked = me)) then raise exception 'bloque'; end if;
  if t.id is null then
    if (select count(*) from public.optcg_threads where buyer = me and created_at > now() - interval '1 day') >= 40 then raise exception 'trop_messages'; end if;
    insert into public.optcg_threads (listing_id, card, items, buyer, seller) values (l.id, coalesce(l.card, (select min(k) from jsonb_object_keys(p_items) k)), coalesce(l.items, p_items), me, other) returning * into t;
  end if;
  update public.optcg_messages set answer = 'remplacee' where thread_id = t.id and answer = 'attente';
  insert into public.optcg_messages (thread_id, sender, body, offer, answer) values (t.id, me, coalesce(nullif(trim(p_body), ''), 'Offre de prix'), p_price, 'attente');
  update public.optcg_threads set last_at = now(), buyer_read = case when buyer = me then now() else buyer_read end, seller_read = case when seller = me then now() else seller_read end where id = t.id;
  return t.id;
end $$;
create function public.optcg_answer(p_message bigint, p_yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); m public.optcg_messages; t public.optcg_threads;
begin
  select * into m from public.optcg_messages where id = p_message and answer = 'attente' for update; select * into t from public.optcg_threads where id = m.thread_id;
  if me is null or t.id is null or me not in (t.buyer, t.seller) or m.sender = me then raise exception 'offre_finie'; end if;
  update public.optcg_messages set answer = case when p_yes then 'oui' else 'non' end where id = m.id;
  insert into public.optcg_messages (thread_id, sender, body) values (t.id, me, case when p_yes then 'J’accepte ton offre.' else 'Je refuse ton offre.' end);
  update public.optcg_threads set last_at = now(), buyer_read = case when buyer = me then now() else buyer_read end, seller_read = case when seller = me then now() else seller_read end where id = t.id;
end $$;

create or replace function public.optcg_inbox() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.last_at desc), '[]') from (
    select t.id, t.card, coalesce(t.items, l.items) as items, l.title, t.listing_id, t.last_at, t.seller = auth.uid() as selling, p.id as other, p.pseudo, l.price, l.status, m.body as last, m.offer,
      (select count(*) from public.optcg_messages u where u.thread_id = t.id and u.sender <> auth.uid() and u.created_at > case when t.seller = auth.uid() then t.seller_read else t.buyer_read end) as unread
    from public.optcg_threads t join public.optcg_profiles p on p.id = case when t.seller = auth.uid() then t.buyer else t.seller end left join public.optcg_listings l on l.id = t.listing_id
      left join lateral (select body, offer from public.optcg_messages where thread_id = t.id order by id desc limit 1) m on true
    where auth.uid() in (t.buyer, t.seller) order by t.last_at desc limit 100) q;
$$;
create or replace function public.optcg_open(p_thread uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.optcg_threads set buyer_read = case when buyer = auth.uid() then now() else buyer_read end, seller_read = case when seller = auth.uid() then now() else seller_read end where id = p_thread and auth.uid() in (buyer, seller);
  if not found then raise exception 'conversation_inconnue'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.id), '[]') from (select m.id, m.body, m.offer, m.answer, m.created_at, m.sender = auth.uid() as mine from public.optcg_messages m where m.thread_id = p_thread order by m.id desc limit 200) q);
end $$;
revoke all on function public.optcg_members(text,text,int,int), public.optcg_offer(int,text,uuid,uuid,jsonb,uuid), public.optcg_answer(bigint,boolean) from public, anon, authenticated;
grant execute on function public.optcg_members(text,text,int,int), public.optcg_offer(int,text,uuid,uuid,jsonb,uuid), public.optcg_answer(bigint,boolean) to authenticated;
