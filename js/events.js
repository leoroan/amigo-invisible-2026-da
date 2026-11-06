import { supabase } from './supabase-client.js';
import { showToast, showError, showSuccess } from './ui.js';
import { getCurrentUser } from './auth.js';

// ============================================================================
// Events: crear, unirse, listar, detalle
// ============================================================================

export async function createEvent(formData) {
  const { data, error } = await supabase.rpc('create_event', {
    p_name: formData.name,
    p_event_datetime: formData.event_datetime,
    p_location: formData.location,
    p_gift_min_value: formData.gift_min_value,
    p_gift_max_value: formData.gift_max_value,
  });

  if (error) throw error;
  return data;
}

export async function joinEvent(eventCode) {
  const { data, error } = await supabase.rpc('join_event', { p_code: eventCode });
  if (error) throw error;
  return data[0]; // join_event returns setof events
}

export async function getMyEvents() {
  const user = await getCurrentUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('events')
    .select(`
      *,
      event_members(user_id)
    `)
    .eq('event_members.user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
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
    if (error.code === 'PGRST116' || error.message.includes('does not exist') || error.message.includes('no rows')) {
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
  return date.toLocaleString('es-ES', {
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
