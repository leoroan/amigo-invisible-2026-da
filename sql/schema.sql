
-- ============================================================================
-- AMIGO INVISIBLE - SUPABASE SCHEMA
-- PostgreSQL / Supabase
-- ============================================================================

-- ============================================================================
-- 1. TABLAS
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  alias text,
  avatar_url text,
  created_at timestamptz not null default pg_catalog.now(),

  constraint profiles_avatar_url_http_check
    check (
      avatar_url is null
      or avatar_url ~* '^https?://[^[:space:]]+$'
    )
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_code text unique not null,
  event_datetime timestamptz not null,
  location text not null,
  gift_min_value numeric not null,
  gift_max_value numeric not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),

  constraint gift_value_check check (
    gift_min_value >= 0
    and gift_max_value >= gift_min_value
  )
);

create table if not exists public.event_members (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default pg_catalog.now(),

  constraint event_members_unique unique (event_id, user_id)
);

create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text,
  url text,
  image_url text,
  estimated_value numeric,
  created_at timestamptz not null default pg_catalog.now(),

  constraint wishlist_estimated_value_check
    check (estimated_value is null or estimated_value >= 0),

  constraint wishlist_urls_http_check check (
    (url is null or url ~* '^https?://[^[:space:]]+$')
    and
    (image_url is null or image_url ~* '^https?://[^[:space:]]+$')
  )
);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  giver_id uuid not null references public.profiles(id),
  receiver_id uuid not null references public.profiles(id),
  created_at timestamptz not null default pg_catalog.now(),

  constraint assignments_unique_giver unique (event_id, giver_id),
  constraint assignments_unique_receiver unique (event_id, receiver_id),
  constraint assignments_no_self check (giver_id <> receiver_id)
);


-- ============================================================================
-- 2. ÍNDICES
-- ============================================================================

-- event_members_unique ya genera un índice sobre (event_id, user_id).
create index if not exists idx_event_members_user_id
  on public.event_members(user_id);

create index if not exists idx_wishlist_items_user_id
  on public.wishlist_items(user_id);

-- Las restricciones UNIQUE de assignments ya generan índices
-- sobre (event_id, giver_id) y (event_id, receiver_id).
create index if not exists idx_assignments_giver_id
  on public.assignments(giver_id);

create index if not exists idx_assignments_receiver_id
  on public.assignments(receiver_id);

create index if not exists idx_events_created_by
  on public.events(created_by);


-- ============================================================================
-- 3. HELPERS DE SEGURIDAD
-- SECURITY DEFINER evita recursión de RLS.
-- ============================================================================

create or replace function public.is_event_member(p_event_id uuid)
returns boolean
language sql
stable
security definer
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
stable
security definer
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


-- ============================================================================
-- 4. RLS
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.assignments enable row level security;


-- ----------------------------------------------------------------------------
-- PROFILES
-- ----------------------------------------------------------------------------

drop policy if exists "profiles_select_own_or_shared_event"
  on public.profiles;

create policy "profiles_select_own_or_shared_event"
on public.profiles
for select
to authenticated
using (
  auth.uid() = id
  or public.shares_event_with(id)
);


drop policy if exists "profiles_update_owner"
  on public.profiles;

create policy "profiles_update_owner"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);


drop policy if exists "profiles_insert_trigger_only"
  on public.profiles;

create policy "profiles_insert_trigger_only"
on public.profiles
for insert
to authenticated
with check (false);


-- ----------------------------------------------------------------------------
-- EVENTS
-- ----------------------------------------------------------------------------

drop policy if exists "events_select_members"
  on public.events;

create policy "events_select_members"
on public.events
for select
to authenticated
using (public.is_event_member(id));


drop policy if exists "events_insert_authenticated"
  on public.events;

create policy "events_insert_authenticated"
on public.events
for insert
to authenticated
with check (false);


drop policy if exists "events_update_creator"
  on public.events;

create policy "events_update_creator"
on public.events
for update
to authenticated
using (created_by = auth.uid())
with check (created_by = auth.uid());


drop policy if exists "events_delete_creator"
  on public.events;

create policy "events_delete_creator"
on public.events
for delete
to authenticated
using (created_by = auth.uid());


-- ----------------------------------------------------------------------------
-- EVENT MEMBERS
-- ----------------------------------------------------------------------------

drop policy if exists "event_members_select_same_event"
  on public.event_members;

create policy "event_members_select_same_event"
on public.event_members
for select
to authenticated
using (public.is_event_member(event_id));


drop policy if exists "event_members_insert_own"
  on public.event_members;

create policy "event_members_insert_own"
on public.event_members
for insert
to authenticated
with check (false);


drop policy if exists "event_members_delete_own_or_creator"
  on public.event_members;

drop policy if exists "event_members_delete_via_rpc_only"
  on public.event_members;

create policy "event_members_delete_via_rpc_only"
on public.event_members
as restrictive
for delete
to authenticated
using (false);


-- ----------------------------------------------------------------------------
-- WISHLIST ITEMS
-- ----------------------------------------------------------------------------

drop policy if exists "wishlist_select_owner_or_assigned_giver"
  on public.wishlist_items;

create policy "wishlist_select_owner_or_assigned_giver"
on public.wishlist_items
for select
to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1
    from public.assignments a
    where a.receiver_id = wishlist_items.user_id
      and a.giver_id = auth.uid()
  )
);


drop policy if exists "wishlist_insert_owner"
  on public.wishlist_items;

create policy "wishlist_insert_owner"
on public.wishlist_items
for insert
to authenticated
with check (user_id = auth.uid());


drop policy if exists "wishlist_update_owner"
  on public.wishlist_items;

create policy "wishlist_update_owner"
on public.wishlist_items
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());


drop policy if exists "wishlist_delete_owner"
  on public.wishlist_items;

create policy "wishlist_delete_owner"
on public.wishlist_items
for delete
to authenticated
using (user_id = auth.uid());


-- ----------------------------------------------------------------------------
-- ASSIGNMENTS
-- ----------------------------------------------------------------------------

drop policy if exists "assignments_select_giver_or_revealed_receiver"
  on public.assignments;

create policy "assignments_select_giver_or_revealed_receiver"
on public.assignments
for select
to authenticated
using (
  giver_id = auth.uid()
  or (
    receiver_id = auth.uid()
    and exists (
      select 1
      from public.events e
      where e.id = assignments.event_id
        and e.event_datetime <= pg_catalog.now()
    )
  )
);


drop policy if exists "assignments_insert_blocked"
  on public.assignments;

create policy "assignments_insert_blocked"
on public.assignments
for insert
to authenticated
with check (false);


drop policy if exists "assignments_update_blocked"
  on public.assignments;

create policy "assignments_update_blocked"
on public.assignments
for update
to authenticated
using (false)
with check (false);


drop policy if exists "assignments_delete_blocked"
  on public.assignments;

create policy "assignments_delete_blocked"
on public.assignments
for delete
to authenticated
using (false);


-- ============================================================================
-- 5. TRIGGER: CREAR PERFIL AL REGISTRARSE
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (
    id,
    first_name,
    last_name,
    alias,
    avatar_url,
    created_at
  )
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


drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();


-- ============================================================================
-- 6. RPC: CREAR EVENTO
-- ============================================================================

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
    raise exception 'Necesitás iniciar sesión para crear un evento.'
      using errcode = '28000';
  end if;

  if p_name is null
     or pg_catalog.length(pg_catalog.btrim(p_name)) not between 2 and 120 then
    raise exception 'El nombre debe tener entre 2 y 120 caracteres.';
  end if;

  if p_location is null
     or pg_catalog.length(pg_catalog.btrim(p_location)) not between 2 and 180 then
    raise exception 'El lugar debe tener entre 2 y 180 caracteres.';
  end if;

  if p_event_datetime is null
     or p_event_datetime <= pg_catalog.now() then
    raise exception 'La fecha del evento debe ser futura.';
  end if;

  if p_gift_min_value is null
     or p_gift_max_value is null
     or p_gift_min_value < 0
     or p_gift_max_value <= 0
     or p_gift_max_value < p_gift_min_value then
    raise exception 'Revisá el rango de presupuesto.';
  end if;

  loop
    v_event_code := pg_catalog.upper(
      pg_catalog.substr(
        pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
        1,
        12
      )
    );

    exit when not exists (
      select 1
      from public.events e
      where e.event_code = v_event_code
    );

    v_attempt := v_attempt + 1;

    if v_attempt >= 10 then
      raise exception 'No se pudo generar un código de invitación.';
    end if;
  end loop;

  insert into public.events (
    name,
    event_code,
    event_datetime,
    location,
    gift_min_value,
    gift_max_value,
    created_by
  )
  values (
    pg_catalog.btrim(p_name),
    v_event_code,
    p_event_datetime,
    pg_catalog.btrim(p_location),
    p_gift_min_value,
    p_gift_max_value,
    auth.uid()
  )
  returning * into v_new_event;

  insert into public.event_members (event_id, user_id)
  values (v_new_event.id, auth.uid());

  return v_new_event;
end;
$function$;


-- ============================================================================
-- 7. RPC: UNIRSE A UN EVENTO
-- ============================================================================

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
    raise exception 'Iniciá sesión para aceptar esta invitación.'
      using errcode = '28000';
  end if;

  v_code := pg_catalog.upper(pg_catalog.btrim(p_code));

  if v_code is null
     or v_code !~ '^([A-F0-9]{8}|[A-F0-9]{12})$' then
    raise exception 'El código de invitación no es válido.';
  end if;

  select e.id
  into v_event_id
  from public.events e
  where e.event_code = v_code
  for update;

  if not found then
    raise exception 'El código de invitación no existe.';
  end if;

  if exists (
    select 1
    from public.event_members em
    where em.event_id = v_event_id
      and em.user_id = auth.uid()
  ) then
    return query
    select e.*
    from public.events e
    where e.id = v_event_id;

    return;
  end if;

  if exists (
    select 1
    from public.assignments a
    where a.event_id = v_event_id
  ) then
    raise exception 'El sorteo ya se realizó. No se pueden sumar participantes.';
  end if;

  if exists (
    select 1
    from public.events e
    where e.id = v_event_id
      and e.event_datetime <= pg_catalog.now()
  ) then
    raise exception 'Este evento ya ocurrió y no admite nuevos participantes.';
  end if;

  insert into public.event_members (event_id, user_id)
  values (v_event_id, auth.uid());

  return query
  select e.*
  from public.events e
  where e.id = v_event_id;
end;
$function$;


-- ============================================================================
-- 8. RPC: EJECUTAR SORTEO
--
-- Cada participante regala a exactamente una persona.
-- Cada participante recibe exactamente un regalo.
-- Nadie puede asignarse a sí mismo.
-- Se permiten ciclos de cualquier longitud, incluidas parejas recíprocas.
--
-- Fisher-Yates + rechazo de permutaciones con autoasignaciones.
-- Todas las permutaciones válidas tienen la misma probabilidad.
-- ============================================================================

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
  v_arr_len integer;

  v_loop_i integer;
  v_rand_idx integer;
  v_tmp uuid;

  v_has_self_assignment boolean;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión para ejecutar el sorteo.'
      using errcode = '28000';
  end if;

  -- Bloquea el evento para evitar sorteos y modificaciones concurrentes.
  select e.created_by, e.event_datetime
  into v_created_by, v_event_datetime
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede ejecutar el sorteo.'
      using errcode = '42501';
  end if;

  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El sorteo debe realizarse antes de la fecha del evento.';
  end if;

  if exists (
    select 1
    from public.assignments a
    where a.event_id = p_event_id
  ) then
    raise exception 'Este evento ya tiene un sorteo.';
  end if;

  select pg_catalog.array_agg(em.user_id order by em.user_id)
  into v_member_ids
  from public.event_members em
  where em.event_id = p_event_id;

  v_member_count := pg_catalog.cardinality(v_member_ids);

  if v_member_count < 2 then
    raise exception 'Se necesitan al menos dos participantes.';
  end if;

  v_arr_len := v_member_count;

  -- Genera una permutación aleatoria válida.
  loop
    v_shuffled := v_member_ids;

    -- Fisher-Yates.
    for v_loop_i in reverse v_arr_len..2 loop
      v_rand_idx :=
        pg_catalog.floor(pg_catalog.random() * v_loop_i)::integer + 1;

      v_tmp := v_shuffled[v_rand_idx];
      v_shuffled[v_rand_idx] := v_shuffled[v_loop_i];
      v_shuffled[v_loop_i] := v_tmp;
    end loop;

    -- Rechaza permutaciones con autoasignaciones.
    v_has_self_assignment := false;

    for v_loop_i in 1..v_arr_len loop
      if v_member_ids[v_loop_i] = v_shuffled[v_loop_i] then
        v_has_self_assignment := true;
        exit;
      end if;
    end loop;

    exit when not v_has_self_assignment;
  end loop;

  -- Persistencia: cada giver conserva su posición original.
  for v_loop_i in 1..v_arr_len loop
    insert into public.assignments (
      event_id,
      giver_id,
      receiver_id
    )
    values (
      p_event_id,
      v_member_ids[v_loop_i],
      v_shuffled[v_loop_i]
    );
  end loop;
end;
$function$;


-- ============================================================================
-- 9. RPC: CONSULTAR MI ASIGNACIÓN
-- ============================================================================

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
    raise exception 'Iniciá sesión para consultar tu asignación.'
      using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.event_members em
    where em.event_id = p_event_id
      and em.user_id = auth.uid()
  ) then
    raise exception 'No formás parte de este evento.'
      using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.event_id,
    a.giver_id,
    a.receiver_id,
    a.created_at,
    receiver.first_name,
    receiver.last_name,
    receiver.alias,
    receiver.avatar_url
  from public.assignments a
  join public.profiles receiver
    on receiver.id = a.receiver_id
  where a.event_id = p_event_id
    and a.giver_id = auth.uid();
end;
$function$;


-- ============================================================================
-- 10. RPC: REVELAR RESULTADO COMPLETO
--
-- Cualquier integrante puede ver todas las asignaciones después del evento.
-- ============================================================================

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
    raise exception 'Iniciá sesión para ver los resultados.'
      using errcode = '28000';
  end if;

  select e.event_datetime
  into v_event_datetime
  from public.events e
  where e.id = p_event_id;

  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if not exists (
    select 1
    from public.event_members em
    where em.event_id = p_event_id
      and em.user_id = auth.uid()
  ) then
    raise exception 'No formás parte de este evento.'
      using errcode = '42501';
  end if;

  if pg_catalog.now() < v_event_datetime then
    raise exception 'El evento todavía no ocurrió.';
  end if;

  return query
  select
    coalesce(
      nullif(giver.alias, ''),
      pg_catalog.concat_ws(' ', giver.first_name, giver.last_name)
    ),
    coalesce(
      nullif(receiver.alias, ''),
      pg_catalog.concat_ws(' ', receiver.first_name, receiver.last_name)
    ),
    giver.alias,
    receiver.alias
  from public.assignments a
  join public.profiles giver
    on giver.id = a.giver_id
  join public.profiles receiver
    on receiver.id = a.receiver_id
  where a.event_id = p_event_id
  order by 1;
end;
$function$;


-- ============================================================================
-- 11. RPC: CANCELAR SORTEO
-- ============================================================================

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
    raise exception 'Iniciá sesión para administrar el sorteo.'
      using errcode = '28000';
  end if;

  select e.created_by, e.event_datetime
  into v_created_by, v_event_datetime
  from public.events e
  where e.id = p_event_id
  for update;

  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede cancelar el sorteo.';
  end if;

  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El sorteo no se puede cambiar después de la fecha del evento.';
  end if;

  if not exists (
    select 1
    from public.assignments a
    where a.event_id = p_event_id
  ) then
    raise exception 'Este evento todavía no tiene un sorteo para cancelar.';
  end if;

  delete from public.assignments a
  where a.event_id = p_event_id;
end;
$function$;


-- ============================================================================
-- 12. RPC: QUITAR PARTICIPANTE
-- ============================================================================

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
    raise exception 'Evento no encontrado.'
      using errcode = 'P0002';
  end if;

  if v_created_by is distinct from auth.uid() then
    raise exception 'Solo quien organizó el evento puede quitar participantes.'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'No se pudo identificar al participante.'
      using errcode = '22023';
  end if;

  if p_user_id = v_created_by then
    raise exception 'No podés quitar al organizador del evento.'
      using errcode = '22023';
  end if;

  if v_event_datetime <= pg_catalog.now() then
    raise exception 'El encuentro ya comenzó y la lista está cerrada.'
      using errcode = '55000';
  end if;

  if exists (
    select 1
    from public.assignments a
    where a.event_id = p_event_id
  ) then
    raise exception 'El sorteo ya se realizó. No se pueden quitar participantes.'
      using errcode = '55000';
  end if;

  if not exists (
    select 1
    from public.event_members em
    where em.event_id = p_event_id
      and em.user_id = p_user_id
  ) then
    raise exception 'Ese participante ya no forma parte del evento.'
      using errcode = 'P0002';
  end if;

  delete from public.event_members em
  where em.event_id = p_event_id
    and em.user_id = p_user_id;

  get diagnostics v_deleted_count = row_count;

  if v_deleted_count <> 1 then
    raise exception 'No se pudo quitar al participante. Actualizá la página e intentá de nuevo.';
  end if;
end;
$function$;


-- ============================================================================
-- 13. TRIGGER: PROTEGER FECHA DEL EVENTO
-- ============================================================================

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
      select 1
      from public.assignments a
      where a.event_id = old.id
    ) then
      raise exception 'La fecha no se puede cambiar después del sorteo.'
        using errcode = '55000';
    end if;

  end if;

  return new;
end;
$function$;


drop trigger if exists prevent_event_date_change_after_draw
  on public.events;

create trigger prevent_event_date_change_after_draw
before update of event_datetime
on public.events
for each row
execute function public.prevent_event_date_change_after_draw();


-- ============================================================================
-- 14. VALIDACIONES PARA ESQUEMAS EXISTENTES
-- ============================================================================
-- Las tablas nuevas ya incluyen estas restricciones.
-- Este bloque también las incorpora si las tablas existían previamente.

do $constraints$
begin
  alter table public.profiles
    add constraint profiles_avatar_url_http_check
    check (
      avatar_url is null
      or avatar_url ~* '^https?://[^[:space:]]+$'
    ) not valid;
exception when duplicate_object then null;
end;
$constraints$;


do $constraints$
begin
  alter table public.wishlist_items
    add constraint wishlist_urls_http_check
    check (
      (url is null or url ~* '^https?://[^[:space:]]+$')
      and
      (image_url is null or image_url ~* '^https?://[^[:space:]]+$')
    ) not valid;
exception when duplicate_object then null;
end;
$constraints$;


-- ============================================================================
-- 15. PRIVILEGIOS DE TABLAS
-- ============================================================================

-- Profiles
grant select, update on public.profiles to authenticated;
revoke insert, delete on public.profiles from anon, authenticated;

-- Events
grant select, update, delete on public.events to authenticated;
revoke insert on public.events from anon, authenticated;

-- Event members
grant select on public.event_members to authenticated;
revoke insert, update, delete on public.event_members from anon, authenticated;

-- Wishlist
grant select, insert, update, delete
on public.wishlist_items to authenticated;

-- Assignments
grant select on public.assignments to authenticated;
revoke insert, update, delete on public.assignments from anon, authenticated;


-- ============================================================================
-- 16. PRIVILEGIOS DE FUNCIONES
-- ============================================================================

-- Helpers RLS
revoke all on function public.is_event_member(uuid) from public, anon;
revoke all on function public.shares_event_with(uuid) from public, anon;

grant execute on function public.is_event_member(uuid) to authenticated;
grant execute on function public.shares_event_with(uuid) to authenticated;


-- RPC principales
revoke all on function public.create_event(text, timestamptz, text, numeric, numeric)
  from public, anon;

revoke all on function public.join_event(text)
  from public, anon;

revoke all on function public.run_draw(uuid)
  from public, anon;

revoke all on function public.get_my_assignment(uuid)
  from public, anon;

revoke all on function public.reveal_event(uuid)
  from public, anon;

revoke all on function public.cancel_draw(uuid)
  from public, anon;

revoke all on function public.remove_event_member(uuid, uuid)
  from public, anon;


grant execute on function public.create_event(text, timestamptz, text, numeric, numeric)
  to authenticated;

grant execute on function public.join_event(text)
  to authenticated;

grant execute on function public.run_draw(uuid)
  to authenticated;

grant execute on function public.get_my_assignment(uuid)
  to authenticated;

grant execute on function public.reveal_event(uuid)
  to authenticated;

grant execute on function public.cancel_draw(uuid)
  to authenticated;

grant execute on function public.remove_event_member(uuid, uuid)
  to authenticated;


-- Función de trigger de autenticación
revoke all on function public.handle_new_user()
  from public, anon, authenticated;

grant execute on function public.handle_new_user()
  to supabase_auth_admin;


-- Función de trigger de fecha
revoke all on function public.prevent_event_date_change_after_draw()
  from public, anon, authenticated;


-- ============================================================================
-- FIN DEL SCHEMA
-- ============================================================================
