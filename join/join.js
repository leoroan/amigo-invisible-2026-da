import { supabase } from "../js/supabase-client.js";
import { getCurrentUser, getCurrentProfile, logout } from "../js/auth.js";
import {
  getMyEvents,
  getEventStatus,
  formatDateTime,
  joinEvent,
  deleteEvent,
} from "../js/events.js";
import {
  showError,
  showSuccess,
  showConfirm,
  initToasts,
  getDisplayName,
  getAvatarUrl,
  formatCurrency,
} from "../js/ui.js";

initToasts();

const elements = {
  navUserName: document.getElementById("navUserName"),
  navAvatar: document.getElementById("navAvatar"),
  navLogout: document.getElementById("navLogout"),
  welcomeName: document.getElementById("welcomeName"),
  eventsLoading: document.getElementById("eventsLoading"),
  eventsEmpty: document.getElementById("eventsEmpty"),
  eventsContainer: document.getElementById("eventsContainer"),
  eventsCount: document.getElementById("eventsCount"),
  noEventsNotice: document.getElementById("noEventsNotice"),
  joinForm: document.getElementById("joinForm"),
  joinCode: document.getElementById("joinEventCode"),
};

let currentUser = null;

const originalEmptyHtml = elements.eventsEmpty.innerHTML;

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function renderMemberAvatar(profile) {
  const url = getAvatarUrl(profile);

  if (url) {
    return `
      <img
        class="member-avatar"
        src="${escapeHtml(url)}"
        alt="${escapeHtml(
          `${profile.first_name || "Usuario"} ${profile.last_name || ""}`.trim(),
        )}"
        loading="lazy"
      >
    `;
  }

  return `
    <div class="join-member-avatar-placeholder">
      <i class="bi bi-person-circle"></i>
    </div>
  `;
}

function renderMembers(members = []) {
  if (!members.length) return "";

  const visibleMembers = members
    .slice(0, 4)
    .map(
      (profile) => `
        <div class="join-member-group">
          ${renderMemberAvatar(profile)}
          <span
            class="join-member-name"
            title="${escapeHtml(getDisplayName(profile))}"
          >
            ${escapeHtml(getDisplayName(profile))}
          </span>
        </div>
      `,
    )
    .join("");

  const remaining =
    members.length > 4
      ? `<span class="join-member-count">+${members.length - 4} más</span>`
      : "";

  return `
    <div class="join-event-members">
      ${visibleMembers}
      ${remaining}
    </div>
  `;
}

async function loadUserProfile() {
  const profile = await getCurrentProfile();

  if (profile) {
    const displayName = getDisplayName(profile);

    elements.navUserName.textContent = displayName;
    elements.welcomeName.textContent = `¡Hola, ${displayName}!`;

    const avatarUrl = getAvatarUrl(profile);

    if (avatarUrl) {
      elements.navAvatar.src = avatarUrl;
      elements.navAvatar.classList.remove("d-none");
    } else {
      elements.navAvatar.classList.add("d-none");
    }

    return;
  }

  const user = await getCurrentUser();
  const fallbackName = user?.email?.split("@")[0] || "ahí";

  elements.navUserName.textContent = user?.email || "";
  elements.welcomeName.textContent = `¡Hola, ${fallbackName}!`;
  elements.navAvatar.classList.add("d-none");
}

function renderEvent(event, currentUserId) {
  const status = getEventStatus(event);
  const isCompleted = status === "completed";
  const isCreator = event.created_by === currentUserId;
  const members = Array.isArray(event.event_members) ? event.event_members : [];

  const eventCode = String(event.event_code || "").toUpperCase();

  return `
    <div class="col-md-6 col-xl-4" data-event-id="${escapeHtml(event.id)}">
      <article class="join-event-card event-card h-100">

        <div class="event-card-top">
          <span class="event-status ${isCompleted ? "is-completed" : "is-active"}">
            <span class="event-status-dot"></span>
            ${isCompleted ? "Encuentro iniciado" : "Próximo"}
          </span>

          ${
            isCreator
              ? `
                <span class="event-role">
                  <i class="bi bi-star-fill me-1"></i>
                  Organizador
                </span>
              `
              : ""
          }
        </div>

        <div class="event-card-main">
          <h3 class="event-card-title">
            ${escapeHtml(event.name)}
          </h3>

          <div class="event-card-details">
            <div class="event-detail">
              <span class="event-detail-icon">
                <i class="bi bi-calendar3"></i>
              </span>
              <span>${escapeHtml(formatDateTime(event.event_datetime))}</span>
            </div>

            <div class="event-detail">
              <span class="event-detail-icon">
                <i class="bi bi-geo-alt"></i>
              </span>
              <span>${escapeHtml(event.location || "Lugar a confirmar")}</span>
            </div>

            <div class="event-detail">
              <span class="event-detail-icon">
                <i class="bi bi-gift"></i>
              </span>
              <span>
                ${escapeHtml(formatCurrency(event.gift_min_value))}
                –
                ${escapeHtml(formatCurrency(event.gift_max_value))}
              </span>
            </div>
          </div>
        </div>

        <div class="event-card-members">
          <div class="event-card-members-heading">
            <span>Participantes</span>
            <span class="event-member-total">${members.length}</span>
          </div>

          ${
            members.length
              ? renderMembers(members)
              : `
                <p class="event-no-members mb-0">
                  Todavía no hay participantes.
                </p>
              `
          }
        </div>

        <div class="event-card-footer">

          ${
            !isCompleted
              ? `
                <div class="event-code-row">
                  <div>
                    <span class="event-code-label">
                      Código de invitación
                    </span>
                    <strong class="event-code-value">
                      ${escapeHtml(eventCode || "—")}
                    </strong>
                  </div>

                  <button
                    class="event-copy-btn copy-code-btn"
                    type="button"
                    data-code="${escapeHtml(event.event_code || "")}"
                    aria-label="Copiar código de invitación"
                    title="Copiar código"
                  >
                    <i class="bi bi-copy" aria-hidden="true"></i>
                  </button>
                </div>
              `
              : ""
          }

          <div class="event-card-actions">
            <a
              href="../event/?id=${encodeURIComponent(event.id)}"
              class="btn btn-outline-ai"
            >
              Ver detalles
              <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i>
            </a>

            ${
              isCreator
                ? `
                  <button
                    class="btn btn-outline-danger delete-event-btn"
                    type="button"
                    data-event-id="${escapeHtml(event.id)}"
                    data-event-name="${escapeHtml(event.name)}"
                    aria-label="Eliminar evento ${escapeHtml(event.name)}"
                    title="Eliminar evento"
                  >
                    <i class="bi bi-trash3" aria-hidden="true"></i>
                    <span class="d-none d-sm-inline">Eliminar</span>
                  </button>
                `
                : ""
            }
          </div>

        </div>
      </article>
    </div>
  `;
}

function showEmptyEvents() {
  elements.eventsContainer.innerHTML = "";
  elements.eventsContainer.classList.add("d-none");
  elements.eventsEmpty.innerHTML = originalEmptyHtml;
  elements.eventsEmpty.classList.remove("d-none");

  elements.eventsCount.textContent = "0";
  elements.noEventsNotice.textContent =
    "Todavía no participás en ningún evento.";
}

async function loadEvents() {
  elements.eventsLoading.classList.remove("d-none");
  elements.eventsEmpty.classList.add("d-none");
  elements.eventsContainer.classList.add("d-none");

  elements.eventsLoading.innerHTML = `
    <div class="spinner-border-ai text-ai" role="status" aria-label="Cargando"></div>
    <p class="mt-3 text-muted">Cargando tus eventos...</p>
  `;

  try {
    const events = await getMyEvents(currentUser.id);

    elements.eventsLoading.classList.add("d-none");

    elements.eventsCount.textContent = String(events?.length || 0);

    if (!events?.length) {
      showEmptyEvents();
      return;
    }

    elements.eventsEmpty.classList.add("d-none");
    elements.eventsContainer.classList.remove("d-none");

    elements.noEventsNotice.textContent = `${events.length} ${events.length === 1 ? "evento" : "eventos"} en tu cuenta.`;

    elements.eventsContainer.innerHTML = events
      .map((event) => renderEvent(event, currentUser.id))
      .join("");
  } catch (error) {
    console.error("[Amigo Invisible] Error al cargar eventos:", error);

    elements.eventsLoading.classList.add("d-none");
    elements.eventsContainer.classList.add("d-none");
    elements.eventsEmpty.classList.remove("d-none");

    elements.eventsCount.textContent = "0";

    elements.eventsEmpty.innerHTML = `
      <div class="empty-icon">
        <i class="bi bi-exclamation-triangle"></i>
      </div>

      <h3 class="fw-semibold">
        No se pudieron cargar los eventos
      </h3>

      <p class="text-muted">
        Revisá tu conexión e intentá nuevamente.
      </p>

      <button
        type="button"
        class="btn btn-outline-ai mt-3"
        id="retryEventsButton"
      >
        <i class="bi bi-arrow-clockwise me-1"></i>
        Reintentar
      </button>
    `;
  }
}

async function handleDeleteEvent(button) {
  const eventId = button.dataset.eventId;
  const eventName = button.dataset.eventName;

  if (!eventId) {
    showError("No se pudo identificar el evento.");
    return;
  }

  const confirmed = await showConfirm({
    title: "Eliminar evento",
    message: `¿Querés eliminar "${eventName}"? También se eliminarán sus participantes y asignaciones. Esta acción no se puede deshacer.`,
    confirmText: "Eliminar evento",
    cancelText: "Cancelar",
  });

  if (!confirmed) return;

  if (!confirmed) return;

  const originalHtml = button.innerHTML;

  button.disabled = true;
  button.innerHTML = `
    <span class="spinner-border spinner-border-sm me-2"></span>
    Eliminando...
  `;

  try {
    await deleteEvent(eventId);

    showSuccess("El evento se eliminó correctamente.");

    await loadEvents();
  } catch (error) {
    console.error("[Amigo Invisible] Error al eliminar evento:", error);

    showError(error.message || "No se pudo eliminar el evento.");

    button.disabled = false;
    button.innerHTML = originalHtml;
  }
}

// Delegación de eventos para las tarjetas.
elements.eventsContainer.addEventListener("click", async (event) => {
  const deleteButton = event.target.closest(".delete-event-btn");

  if (deleteButton) {
    await handleDeleteEvent(deleteButton);
    return;
  }

  const copyButton = event.target.closest(".copy-code-btn");

  if (!copyButton) return;

  try {
    await navigator.clipboard.writeText(copyButton.dataset.code || "");

    const previousHtml = copyButton.innerHTML;

    copyButton.innerHTML = '<i class="bi bi-check" aria-hidden="true"></i>';

    copyButton.classList.add("btn-success");
    copyButton.setAttribute("aria-label", "Código copiado");

    setTimeout(() => {
      copyButton.innerHTML = previousHtml;
      copyButton.classList.remove("btn-success");
      copyButton.setAttribute("aria-label", "Copiar código de invitación");
    }, 1800);
  } catch (error) {
    console.error("[Amigo Invisible] No se pudo copiar el código:", error);

    showError(
      "No se pudo copiar el código. Seleccionalo y copialo manualmente.",
    );
  }
});

// Reintentar carga de eventos.
elements.eventsEmpty.addEventListener("click", (event) => {
  if (event.target.closest("#retryEventsButton")) {
    loadEvents();
  }
});

// Unirse a un evento.
elements.joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const code = elements.joinCode.value.trim().toUpperCase();

  elements.joinCode.value = code;

  if (!elements.joinForm.checkValidity()) {
    event.stopPropagation();
    elements.joinForm.classList.add("was-validated");
    elements.joinCode.focus();
    return;
  }

  const submitButton = elements.joinForm.querySelector('button[type="submit"]');

  const originalHtml = submitButton.innerHTML;

  submitButton.disabled = true;
  submitButton.innerHTML = `
    <span class="spinner-border spinner-border-sm me-2"></span>
    Uniéndote...
  `;

  try {
    await joinEvent(code);

    showSuccess("¡Te sumaste al evento!");

    elements.joinForm.reset();
    elements.joinForm.classList.remove("was-validated");

    await loadEvents();
  } catch (error) {
    showError(error.message || "Error al unirse al evento.");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = originalHtml;
  }
});

elements.joinCode.addEventListener("input", () => {
  elements.joinCode.value = elements.joinCode.value
    .toUpperCase()
    .replace(/\s/g, "");
});

// Cerrar sesión.
elements.navLogout.addEventListener("click", (event) => {
  event.preventDefault();
  logout();
});

async function initialize() {
  try {
    const { data, error } = await supabase.auth.getUser();

    if (error && error.name !== "AuthSessionMissingError") {
      console.warn("[Amigo Invisible] Error al validar la sesión:", error);
    }

    currentUser = data?.user || null;

    const urlParams = new URLSearchParams(window.location.search);

    const inviteCode = (urlParams.get("code") || "").trim().toUpperCase();

    const isValidInviteCode = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(inviteCode);

    if (!currentUser) {
      const loginUrl = new URL("../index/", window.location.href);

      if (isValidInviteCode) {
        loginUrl.searchParams.set("code", inviteCode);
      }

      window.location.replace(loginUrl.href);
      return;
    }

    if (urlParams.has("code") && isValidInviteCode) {
      try {
        await joinEvent(inviteCode);

        showSuccess("¡Te sumaste al evento!");

        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
      } catch (error) {
        showError(error.message || "No pudimos aceptar la invitación.");
      }
    }

    await loadUserProfile();
    await loadEvents();
  } catch (error) {
    console.error("[Amigo Invisible] Error al inicializar:", error);

    const urlParams = new URLSearchParams(window.location.search);

    const inviteCode = (urlParams.get("code") || "").trim().toUpperCase();

    const isValidInviteCode = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(inviteCode);

    if (isValidInviteCode) {
      const loginUrl = new URL("../index/", window.location.href);

      loginUrl.searchParams.set("code", inviteCode);

      window.location.replace(loginUrl.href);
    } else {
      showError(
        "No se pudo iniciar la página. Actualizá e intentá nuevamente.",
      );
    }
  }
}

initialize();
