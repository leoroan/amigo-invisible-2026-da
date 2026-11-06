-- ============================================================================
-- Amigo Invisible - Supabase Schema (CORREGIDO)
-- ============================================================================

create extension if not exists "uuid-ossp";

-- ============================================================================
-- 1. TABLAS
-- ============================================================================
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  alias text null,
  avatar_url text null,
  created_at timestamptz default now()
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_code text unique not null,
  event_datetime timestamptz not null,
  location text not null,
  gift_min_value numeric not null,
  gift_max_value numeric not null,
  created_by uuid not null references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  constraint gift_value_check check (gift_max_value >= gift_min_value)
);

create table if not exists event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz default now(),
  unique(event_id, user_id)
);

create table if not exists wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  description text,
  url text,
  image_url text,
  estimated_value numeric,
  created_at timestamptz default now()
);

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  giver_id uuid not null references profiles(id),
  receiver_id uuid not null references profiles(id),
  created_at timestamptz default now(),
  unique(event_id, giver_id),
  unique(event_id, receiver_id),
  constraint no_self_assignment check (giver_id <> receiver_id)
);

-- ============================================================================
-- 2. ÍNDICES
-- ============================================================================
create index if not exists idx_event_members_event_id on event_members(event_id);
create index if not exists idx_event_members_user_id  on event_members(user_id);
create index if not exists idx_wishlist_items_user_id on wishlist_items(user_id);
create index if not exists idx_assignments_event_id   on assignments(event_id);
create index if not exists idx_assignments_giver_id   on assignments(giver_id);
create index if not exists idx_assignments_receiver_id on assignments(receiver_id);
create index if not exists idx_events_created_by      on events(created_by);
-- Índices compuestos para consultas de asignaciones
create index if not exists idx_assignments_event_giver   on assignments(event_id, giver_id);
create index if not exists idx_assignments_event_receiver on assignments(event_id, receiver_id);
-- ============================================================================
-- 3. HELPERS SECURITY DEFINER (rompen recursión de RLS)
-- ============================================================================
create or replace function public.is_event_member(p_event_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.event_members
    where event_id = p_event_id and user_id = auth.uid()
  );
$$;

create or replace function public.shares_event_with(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.event_members em1
    join public.event_members em2 on em1.event_id = em2.event_id
    where em1.user_id = auth.uid()
      and em2.user_id = p_user_id
  );
$$;

-- ============================================================================
-- 4. RLS
-- ============================================================================
alter table profiles       enable row level security;
alter table events         enable row level security;
alter table event_members  enable row level security;
alter table wishlist_items enable row level security;
alter table assignments    enable row level security;

-- --- profiles ---
drop policy if exists "profiles_select_own_or_shared_event" on profiles;
create policy "profiles_select_own_or_shared_event"
  on profiles for select to authenticated
  using (auth.uid() = id or public.shares_event_with(id));

drop policy if exists "profiles_update_owner" on profiles;
create policy "profiles_update_owner"
  on profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_insert_trigger_only" on profiles;
create policy "profiles_insert_trigger_only"
  on profiles for insert to authenticated with check (false);

-- --- events ---
drop policy if exists "events_select_members" on events;
create policy "events_select_members"
  on events for select to authenticated
  using (public.is_event_member(id));

drop policy if exists "events_insert_authenticated" on events;
create policy "events_insert_authenticated"
  on events for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "events_update_creator" on events;
create policy "events_update_creator"
  on events for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

drop policy if exists "events_delete_creator" on events;
create policy "events_delete_creator"
  on events for delete to authenticated
  using (created_by = auth.uid());

-- --- event_members ---
drop policy if exists "event_members_select_same_event" on event_members;
create policy "event_members_select_same_event"
  on event_members for select to authenticated
  using (public.is_event_member(event_id));

drop policy if exists "event_members_insert_own" on event_members;
create policy "event_members_insert_own"
  on event_members for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "event_members_delete_own_or_creator" on event_members;
create policy "event_members_delete_own_or_creator"
  on event_members for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from events e
      where e.id = event_members.event_id
        and e.created_by = auth.uid()
    )
  );

-- --- wishlist_items ---
drop policy if exists "wishlist_select_owner_or_assigned_giver" on wishlist_items;
create policy "wishlist_select_owner_or_assigned_giver"
  on wishlist_items for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from assignments a
      where a.receiver_id = wishlist_items.user_id
        and a.giver_id = auth.uid()
    )
  );

drop policy if exists "wishlist_insert_owner" on wishlist_items;
create policy "wishlist_insert_owner"
  on wishlist_items for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "wishlist_update_owner" on wishlist_items;
create policy "wishlist_update_owner"
  on wishlist_items for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "wishlist_delete_owner" on wishlist_items;
create policy "wishlist_delete_owner"
  on wishlist_items for delete to authenticated
  using (user_id = auth.uid());

-- --- assignments ---
drop policy if exists "assignments_select_giver_or_revealed_receiver" on assignments;
create policy "assignments_select_giver_or_revealed_receiver"
  on assignments for select to authenticated
  using (
    giver_id = auth.uid()
    or (
      receiver_id = auth.uid()
      and now() >= (select event_datetime from events where id = assignments.event_id)
    )
  );

drop policy if exists "assignments_insert_blocked" on assignments;
create policy "assignments_insert_blocked"
  on assignments for insert to authenticated with check (false);

drop policy if exists "assignments_update_blocked" on assignments;
create policy "assignments_update_blocked"
  on assignments for update to authenticated
  using (false) with check (false);

drop policy if exists "assignments_delete_blocked" on assignments;
create policy "assignments_delete_blocked"
  on assignments for delete to authenticated using (false);

-- ============================================================================
-- 5. TRIGGER: crear profile al registrarse
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, first_name, last_name, alias, avatar_url, created_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    null, null, now()
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- 6. FUNCIONES RPC
-- ============================================================================
create or replace function public.join_event(p_code text)
returns setof events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
  v_member_count int;
begin
  select id into v_event_id from public.events where event_code = p_code;
  if not found then
    raise exception 'El código de evento no existe.';
  end if;

  select count(*) into v_member_count
  from public.event_members
  where event_id = v_event_id and user_id = auth.uid();

  if v_member_count > 0 then
    raise exception 'Ya eres miembro de este evento.';
  end if;

  -- Prevent joining after draw
  select count(*) into v_member_count
  from public.assignments
  where event_id = v_event_id;

  if v_member_count > 0 then
    raise exception 'El sorteo ya se realizó. No se pueden agregar más participantes.';
  end if;

  insert into public.event_members (event_id, user_id)
  values (v_event_id, auth.uid());

  return query select * from public.events where id = v_event_id;
end;
$$;

create or replace function public.create_event(
  p_name text,
  p_event_datetime timestamptz,
  p_location text,
  p_gift_min_value numeric,
  p_gift_max_value numeric
)
returns events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_code text;
  v_new_event  events%rowtype;
  v_exists     int;
  i            int := 0;
begin
  loop
    v_event_code := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 8));
    select count(*) into v_exists from public.events where event_code = v_event_code;
    exit when v_exists = 0;
    i := i + 1;
    if i > 100 then
      raise exception 'No se pudo generar un código único después de 100 intentos.';
    end if;
  end loop;

  insert into public.events
    (name, event_code, event_datetime, location, gift_min_value, gift_max_value, created_by)
  values
    (p_name, v_event_code, p_event_datetime, p_location, p_gift_min_value, p_gift_max_value, auth.uid())
  returning * into v_new_event;

  insert into public.event_members (event_id, user_id)
  values (v_new_event.id, auth.uid());

  return v_new_event;
end;
$$;

create or replace function public.run_draw(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created_by       uuid;
  v_member_count     int;
  v_assignment_count int;
  v_member_ids       uuid[];
  v_shuffled         uuid[];
  v_tmp              uuid;
  v_rand_idx         int;
  v_loop_i           int;
  v_arr_len          int;
  v_receiver         uuid;
begin
  select created_by into v_created_by from public.events where id = p_event_id;
  if not found then raise exception 'Evento no encontrado.'; end if;
  if v_created_by <> auth.uid() then
    raise exception 'Solo el creador del evento puede ejecutar el sorteo.';
  end if;

  select count(*) into v_member_count
  from public.event_members where event_id = p_event_id;
  if v_member_count < 2 then
    raise exception 'Se necesitan al menos 2 miembros para realizar el sorteo.';
  end if;

  select count(*) into v_assignment_count
  from public.assignments where event_id = p_event_id;
  if v_assignment_count > 0 then
    raise exception 'Ya existe un sorteo para este evento. No se puede repetir.';
  end if;

  select array_agg(user_id) into v_member_ids
  from public.event_members where event_id = p_event_id;

  v_arr_len  := array_length(v_member_ids, 1);
  v_shuffled := v_member_ids;

  -- Fisher-Yates
  for v_loop_i in reverse v_arr_len..2 loop
    v_rand_idx := floor(random() * v_loop_i + 1)::int;
    v_tmp := v_shuffled[v_rand_idx];
    v_shuffled[v_rand_idx] := v_shuffled[v_loop_i];
    v_shuffled[v_loop_i]   := v_tmp;
  end loop;

  for v_loop_i in 1..v_arr_len loop
    if v_loop_i = v_arr_len then
      v_receiver := v_shuffled[1];
    else
      v_receiver := v_shuffled[v_loop_i + 1];
    end if;

    insert into public.assignments (event_id, giver_id, receiver_id)
    values (p_event_id, v_shuffled[v_loop_i], v_receiver);
  end loop;
end;
$$;

create or replace function public.get_my_assignment(p_event_id uuid)
returns table (
  id uuid,
  event_id uuid,
  giver_id uuid,
  receiver_id uuid,
  created_at timestamptz,
  receiver_first_name text,
  receiver_last_name text,
  receiver_alias text,
  receiver_avatar_url text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select
    a.id, a.event_id, a.giver_id, a.receiver_id, a.created_at,
    p_receiver.first_name, p_receiver.last_name,
    p_receiver.alias, p_receiver.avatar_url
  from public.assignments a
  join public.profiles p_receiver on p_receiver.id = a.receiver_id
  where a.event_id = p_event_id
    and a.giver_id = auth.uid();
end;
$$;

create or replace function public.reveal_event(p_event_id uuid)
returns table (
  giver_name     text,
  receiver_name  text,
  giver_alias    text,
  receiver_alias text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_datetime timestamptz;
begin
  select event_datetime into v_event_datetime from public.events where id = p_event_id;
  if not found then raise exception 'Evento no encontrado.'; end if;
  if now() < v_event_datetime then
    raise exception 'El evento aún no ha ocurrido. No se puede revelar.';
  end if;

  return query
  select
    coalesce(p_g.alias, p_g.first_name || ' ' || p_g.last_name),
    coalesce(p_r.alias, p_r.first_name || ' ' || p_r.last_name),
    p_g.alias,
    p_r.alias
  from public.assignments a
  join public.profiles p_g on p_g.id = a.giver_id
  join public.profiles p_r on p_r.id = a.receiver_id
  where a.event_id = p_event_id
  order by 1;
end;
$$;

-- 6.6 cancel_draw(p_event_id UUID) → cancela assignments para re-sorteo
create or replace function public.cancel_draw(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created_by uuid;
  v_assignment_count int;
begin
  select created_by into v_created_by from public.events where id = p_event_id;
  if not found then raise exception 'Evento no encontrado.'; end if;
  if v_created_by <> auth.uid() then
    raise exception 'Solo el creador del evento puede cancelar el sorteo.';
  end if;

  select count(*) into v_assignment_count
  from public.assignments where event_id = p_event_id;

  if v_assignment_count = 0 then
    raise exception 'No hay sorteo para cancelar en este evento.';
  end if;

  delete from public.assignments where event_id = p_event_id;
end;
$$;-- ============================================================================
-- 7. STORAGE
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('wishlist-images', 'wishlist-images', true)
on conflict (id) do nothing;

-- avatars
drop policy if exists "avatar_public_read"          on storage.objects;
drop policy if exists "avatar_authenticated_upload" on storage.objects;
drop policy if exists "avatar_owner_update"         on storage.objects;
drop policy if exists "avatar_owner_delete"         on storage.objects;

create policy "avatar_public_read"
  on storage.objects for select to public
  using (bucket_id = 'avatars');

create policy "avatar_authenticated_upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "avatar_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "avatar_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

-- wishlist-images
drop policy if exists "wishlist_image_public_read"          on storage.objects;
drop policy if exists "wishlist_image_authenticated_upload" on storage.objects;

create policy "wishlist_image_public_read"
  on storage.objects for select to public
  using (bucket_id = 'wishlist-images');

create policy "wishlist_image_authenticated_upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'wishlist-images');

-- ============================================================================
-- FIN DEL SCHEMA
-- ============================================================================
