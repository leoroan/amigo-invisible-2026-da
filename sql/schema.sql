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
-- ==========================================================================
-- 8. ENDURECIMIENTO DE SEGURIDAD
-- Las RPC críticas solo se ejecutan para usuarios autenticados. Las tablas
-- de eventos y membresías se escriben mediante estas funciones, no por REST.
-- ==========================================================================

create or replace function public.is_event_member(p_event_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $function$
  select exists (
    select 1
    from public.event_members em
    where em.event_id = p_event_id
      and em.user_id = auth.uid()
  );
$function$;

create or replace function public.shares_event_with(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $function$
  select exists (
    select 1
    from public.event_members own_member
    join public.event_members other_member
      on other_member.event_id = own_member.event_id
    where own_member.user_id = auth.uid()
      and other_member.user_id = p_user_id
  );
$function$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, first_name, last_name, alias, avatar_url, created_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    null,
    null,
    pg_catalog.now()
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

create or replace function public.create_event(
  p_name text,
  p_event_datetime timestamptz,
  p_location text,
  p_gift_min_value numeric,
  p_gift_max_value numeric
)
returns public.events
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_code text;
  v_new_event public.events%rowtype;
  v_attempt integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Necesitás iniciar sesión para crear un evento.' using errcode = '28000';
  end if;

  if p_name is null or pg_catalog.length(pg_catalog.btrim(p_name)) not between 2 and 120 then
    raise exception 'El nombre del evento debe tener entre 2 y 120 caracteres.';
  end if;
  if p_location is null or pg_catalog.length(pg_catalog.btrim(p_location)) not between 2 and 180 then
    raise exception 'El lugar debe tener entre 2 y 180 caracteres.';
  end if;
  if p_event_datetime is null or p_event_datetime <= pg_catalog.now() then
    raise exception 'La fecha del evento debe ser futura.';
  end if;
  if p_gift_min_value is null or p_gift_max_value is null
     or p_gift_min_value < 0 or p_gift_max_value <= 0
     or p_gift_max_value < p_gift_min_value then
    raise exception 'Revisá el rango de presupuesto.';
  end if;

  loop
    v_event_code := pg_catalog.upper(
      pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 12)
    );
    exit when not exists (
      select 1 from public.events e where e.event_code = v_event_code
    );
    v_attempt := v_attempt + 1;
    if v_attempt >= 10 then
      raise exception 'No se pudo generar un código de invitación. Intentá de nuevo.';
    end if;
  end loop;

  insert into public.events
    (name, event_code, event_datetime, location, gift_min_value, gift_max_value, created_by)
  values
    (pg_catalog.btrim(p_name), v_event_code, p_event_datetime,
     pg_catalog.btrim(p_location), p_gift_min_value, p_gift_max_value, auth.uid())
  returning * into v_new_event;

  insert into public.event_members (event_id, user_id)
  values (v_new_event.id, auth.uid());

  return v_new_event;
end;
$function$;

create or replace function public.join_event(p_code text)
returns setof public.events
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_id uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para aceptar esta invitación.' using errcode = '28000';
  end if;

  v_code := pg_catalog.upper(pg_catalog.btrim(p_code));
  if v_code is null or v_code !~ '^([A-F0-9]{8}|[A-F0-9]{12})$' then
    raise exception 'El código de invitación no es válido.';
  end if;

  select e.id into v_event_id
  from public.events e
  where e.event_code = v_code
  for update;

  if not found then
    raise exception 'El código de invitación no existe.';
  end if;
  if exists (
    select 1 from public.event_members em
    where em.event_id = v_event_id and em.user_id = auth.uid()
  ) then
    return query select e.* from public.events e where e.id = v_event_id;
    return;
  end if;
  if exists (
    select 1 from public.assignments a where a.event_id = v_event_id
  ) then
    raise exception 'El sorteo ya se realizó. No se pueden sumar participantes.';
  end if;
  if exists (
    select 1 from public.events e
    where e.id = v_event_id and e.event_datetime <= pg_catalog.now()
  ) then
    raise exception 'Este evento ya ocurrió y no admite nuevos participantes.';
  end if;

  insert into public.event_members (event_id, user_id)
  values (v_event_id, auth.uid());

  return query
  select e.* from public.events e where e.id = v_event_id;
end;
$function$;

create or replace function public.run_draw(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created_by uuid;
  v_event_datetime timestamptz;
  v_member_ids uuid[];
  v_shuffled uuid[];
  v_member_count integer;
  v_loop_i integer;
  v_rand_idx integer;
  v_arr_len integer;
  v_tmp uuid;
  v_receiver uuid;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ejecutar el sorteo.' using errcode = '28000';
  end if;

  select e.created_by, e.event_datetime
  into v_created_by, v_event_datetime
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then raise exception 'Evento no encontrado.'; end if;
  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede ejecutar el sorteo.';
  end if;
  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El sorteo debe realizarse antes de la fecha del evento.';
  end if;
  if exists (select 1 from public.assignments a where a.event_id = p_event_id) then
    raise exception 'Este evento ya tiene un sorteo.';
  end if;

  select pg_catalog.count(*) into v_member_count
  from public.event_members em where em.event_id = p_event_id;
  if v_member_count < 2 then
    raise exception 'Sumá al menos dos personas antes de sortear.';
  end if;

  select pg_catalog.array_agg(em.user_id order by em.user_id)
  into v_member_ids
  from public.event_members em
  where em.event_id = p_event_id;

  v_arr_len := pg_catalog.array_length(v_member_ids, 1);
  v_shuffled := v_member_ids;

  for v_loop_i in reverse v_arr_len..2 loop
    v_rand_idx := pg_catalog.floor(pg_catalog.random() * v_loop_i + 1)::integer;
    v_tmp := v_shuffled[v_rand_idx];
    v_shuffled[v_rand_idx] := v_shuffled[v_loop_i];
    v_shuffled[v_loop_i] := v_tmp;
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
$function$;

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
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para consultar tu asignación.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.event_members em
    where em.event_id = p_event_id and em.user_id = auth.uid()
  ) then
    raise exception 'No formás parte de este evento.' using errcode = '42501';
  end if;

  return query
  select a.id, a.event_id, a.giver_id, a.receiver_id, a.created_at,
         receiver.first_name, receiver.last_name, receiver.alias, receiver.avatar_url
  from public.assignments a
  join public.profiles receiver on receiver.id = a.receiver_id
  where a.event_id = p_event_id and a.giver_id = auth.uid();
end;
$function$;

create or replace function public.reveal_event(p_event_id uuid)
returns table (
  giver_name text,
  receiver_name text,
  giver_alias text,
  receiver_alias text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_datetime timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ver los resultados.' using errcode = '28000';
  end if;

  select e.event_datetime into v_event_datetime
  from public.events e where e.id = p_event_id;
  if not found then raise exception 'Evento no encontrado.'; end if;
  if not exists (
    select 1 from public.event_members em
    where em.event_id = p_event_id and em.user_id = auth.uid()
  ) then
    raise exception 'No formás parte de este evento.' using errcode = '42501';
  end if;
  if pg_catalog.now() < v_event_datetime then
    raise exception 'El evento todavía no ocurrió.';
  end if;

  return query
  select coalesce(giver.alias, giver.first_name || ' ' || giver.last_name),
         coalesce(receiver.alias, receiver.first_name || ' ' || receiver.last_name),
         giver.alias, receiver.alias
  from public.assignments a
  join public.profiles giver on giver.id = a.giver_id
  join public.profiles receiver on receiver.id = a.receiver_id
  where a.event_id = p_event_id
  order by 1;
end;
$function$;

create or replace function public.cancel_draw(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created_by uuid;
  v_event_datetime timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para administrar el sorteo.' using errcode = '28000';
  end if;

  select e.created_by, e.event_datetime
  into v_created_by, v_event_datetime
  from public.events e where e.id = p_event_id for update;
  if not found then raise exception 'Evento no encontrado.'; end if;
  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede cancelar el sorteo.';
  end if;
  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El sorteo no se puede cambiar después de la fecha del evento.';
  end if;
  if not exists (select 1 from public.assignments a where a.event_id = p_event_id) then
    raise exception 'Este evento todavía no tiene un sorteo para cancelar.';
  end if;

  delete from public.assignments a where a.event_id = p_event_id;
end;
$function$;

create or replace function public.remove_event_member(
  p_event_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created_by uuid;
  v_event_datetime timestamptz;
  v_deleted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para administrar los participantes.'
      using errcode = '28000';
  end if;

  select e.created_by, e.event_datetime
  into v_created_by, v_event_datetime
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Evento no encontrado.' using errcode = 'P0002';
  end if;
  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede quitar participantes.'
      using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'No se pudo identificar al participante.' using errcode = '22023';
  end if;
  if p_user_id = v_created_by then
    raise exception 'No podés quitar al organizador del evento.' using errcode = '22023';
  end if;
  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El encuentro ya comenzó y la lista está cerrada.'
      using errcode = '55000';
  end if;
  if exists (
    select 1 from public.assignments a where a.event_id = p_event_id
  ) then
    raise exception 'El sorteo ya se realizó. No se pueden quitar participantes.'
      using errcode = '55000';
  end if;
  if not exists (
    select 1 from public.event_members em
    where em.event_id = p_event_id and em.user_id = p_user_id
  ) then
    raise exception 'Ese participante ya no forma parte del evento.'
      using errcode = 'P0002';
  end if;

  delete from public.event_members em
  where em.event_id = p_event_id and em.user_id = p_user_id;
  get diagnostics v_deleted_count = row_count;
  if v_deleted_count <> 1 then
    raise exception 'No se pudo quitar al participante. Actualizá la página e intentá de nuevo.';
  end if;
end;
$function$;

revoke all on function public.remove_event_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_event_member(uuid, uuid) to authenticated;

create or replace function public.prevent_event_date_change_after_draw()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.event_datetime is distinct from old.event_datetime then
    if old.event_datetime <= pg_catalog.now() then
      raise exception 'La fecha no se puede cambiar después de que el evento comenzó.'
        using errcode = '55000';
    end if;
    if exists (
      select 1 from public.assignments a where a.event_id = old.id
    ) then
      raise exception 'La fecha no se puede cambiar después del sorteo.'
        using errcode = '55000';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_event_date_change_after_draw() from public, anon, authenticated;
drop trigger if exists prevent_event_date_change_after_draw on public.events;
create trigger prevent_event_date_change_after_draw
  before update of event_datetime on public.events
  for each row execute function public.prevent_event_date_change_after_draw();

-- Sin RPC, no se puede auto-sumar gente ni crear eventos sin su membresía inicial.
drop policy if exists "events_insert_authenticated" on public.events;
create policy "events_insert_authenticated"
  on public.events for insert to authenticated with check (false);

drop policy if exists "event_members_insert_own" on public.event_members;
create policy "event_members_insert_own"
  on public.event_members for insert to authenticated with check (false);

drop policy if exists "event_members_delete_own_or_creator" on public.event_members;
drop policy if exists "event_members_delete_via_rpc_only" on public.event_members;
create policy "event_members_delete_via_rpc_only"
  on public.event_members as restrictive
  for delete to authenticated
  using (false);

-- Evita que perfiles o listas guarden protocolos ejecutables.
do $constraints$
begin
  alter table public.profiles
    add constraint profiles_avatar_url_http_check
    check (avatar_url is null or avatar_url ~* '^https?://[^[:space:]]+$') not valid;
exception when duplicate_object then null;
end;
$constraints$;

do $constraints$
begin
  alter table public.wishlist_items
    add constraint wishlist_urls_http_check
    check (
      (url is null or url ~* '^https?://[^[:space:]]+$')
      and (image_url is null or image_url ~* '^https?://[^[:space:]]+$')
    ) not valid;
exception when duplicate_object then null;
end;
$constraints$;

-- Los objetos públicos siguen siendo legibles sin sesión, pero solo cada usuario
-- puede crear, reemplazar o borrar archivos bajo su propio prefijo de carpeta.
drop policy if exists "avatar_authenticated_upload" on storage.objects;
create policy "avatar_authenticated_upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "avatar_owner_update" on storage.objects;
create policy "avatar_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "wishlist_image_authenticated_upload" on storage.objects;
create policy "wishlist_image_authenticated_upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'wishlist-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Funciones de política: disponibles a usuarios autenticados; nunca a anon.
revoke all on function public.is_event_member(uuid) from public, anon;
revoke all on function public.shares_event_with(uuid) from public, anon;
grant execute on function public.is_event_member(uuid) to authenticated;
grant execute on function public.shares_event_with(uuid) to authenticated;

revoke all on function public.create_event(text, timestamptz, text, numeric, numeric) from public, anon;
revoke all on function public.join_event(text) from public, anon;
revoke all on function public.run_draw(uuid) from public, anon;
revoke all on function public.get_my_assignment(uuid) from public, anon;
revoke all on function public.reveal_event(uuid) from public, anon;
revoke all on function public.cancel_draw(uuid) from public, anon;
grant execute on function public.create_event(text, timestamptz, text, numeric, numeric) to authenticated;
grant execute on function public.join_event(text) to authenticated;
grant execute on function public.run_draw(uuid) to authenticated;
grant execute on function public.get_my_assignment(uuid) to authenticated;
grant execute on function public.reveal_event(uuid) to authenticated;
grant execute on function public.cancel_draw(uuid) to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- ==========================================================================
-- FIN DEL SCHEMA
-- ============================================================================
