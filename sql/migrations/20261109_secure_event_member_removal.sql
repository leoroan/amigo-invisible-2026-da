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
  raise exception 'No se pudo quitar al participante. Actualizá la página e intentá de nuevo.'
    using errcode = '55000';
  end if;
end;
$function$;

revoke all on function public.remove_event_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_event_member(uuid, uuid) to authenticated;

drop policy if exists "event_members_delete_own_or_creator" on public.event_members;
drop policy if exists "event_members_delete_via_rpc_only" on public.event_members;
create policy "event_members_delete_via_rpc_only"
  on public.event_members as restrictive
  for delete to authenticated
  using (false);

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
