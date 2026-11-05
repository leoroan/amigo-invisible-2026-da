-- ============================================================================
-- Amigo Invisible - Supabase Schema
-- Ejecutar en el Editor SQL de Supabase
-- ============================================================================

-- Extensión para UUIDs
create extension if not exists "uuid-ossp";

-- ============================================================================
-- 1. TABLAS
-- ============================================================================

-- Profiles (extiende auth.users)
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  alias text null,
  avatar_url text null,
  created_at timestamptz default now()
);

-- Eventos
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

-- Miembros de evento
create table if not exists event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz default now(),
  unique(event_id, user_id)
);

-- Items de wishlist (global por usuario)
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

-- Asignaciones del sorteo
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
create index if not exists idx_event_members_user_id on event_members(user_id);
create index if not exists idx_wishlist_items_user_id on wishlist_items(user_id);
create index if not exists idx_assignments_event_id on assignments(event_id);
create index if not exists idx_assignments_giver_id on assignments(giver_id);
create index if not exists idx_assignments_receiver_id on assignments(receiver_id);
create index if not exists idx_events_created_by on events(created_by);

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table profiles enable row level security;
alter table events enable row level security;
alter table event_members enable row level security;
alter table wishlist_items enable row level security;
alter table assignments enable row level security;

-- --- profiles ---
-- SELECT: propio perfil O miembros de al menos un evento en común
create policy "profiles_select_own_or_shared_event"
  on profiles for select
  to authenticated
  using (
    auth.uid() = id
    or exists (
      select 1 from event_members em1
      join event_members em2 on em1.event_id = em2.event_id
      where em1.user_id = auth.uid()
        and em2.user_id = profiles.id
    )
  );

-- UPDATE: solo dueño
create policy "profiles_update_owner"
  on profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- INSERT: solo trigger (no client-side)
create policy "profiles_insert_trigger_only"
  on profiles for insert
  to authenticated
  with check (false);

-- --- events ---
-- SELECT: solo miembros del evento
create policy "events_select_members"
  on events for select
  to authenticated
  using (
    exists (
      select 1 from event_members
      where event_id = events.id
        and user_id = auth.uid()
    )
  );

-- INSERT: cualquier usuario autenticado (creado_por = auth.uid())
create policy "events_insert_authenticated"
  on events for insert
  to authenticated
  with check (created_by = auth.uid());

-- UPDATE: solo creador
create policy "events_update_creator"
  on events for update
  to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- DELETE: solo creador
create policy "events_delete_creator"
  on events for delete
  to authenticated
  using (created_by = auth.uid());

-- --- event_members ---
-- SELECT: solo miembros del mismo evento
create policy "event_members_select_same_event"
  on event_members for select
  to authenticated
  using (
    exists (
      select 1 from event_members em2
      where em2.event_id = event_members.event_id
        and em2.user_id = auth.uid()
    )
  );

-- INSERT: solo el propio usuario (user_id = auth.uid())
create policy "event_members_insert_own"
  on event_members for insert
  to authenticated
  with check (user_id = auth.uid());

-- DELETE: el propio usuario o el creador del evento
create policy "event_members_delete_own_or_creator"
  on event_members for delete
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from events
      where events.id = event_members.event_id
        and events.created_by = auth.uid()
    )
  );

-- --- wishlist_items ---
-- SELECT: dueño O giver que tenga assignment vigente al dueño
create policy "wishlist_select_owner_or_assigned_giver"
  on wishlist_items for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from assignments a
      where a.receiver_id = wishlist_items.user_id
        and a.giver_id = auth.uid()
    )
  );

-- INSERT/UPDATE/DELETE: solo dueño
create policy "wishlist_insert_owner"
  on wishlist_items for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "wishlist_update_owner"
  on wishlist_items for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "wishlist_delete_owner"
  on wishlist_items for delete
  to authenticated
  using (user_id = auth.uid());

-- --- assignments ---
-- SELECT: giver_id = auth.uid() (siempre), O receiver_id = auth.uid() AND ahora >= event_datetime
create policy "assignments_select_giver_or_revealed_receiver"
  on assignments for select
  to authenticated
  using (
    giver_id = auth.uid()
    or (
      receiver_id = auth.uid()
      and now() >= (
        select event_datetime from events where id = assignments.event_id
      )
    )
  );

-- INSERT/UPDATE/DELETE: prohibido desde cliente (solo RPC SECURITY DEFINER)
create policy "assignments_insert_blocked"
  on assignments for insert
  to authenticated
  with check (false);

create policy "assignments_update_blocked"
  on assignments for update
  to authenticated
  using (false);

create policy "assignments_delete_blocked"
  on assignments for delete
  to authenticated
  using (false);

-- ============================================================================
-- 4. TRIGGER: crear profile al registrarse en auth.users
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, first_name, last_name, alias, avatar_url, created_at)
  values (
    new.id,
    coalesce(raw_user_meta_data->>'first_name', ''),
    coalesce(raw_user_meta_data->>'last_name', ''),
    null,
    null,
    now()
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- 5. FUNCIONES RPC (SECURITY DEFINER)
-- ============================================================================

-- 5.1 join_event(p_code TEXT) → valida código, inserta en event_members, devuelve el evento
create or replace function public.join_event(p_code text)
returns setof events
language plpgsql
security definer
as $$
declare
  v_event_id uuid;
  v_event events%rowtype;
  v_member_count int;
begin
  select id into v_event_id from events where event_code = p_code;

  if not found then
    raise exception 'El código de evento no existe.';
  end if;

  select count(*) into v_member_count
  from event_members
  where event_id = v_event_id and user_id = auth.uid();

  if v_member_count > 0 then
    raise exception 'Ya eres miembro de este evento.';
  end if;

  insert into event_members (event_id, user_id)
  values (v_event_id, auth.uid());

  select * into v_event from events where id = v_event_id;
  return next v_event;
end;
$$;

-- 5.2 create_event → valida datos, genera event_code único, inserta evento + miembro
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
as $$
declare
  v_event_id uuid;
  v_event_code text;
  v_new_event events%rowtype;
  v_code_exists int;
  i int := 0;
begin
  loop
    select upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 8))
    into v_event_code;

    select count(*) into v_code_exists from events where event_code = v_event_code;

    exit when v_code_exists = 0;
    i := i + 1;
    if i > 100 then
      raise exception 'No se pudo generar un código único después de 100 intentos.';
    end if;
  end loop;

  insert into events (name, event_code, event_datetime, location, gift_min_value, gift_max_value, created_by)
  values (p_name, v_event_code, p_event_datetime, p_location, p_gift_min_value, p_gift_max_value, auth.uid())
  returning * into v_new_event;

  insert into event_members (event_id, user_id)
  values (v_new_event.id, auth.uid());

  return v_new_event;
end;
$$;

-- 5.3 run_draw(p_event_id UUID) → valida creador, ≥2 miembros, sin assignments previos;
-- genera permutación sin puntos fijos, inserta assignments
create or replace function public.run_draw(p_event_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  v_created_by uuid;
  v_member_count int;
  v_assignment_count int;
  v_member_ids uuid[];
  v_shuffled uuid[];
  v_member uuid;
  v_receiver uuid;
  v_rand_idx int;
  v_loop_i int;
  v_arr_len int;
begin
  select created_by into v_created_by from events where id = p_event_id;

  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if v_created_by <> auth.uid() then
    raise exception 'Solo el creador del evento puede ejecutar el sorteo.';
  end if;

  select count(*) into v_member_count
  from event_members
  where event_id = p_event_id;

  if v_member_count < 2 then
    raise exception 'Se necesitan al menos 2 miembros para realizar el sorteo.';
  end if;

  select count(*) into v_assignment_count
  from assignments
  where event_id = p_event_id;

  if v_assignment_count > 0 then
    raise exception 'Ya existe un sorteo para este evento. No se puede repetir.';
  end if;

  select array_agg(user_id) into v_member_ids
  from event_members
  where event_id = p_event_id;

  v_arr_len := array_length(v_member_ids, 1);

  v_shuffled := v_member_ids;
  -- Fisher-Yates shuffle
  for v_loop_i in reverse v_arr_len downto 2 loop
    select floor(random() * v_loop_i + 1)::int into v_rand_idx;
    v_member := v_shuffled[v_rand_idx];
    v_shuffled[v_rand_idx] := v_shuffled[v_loop_i];
    v_shuffled[v_loop_i] := v_member;
  end loop;

  -- Asignación rotativa: cada miembro le regala al siguiente (circular)
  -- Esto garantiza que nadie se asigne a sí mismo (punto fijo)
  for v_loop_i in 1..v_arr_len loop
    if v_loop_i = v_arr_len then
      v_receiver := v_shuffled[1];
    else
      v_receiver := v_shuffled[v_loop_i + 1];
    end if;

    insert into assignments (event_id, giver_id, receiver_id)
    values (p_event_id, v_shuffled[v_loop_i], v_receiver);
  end loop;
end;
$$;

-- 5.4 get_my_assignment(p_event_id UUID) → assignment del usuario autenticado con datos del receiver
create or replace function public.get_my_assignment(p_event_id uuid)
returns setof record
language plpgsql
security definer
as $$
begin
  return query
  select
    a.id,
    a.event_id,
    a.giver_id,
    a.receiver_id,
    a.created_at,
    p_receiver.first_name as receiver_first_name,
    p_receiver.last_name as receiver_last_name,
    p_receiver.alias as receiver_alias,
    p_receiver.avatar_url as receiver_avatar_url
  from assignments a
  join profiles p_receiver on p_receiver.id = a.receiver_id
  where a.event_id = p_event_id
    and a.giver_id = auth.uid();
end;
$$;

-- 5.5 reveal_event(p_event_id UUID) → matriz de assignments solo si now() >= event_datetime
create or replace function public.reveal_event(p_event_id uuid)
returns table (
  giver_name text,
  receiver_name text,
  giver_alias text,
  receiver_alias text
)
language plpgsql
security definer
as $$
declare
  v_event_datetime timestamptz;
begin
  select event_datetime into v_event_datetime from events where id = p_event_id;

  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if now() < v_event_datetime then
    raise exception 'El evento aún no ha ocurrido. No se puede revelar.';
  end if;

  return query
  select
    coalesce(p_g.alias, p_g.first_name || ' ' || p_g.last_name) as giver_name,
    coalesce(p_r.alias, p_r.first_name || ' ' || p_r.last_name) as receiver_name,
    p_g.alias as giver_alias,
    p_r.alias as receiver_alias
  from assignments a
  join profiles p_g on p_g.id = a.giver_id
  join profiles p_r on p_r.id = a.receiver_id
  where a.event_id = p_event_id
  order by giver_name;
end;
$$;

-- ============================================================================
-- 6. STORAGE BUCKETS
-- ============================================================================

-- Bucket avatars (público de lectura, escritura autenticada y dueño)
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- Bucket wishlist-images (público de lectura, escritura autenticada)
insert into storage.buckets (id, name, public)
values ('wishlist-images', 'wishlist-images', true)
on conflict (id) do nothing;

-- Políticas de storage para avatars
create policy if not exists "avatar_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

create policy if not exists "avatar_authenticated_upload"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

create policy if not exists "avatar_owner_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

create policy if not exists "avatar_owner_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

-- Políticas de storage para wishlist-images
create policy if not exists "wishlist_image_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'wishlist-images');

create policy if not exists "wishlist_image_authenticated_upload"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'wishlist-images');

-- ============================================================================
-- FIN DEL SCHEMA
-- ============================================================================