import { supabase } from './supabase-client.js';
import { getCurrentUser } from './auth.js';

// ============================================================================
// Events: crear, unirse, listar, detalle
// ============================================================================

export async function createEvent(formData) {
  const name = String(formData.name || '').trim();
  const location = String(formData.location || '').trim();
  const minValue = Number(formData.gift_min_value);
  const maxValue = Number(formData.gift_max_value);
  const eventTime = new Date(formData.event_datetime).getTime();

  if (name.length < 2 || name.length > 120) throw new Error('El nombre debe tener entre 2 y 120 caracteres.');
  if (location.length < 2 || location.length > 180) throw new Error('El lugar debe tener entre 2 y 180 caracteres.');
  if (!Number.isFinite(eventTime) || eventTime <= Date.now()) throw new Error('Elegí una fecha futura para el encuentro.');
  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue) || minValue < 0 || maxValue <= 0 || maxValue < minValue) {
    throw new Error('Revisá el rango de presupuesto.');
  }

  const { data, error } = await supabase.rpc('create_event', {
    p_name: name,
    p_event_datetime: formData.event_datetime,
    p_location: location,
    p_gift_min_value: minValue,
    p_gift_max_value: maxValue,
  });

  if (error) throw error;
  const event = Array.isArray(data) ? data[0] : data;
  if (!event?.event_code) throw new Error('No pudimos recuperar el evento recién creado.');

  const { error: membershipError } = await supabase.rpc('join_event', {
    p_code: event.event_code,
  });
  const membershipMessage = String(membershipError?.message || '').toLowerCase();
  const alreadyMember = membershipMessage.includes('ya eres miembro') || membershipMessage.includes('already a member');
  if (membershipError && !alreadyMember) {
    return {
      ...event,
      accessWarning: 'El evento se creó, pero no pudimos confirmar tu acceso. Conservá el código de invitación e intentá unirte nuevamente.'
    };
  }

  return event;
}

export async function joinEvent(eventCode) {
  const normalizedCode = String(eventCode || '').trim().toUpperCase();
  if (!/^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(normalizedCode)) {
    throw new Error('El código de invitación no tiene un formato válido.');
  }
  const { data, error } = await supabase.rpc('join_event', { p_code: normalizedCode });
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

export async function getMyEvents(userId = null) {
  const currentUser = userId ? { id: userId } : await getCurrentUser();
  if (!currentUser?.id) return [];

  const { data, error } = await supabase
    .from('event_members')
    .select('event_id, events!inner(*)')
    .eq('user_id', currentUser.id);

  if (error) throw error;

  return data
    .map(({ events }) => (Array.isArray(events) ? events[0] : events))
    .filter(Boolean)
    .sort((first, second) => new Date(second.created_at) - new Date(first.created_at));
}

export async function getEventById(eventId) {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single();

  if (error) throw error;
  return data;
}

export async function getEventMembers(eventId) {
  const { data, error } = await supabase
    .from('event_members')
    .select(`
      *,
      profiles (
        id, first_name, last_name, alias, avatar_url
      )
    `)
    .eq('event_id', eventId)
    .order('joined_at', { ascending: true });

  if (error) throw error;
  return data;
}

export async function getEventAssignments(eventId) {
  const { data, error } = await supabase
    .from('assignments')
    .select('*')
    .eq('event_id', eventId);

  if (error) throw error;
  return data;
}

export async function runDraw(eventId) {
  const { error } = await supabase.rpc('run_draw', { p_event_id: eventId });
  if (error) throw error;
  return true;
}

export async function getMyAssignment(eventId) {
  try {
    const { data, error } = await supabase.rpc('get_my_assignment', { p_event_id: eventId });
    if (error) throw error;
    return data;
  } catch (error) {
    // Si no hay assignment o error de RPC, devolver array vacío
    const message = String(error.message || '').toLowerCase();
    if (error.code === 'PGRST116' || message.includes('does not exist') || message.includes('no rows')) {
      return [];
    }
    throw error;
  }
}

export async function revealEvent(eventId) {
  const { data, error } = await supabase.rpc('reveal_event', { p_event_id: eventId });
  if (error) throw error;
  return data;
}

export async function isEventCreator(eventId) {
  const user = await getCurrentUser();
  if (!user) return false;

  const event = await getEventById(eventId);
  return event.created_by === user.id;
}

export async function hasAssignments(eventId) {
  const assignments = await getEventAssignments(eventId);
  return assignments.length > 0;
}

export function formatEventCode(code) {
  return code.toUpperCase();
}

export function formatDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('es-AR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeDate(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  const diffDays = Math.ceil((date - now) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'Ya ocurrió';
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  return `En ${diffDays} días`;
}

export function getEventStatus(event) {
  const now = new Date();
  const eventDate = new Date(event.event_datetime);
  if (now >= eventDate) return 'completed';
  return 'active';
}
export async function cancelDraw(eventId) {
  const { error } = await supabase.rpc('cancel_draw', { p_event_id: eventId });
  if (error) throw error;
  return true;
}
