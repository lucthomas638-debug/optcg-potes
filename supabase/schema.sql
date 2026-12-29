-- Groupes de potes. Les tables sont fermées ; tout passe par les fonctions ci-dessous.
create table public.optcg_groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create table public.optcg_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.optcg_groups(id) on delete cascade,
  secret uuid not null unique default gen_random_uuid(),
  pseudo text not null check (char_length(pseudo) between 1 and 24),
  cards jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create unique index optcg_members_pseudo on public.optcg_members (group_id, lower(pseudo));
alter table public.optcg_groups enable row level security;
alter table public.optcg_members enable row level security;
revoke all on public.optcg_groups, public.optcg_members from public, anon, authenticated;

create function public.optcg_join(p_code text, p_pseudo text, p_cards jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.optcg_groups; s uuid;
begin
  select * into g from public.optcg_groups where code = upper(trim(p_code));
  if g.id is null then raise exception 'groupe_inconnu'; end if;
  if (select count(*) from public.optcg_members where group_id = g.id) >= 30 then raise exception 'groupe_plein'; end if;
  if jsonb_typeof(p_cards) is distinct from 'object' or pg_column_size(p_cards) > 100000 then raise exception 'cartes_invalides'; end if;
  insert into public.optcg_members (group_id, pseudo, cards) values (g.id, trim(p_pseudo), p_cards) returning secret into s;
  return jsonb_build_object('code', g.code, 'secret', s);
exception when unique_violation then raise exception 'pseudo_pris';
end $$;

create function public.optcg_create(p_name text, p_pseudo text, p_cards jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  insert into public.optcg_groups (code, name) values (c, trim(p_name));
  return public.optcg_join(c, p_pseudo, p_cards);
end $$;

create function public.optcg_save(p_secret uuid, p_cards jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_cards) is distinct from 'object' or pg_column_size(p_cards) > 100000 then raise exception 'cartes_invalides'; end if;
  update public.optcg_members set cards = p_cards, updated_at = now() where secret = p_secret;
  if not found then raise exception 'membre_inconnu'; end if;
end $$;

create function public.optcg_state(p_secret uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g uuid;
begin
  select group_id into g from public.optcg_members where secret = p_secret;
  if g is null then raise exception 'membre_inconnu'; end if;
  return (select jsonb_build_object('name', gr.name, 'code', gr.code, 'members',
    (select jsonb_agg(jsonb_build_object('id', m.id, 'pseudo', m.pseudo, 'me', m.secret = p_secret, 'cards', m.cards, 'at', m.updated_at) order by m.pseudo)
     from public.optcg_members m where m.group_id = g))
    from public.optcg_groups gr where gr.id = g);
end $$;

create function public.optcg_leave(p_secret uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.optcg_members where secret = p_secret;
$$;

revoke all on function public.optcg_join(text,text,jsonb), public.optcg_create(text,text,jsonb), public.optcg_save(uuid,jsonb), public.optcg_state(uuid), public.optcg_leave(uuid) from public;
grant execute on function public.optcg_join(text,text,jsonb), public.optcg_create(text,text,jsonb), public.optcg_save(uuid,jsonb), public.optcg_state(uuid), public.optcg_leave(uuid) to anon, authenticated;

-- Catalogue : lecture pour tous, écriture pour personne depuis le site.
create table public.optcg_cards (
  code text primary key, name_en text not null, name_fr text, colors text, category text, rarity text, cost int, power int, counter int,
  types_en text, types_fr text, effect_en text, trigger_en text, effect_fr text, trigger_fr text, fr_official boolean not null default false
);
create index optcg_cards_lookup on public.optcg_cards (cost, power);
alter table public.optcg_cards enable row level security;
create policy "catalogue lisible par tous" on public.optcg_cards for select to anon, authenticated using (true);
revoke all on public.optcg_cards from anon, authenticated;
grant select on public.optcg_cards to anon, authenticated;
