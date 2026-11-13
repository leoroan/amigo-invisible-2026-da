import { supabase } from "./supabase-client.js";
import { getCurrentUser } from "./auth.js";
import { CacheManager } from "./cache-manager.js";

// ============================================================================
// Events: crear, unirse, listar, detalle
// ============================================================================

const EVENTS_CACHE_TTL = 5 * 60 * 1000;

// ============================================================================
// Crear evento
// ============================================================================

export async function createEvent(formData) {
  const name = String(formData.name || "").trim();
  const location = String(formData.location || "").trim();
  const minValue = Number(formData.gift_min_value);
  const maxValue = Number(formData.gift_max_value);
  const eventTime = new Date(formData.event_datetime).getTime();

  if (name.length < 2 || name.length > 120) {
    throw new Error("El nombre debe tener entre 2 y 120 caracteres.");
  }

  if (location.length < 2 || location.length > 180) {
    throw new Error("El lugar debe tener entre 2 y 180 caracteres.");
  }

  if (!Number.isFinite(eventTime) || eventTime <= Date.now()) {
    throw new Error("Elegí una fecha futura para el encuentro.");
  }

  if (
    !Number.isFinite(minValue) ||
    !Number.isFinite(maxValue) ||
    minValue < 0 ||
    maxValue <= 0 ||
    maxValue < minValue
  ) {
    throw new Error("Revisá el rango de presupuesto.");
  }

  const { data, error } = await supabase.rpc("create_event", {
    p_name: name,
    p_event_datetime: formData.event_datetime,
    p_location: location,
    p_gift_min_value: minValue,
    p_gift_max_value: maxValue,
  });

  if (error) throw error;

  const event = Array.isArray(data) ? data[0] : data;

  if (!event?.event_code) {
    throw new Error("No pudimos recuperar el evento recién creado.");
  }

  // Invalidar caché porque se creó un evento nuevo.
  const user = await getCurrentUser();

  if (user?.id) {
    CacheManager.invalidate("my_events", user.id);
  }

  const { error: membershipError } = await supabase.rpc("join_event", {
    p_code: event.event_code,
  });

  const membershipMessage = String(
    membershipError?.message || "",
  ).toLowerCase();

  const alreadyMember =
    membershipMessage.includes("ya eres miembro") ||
    membershipMessage.includes("already a member");

  if (membershipError && !alreadyMember) {
    return {
      ...event,
      accessWarning:
        "El evento se creó, pero no pudimos confirmar tu acceso. Conservá el código de invitación e intentá unirte nuevamente.",
    };
  }

  return event;
}

// ============================================================================
// Unirse a un evento
// ============================================================================

export async function joinEvent(eventCode) {
  const normalizedCode = String(eventCode || "")
    .trim()
    .toUpperCase();

  if (!/^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(normalizedCode)) {
    throw new Error("El código de invitación no tiene un formato válido.");
  }

  const { data, error } = await supabase.rpc("join_event", {
    p_code: normalizedCode,
  });

  if (error) throw error;

  const event = Array.isArray(data) ? data[0] : data;

  // Invalidar caché después de unirse.
  const user = await getCurrentUser();

  if (user?.id) {
    CacheManager.invalidate("my_events", user.id);
  }

  return event;
}

// ============================================================================
// Obtener eventos del usuario
// ============================================================================

export async function getMyEvents(userId = null) {
  // Determinar el usuario para el que se consulta el caché.
  const targetUserId = userId || (await getCurrentUser())?.id;

  if (!targetUserId) return [];

  // Intentar obtener los eventos desde el caché.
  const cachedEvents = CacheManager.get(
    "my_events",
    targetUserId,
    EVENTS_CACHE_TTL,
  );

  if (cachedEvents !== null) {
    return cachedEvents;
  }

  // Consultar Supabase.
  const currentUser = { id: targetUserId };

  const { data, error } = await supabase
    .from("event_members")
    .select("event_id, events!inner(*)")
    .eq("user_id", currentUser.id);

  if (error) throw error;

  const events = data
    .map(({ events }) => (Array.isArray(events) ? events[0] : events))
    .filter(Boolean);

  if (!events.length) {
    CacheManager.set("my_events", [], targetUserId, EVENTS_CACHE_TTL);

    return [];
  }

  // Obtener participantes de todos los eventos.
  const { data: memberRows, error: memberError } = await supabase
    .from("event_members")
    .select(
      "event_id, user_id, joined_at, profiles(id, first_name, last_name, alias, avatar_url)",
    )
    .in(
      "event_id",
      events.map((event) => event.id),
    )
    .order("joined_at", { ascending: true });

  if (memberError) throw memberError;

  const membersByEvent = new Map();

  for (const row of memberRows || []) {
    const members = membersByEvent.get(row.event_id) || [];

    const profile = Array.isArray(row.profiles)
      ? row.profiles[0]
      : row.profiles;

    if (profile) {
      members.push(profile);
    }

    membersByEvent.set(row.event_id, members);
  }

  const result = events
    .map((event) => ({
      ...event,
      event_members: membersByEvent.get(event.id) || [],
    }))
    .sort(
      (first, second) =>
        new Date(second.created_at) - new Date(first.created_at),
    );

  // Guardar el resultado completo en caché.
  CacheManager.set("my_events", result, targetUserId, EVENTS_CACHE_TTL);

  return result;
}

// ============================================================================
// Obtener evento por ID
// ============================================================================

export async function getEventById(eventId) {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();

  if (error) throw error;

  return data;
}

// ============================================================================
// Obtener participantes de un evento
// ============================================================================

export async function getEventMembers(eventId) {
  const { data, error } = await supabase
    .from("event_members")
    .select(
      `
      *,
      profiles (
        id, first_name, last_name, alias, avatar_url
      )
    `,
    )
    .eq("event_id", eventId)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  return data;
}

// ============================================================================
// Quitar participante
// ============================================================================

export async function removeEventMember(eventId, memberUserId) {
  const user = await getCurrentUser();

  if (!user?.id) {
    throw new Error("Iniciá sesión para administrar los participantes.");
  }

  if (!eventId || !memberUserId) {
    throw new Error("No se pudo identificar al participante.");
  }

  const event = await getEventById(eventId);

  if (event.created_by !== user.id) {
    throw new Error(
      "Solo quien organizó el evento puede quitar participantes.",
    );
  }

  if (memberUserId === user.id) {
    throw new Error("No podés quitarte del evento como organizador.");
  }

  if (getEventStatus(event) !== "active") {
    throw new Error("El encuentro ya comenzó y la lista está cerrada.");
  }

  if (await hasAssignments(eventId)) {
    throw new Error(
      "Primero habría que cancelar el sorteo para modificar la lista.",
    );
  }

  const { error } = await supabase.rpc("remove_event_member", {
    p_event_id: eventId,
    p_user_id: memberUserId,
  });

  if (error) throw error;

  // Invalidar caché después de remover el participante.
  CacheManager.invalidate("my_events", user.id);

  return true;
}

// ============================================================================
// Obtener asignaciones
// ============================================================================

export async function getEventAssignments(eventId) {
  const { data, error } = await supabase
    .from("assignments")
    .select("*")
    .eq("event_id", eventId);

  if (error) throw error;

  return data;
}

// ============================================================================
// Ejecutar sorteo
// ============================================================================

export async function runDraw(eventId) {
  const { error } = await supabase.rpc("run_draw", {
    p_event_id: eventId,
  });

  if (error) throw error;

  return true;
}

// ============================================================================
// Obtener asignación del usuario actual
// ============================================================================

export async function getMyAssignment(eventId) {
  try {
    const { data, error } = await supabase.rpc("get_my_assignment", {
      p_event_id: eventId,
    });

    if (error) throw error;

    return data;
  } catch (error) {
    // Si no hay asignación o la RPC no devuelve filas, devolver array vacío.
    const message = String(error.message || "").toLowerCase();

    if (
      error.code === "PGRST116" ||
      message.includes("does not exist") ||
      message.includes("no rows")
    ) {
      return [];
    }

    throw error;
  }
}

// ============================================================================
// Revelar evento
// ============================================================================

export async function revealEvent(eventId) {
  const { data, error } = await supabase.rpc("reveal_event", {
    p_event_id: eventId,
  });

  if (error) throw error;

  return data;
}

// ============================================================================
// Verificar organizador
// ============================================================================

export async function isEventCreator(eventId) {
  const user = await getCurrentUser();

  if (!user) return false;

  const event = await getEventById(eventId);

  return event.created_by === user.id;
}

// ============================================================================
// Verificar si existen asignaciones
// ============================================================================

export async function hasAssignments(eventId) {
  const assignments = await getEventAssignments(eventId);

  return assignments.length > 0;
}

// ============================================================================
// Formatear código del evento
// ============================================================================

export function formatEventCode(code) {
  return code.toUpperCase();
}

// ============================================================================
// Formatear fecha y hora
// ============================================================================

export function formatDateTime(isoString) {
  const date = new Date(isoString);

  return date.toLocaleString("es-AR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ============================================================================
// Formatear fecha relativa
// ============================================================================

export function formatRelativeDate(isoString) {
  const date = new Date(isoString);
  const now = new Date();

  const diffDays = Math.ceil((date - now) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "Ya ocurrió";
  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Mañana";

  return `En ${diffDays} días`;
}

// ============================================================================
// Estado del evento
// ============================================================================

export function getEventStatus(event) {
  const now = new Date();
  const eventDate = new Date(event.event_datetime);

  if (now >= eventDate) return "completed";

  return "active";
}

// ============================================================================
// Cancelar sorteo
// ============================================================================

export async function cancelDraw(eventId) {
  const { error } = await supabase.rpc("cancel_draw", {
    p_event_id: eventId,
  });

  if (error) throw error;

  return true;
}

// ============================================================================
// Eliminar evento
// ============================================================================

export async function deleteEvent(eventId) {
  if (!eventId) {
    throw new Error("No se identificó el evento.");
  }

  const { error } = await supabase.from("events").delete().eq("id", eventId);

  if (error) throw error;

  // Invalidar caché después de eliminar el evento.
  const user = await getCurrentUser();

  if (user?.id) {
    CacheManager.invalidate("my_events", user.id);
  }

  return true;
}
