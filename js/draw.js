import { runDraw, cancelDraw, getMyAssignment, revealEvent, hasAssignments, getEventStatus } from './events.js';
import { showToast, showError, showSuccess } from './ui.js';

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
// Ocultar asignación con presión prolongada
export function setupAssignmentReveal() {
  const revealEl = document.getElementById('assignmentReveal');
  const revealBtn = document.getElementById('assignmentRevealBtn');
  const wishlistBtn = document.getElementById('assignmentWishlistBtn');

  if (revealBtn) {
    revealBtn.addEventListener('mousedown', () => {
      if (revealEl) revealEl.style.display = 'block';
    });
    revealBtn.addEventListener('mouseup', () => {
      if (revealEl) revealEl.style.display = 'none';
    });
    revealBtn.addEventListener('mouseleave', () => {
      if (revealEl) revealEl.style.display = 'none';
    });
    // Touch
    revealBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (revealEl) revealEl.style.display = 'block';
    }, { passive: false });
    revealBtn.addEventListener('touchend', () => {
      if (revealEl) revealEl.style.display = 'none';
    });
  }
}

// Generar link de invitación
export function generateInvitationLink(eventCode, baseUrl) {
  const base = baseUrl || (window.location.origin + window.location.pathname.replace(/[^/]+$/, ''));
  return `${base}join.html?code=${eventCode}`;
}

// Verificar si el sorteo ya se hizo (para deshabilitar unirse)
export async function canJoinEvent(eventId) {
  const { data, error } = await supabase
    .from('assignments')
    .select('id')
    .eq('event_id', eventId)
    .limit(1);
  if (error) return true; // Si hay error, permitir
  return data.length === 0; // Solo si NO hay asignaciones
}
export async function cancelDrawEvent(eventId) {
  return cancelDraw(eventId);
}
