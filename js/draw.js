import { runDraw, getMyAssignment, revealEvent, hasAssignments, getEventStatus } from './events.js';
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