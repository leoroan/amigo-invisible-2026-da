import { runDraw, cancelDraw, getMyAssignment, revealEvent, hasAssignments, getEventStatus } from './events.js';
import { showError, showSuccess } from './ui.js';
import { supabase } from './supabase-client.js';

// ============================================================================
// Draw: sorteo y reveal
// ============================================================================

export async function executeDraw(eventId) {
  try {
    const alreadyHas = await hasAssignments(eventId);
    if (alreadyHas) {
      showError('Este evento ya tiene un sorteo asignado. No se puede repetir.');
      return false;
    }

    await runDraw(eventId);
    showSuccess('¡Sorteo realizado con éxito!');
    return true;
  } catch (error) {
    console.error('Error en sorteo:', error);
    showError(error.message || 'Error al ejecutar el sorteo');
    return false;
  }
}

export async function fetchMyAssignment(eventId) {
  try {
    const result = await getMyAssignment(eventId);
    return result;
  } catch (error) {
    // Si no hay assignment, devuelve vacío
    if (error.code === '42P01' || error.message.includes('does not exist')) {
      return [];
    }
    throw error;
  }
}

export async function fetchReveal(eventId) {
  try {
    const result = await revealEvent(eventId);
    return result;
  } catch (error) {
    throw error;
  }
}

export function isEventRevealed(event) {
  return getEventStatus(event) === 'completed';
}

export function getReceiverDisplayName(profile) {
  if (profile.alias) return profile.alias;
  return `${profile.first_name} ${profile.last_name}`;
}
export function setupAssignmentReveal(root = document) {
  const revealEl = root.querySelector('.assignment-receiver-hidden');
  const revealBtn = root.querySelector('.assignment-reveal-btn');
  const wishlistLink = root.querySelector('.assignment-wishlist-link');

  if (!revealBtn || !revealEl) return;

  revealBtn.addEventListener('click', () => {
    const isRevealing = revealEl.hidden;
    revealEl.hidden = !isRevealing;
    revealBtn.setAttribute('aria-expanded', String(isRevealing));
    revealBtn.textContent = isRevealing ? 'Ocultar asignación' : 'Ver quién te tocó';
    if (wishlistLink) wishlistLink.hidden = !isRevealing;
  });
}

// Generar link de invitación
export function generateInvitationLink(eventCode, baseUrl) {
  const base = baseUrl || (window.location.origin + window.location.pathname.replace(/[^/]+$/, ''));
  return `${base}join.html?code=${encodeURIComponent(eventCode)}`;
}

// Verificar si el sorteo ya se hizo (para deshabilitar unirse)
export async function canJoinEvent(eventId) {
  const { data, error } = await supabase
    .from('assignments')
    .select('id')
    .eq('event_id', eventId)
    .limit(1);
  if (error) return false;
  return data.length === 0;
}
export async function cancelDrawEvent(eventId) {
  return cancelDraw(eventId);
}
