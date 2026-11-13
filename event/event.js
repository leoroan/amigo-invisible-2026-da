import { getCurrentUser, getCurrentProfile, logout } from "../js/auth.js";
import {
  getEventById,
  getEventMembers,
  getEventStatus,
  hasAssignments,
  removeEventMember,
  deleteEvent,
} from "../js/events.js";
import {
  executeDraw,
  cancelDrawEvent,
  fetchMyAssignment,
  fetchReveal,
  isEventRevealed,
  setupAssignmentReveal,
} from "../js/draw.js";
import {
  getAvatarUrl,
  getDisplayName,
  getSafeHttpUrl,
  initToasts,
  showError,
  showSuccess,
} from "../js/ui.js";

initToasts();

const params = new URLSearchParams(window.location.search);
const eventId = params.get("id");

const elements = {
  navUserName: document.getElementById("navUserName"),
  navAvatar: document.getElementById("navAvatar"),
  navLogout: document.getElementById("navLogout"),
  eventLoading: document.getElementById("eventLoading"),
  eventContent: document.getElementById("eventContent"),
  eventTitle: document.getElementById("eventTitle"),
  eventStatus: document.getElementById("eventStatus"),
  inviteLinkInput: document.getElementById("inviteLinkInput"),
  inviteLinkContainer: document.getElementById("inviteLinkContainer"),
  membersGrid: document.getElementById("membersGrid"),
  membersCount: document.getElementById("membersCount"),
  drawSection: document.getElementById("drawSection"),
  organizerActions: document.getElementById("organizerActions"),
  deleteEventBtn: document.getElementById("deleteEventBtn"),
  revealSection: document.getElementById("revealSection"),
  revealTableBody: document.getElementById("revealTableBody"),
  countdownTitle: document.getElementById("countdownTitle"),
  countdownDays: document.getElementById("countdownDays"),
  countdownHours: document.getElementById("countdownHours"),
  countdownMinutes: document.getElementById("countdownMinutes"),
  countdownSeconds: document.getElementById("countdownSeconds"),
  actionModal: document.getElementById("eventActionModal"),
  actionTitle: document.getElementById("eventActionTitle"),
  actionMessage: document.getElementById("eventActionMessage"),
  actionWarning: document.querySelector("#eventActionWarning span"),
  actionConfirm: document.getElementById("eventActionConfirmBtn"),
};

let currentEvent = null;
let currentUserId = null;
let isCreator = false;
let countdownInterval = null;
let pendingEventAction = null;
let eventActionInProgress = false;
const actionModal = new bootstrap.Modal(elements.actionModal);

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

function showActionConfirmation({
  title,
  message,
  warning,
  confirmLabel,
  confirmClass = "btn-ai",
  onConfirm,
}) {
  pendingEventAction = onConfirm;
  elements.actionTitle.textContent = title;
  elements.actionMessage.textContent = message;
  elements.actionWarning.textContent = warning;
  elements.actionConfirm.textContent = confirmLabel;
  elements.actionConfirm.className = `btn ${confirmClass}`;
  actionModal.show();
}

async function loadUserNav() {
  const profile = await getCurrentProfile();
  if (!profile) return;

  elements.navUserName.textContent = getDisplayName(profile);
  const avatar = getAvatarUrl(profile);
  if (avatar) {
    elements.navAvatar.src = avatar;
    elements.navAvatar.classList.remove("d-none");
  } else {
    elements.navAvatar.classList.add("d-none");
  }
}

async function loadEventMembers({ canManageMembers }) {
  try {
    const members = await getEventMembers(eventId);
    elements.membersCount.textContent = String(members.length);
    elements.membersGrid.innerHTML = members
      .map((member) => {
        const profile = Array.isArray(member.profiles)
          ? member.profiles[0]
          : member.profiles || {};
        const avatar = getSafeHttpUrl(profile.avatar_url);
        const name = getDisplayName(profile);
        const isOrganizer = member.user_id === currentEvent.created_by;
        const canRemove = canManageMembers && member.user_id !== currentUserId;
        const avatarMarkup = avatar
          ? `<img src="${escapeHtml(avatar)}" class="member-avatar" alt="" loading="lazy">`
          : '<div class="member-avatar-placeholder" aria-hidden="true"><i class="bi bi-person"></i></div>';
        const removeButton = canRemove
          ? `<button class="member-remove-btn remove-member-btn" type="button" data-member-id="${escapeHtml(member.user_id)}" data-member-name="${escapeHtml(name)}" aria-label="Quitar a ${escapeHtml(name)} del evento" title="Quitar participante"><i class="bi bi-person-dash" aria-hidden="true"></i></button>`
          : "";

        return `
        <article class="member-card">
          <div class="member-card-info">
            ${avatarMarkup}
            <div class="min-w-0">
              <div class="member-name">${escapeHtml(name)}</div>
              <span class="member-role-label">${isOrganizer ? "Organizador" : "Participante"}</span>
            </div>
          </div>
          ${removeButton}
        </article>
      `;
      })
      .join("");
    return members;
  } catch (error) {
    console.error("No se pudo cargar la lista de participantes:", error);
    elements.membersCount.textContent = "—";
    elements.membersGrid.innerHTML =
      '<p class="text-muted" role="status">No se pudo cargar la lista de participantes.</p>';
    return null;
  }
}

function setupCountdown(eventDateTime) {
  window.clearInterval(countdownInterval);
  const target = new Date(eventDateTime).getTime();
  let eventHasStarted = Date.now() >= target;

  const update = () => {
    const difference = target - Date.now();
    if (difference <= 0) {
      elements.countdownDays.textContent = "00";
      elements.countdownHours.textContent = "00";
      elements.countdownMinutes.textContent = "00";
      elements.countdownSeconds.textContent = "00";
      elements.countdownTitle.textContent = "Encuentro iniciado";

      if (!eventHasStarted) {
        eventHasStarted = true;
        window.clearInterval(countdownInterval);
        void loadEvent();
      }
      return;
    }

    elements.countdownTitle.textContent = "Falta para el encuentro";
    const days = Math.floor(difference / 86_400_000);
    const hours = Math.floor((difference % 86_400_000) / 3_600_000);
    const minutes = Math.floor((difference % 3_600_000) / 60_000);
    const seconds = Math.floor((difference % 60_000) / 1_000);
    elements.countdownDays.textContent = String(days).padStart(2, "0");
    elements.countdownHours.textContent = String(hours).padStart(2, "0");
    elements.countdownMinutes.textContent = String(minutes).padStart(2, "0");
    elements.countdownSeconds.textContent = String(seconds).padStart(2, "0");
  };

  update();
  countdownInterval = window.setInterval(update, 1000);
}

async function loadEvent() {
  try {
    currentEvent = await getEventById(eventId);
    const user = await getCurrentUser();
    currentUserId = user?.id || null;
    isCreator = Boolean(
      currentUserId && currentEvent.created_by === currentUserId,
    );
    const eventIsUpcoming = getEventStatus(currentEvent) === "active";

    elements.eventTitle.textContent = currentEvent.name;
    document.getElementById("eventCodeDisplay").textContent =
      currentEvent.event_code.toUpperCase();
    document.getElementById("eventDate").textContent = new Date(
      currentEvent.event_datetime,
    ).toLocaleString("es-AR", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    document.getElementById("eventLocation").textContent =
      currentEvent.location;
    document.getElementById("eventMin").textContent = Number(
      currentEvent.gift_min_value,
    ).toLocaleString("es-AR");
    document.getElementById("eventMax").textContent = Number(
      currentEvent.gift_max_value,
    ).toLocaleString("es-AR");

    elements.eventStatus.textContent = eventIsUpcoming
      ? "Próximo"
      : "Encuentro iniciado";
    elements.eventStatus.classList.toggle("is-completed", !eventIsUpcoming);

    const inviteUrl = new URL("../join/", window.location.href);
    inviteUrl.searchParams.set("code", currentEvent.event_code);
    elements.inviteLinkInput.value = inviteUrl.href;

    let assignmentsExist = null;
    try {
      assignmentsExist = await hasAssignments(eventId);
    } catch (error) {
      console.error("No se pudo consultar el estado del sorteo:", error);
    }

    const canDeleteEvent = isCreator && eventIsUpcoming;

    elements.deleteEventBtn.classList.toggle("d-none", !canDeleteEvent);

    const canInvite =
      isCreator && eventIsUpcoming && assignmentsExist === false;
    elements.inviteLinkContainer.classList.toggle("d-none", !canInvite);
    document
      .getElementById("eventCodeDisplay")
      .classList.toggle("d-none", !canInvite);
    setupCountdown(currentEvent.event_datetime);
    elements.eventLoading.classList.add("d-none");
    elements.eventContent.classList.remove("d-none");

    const canManageMembers = canInvite;
    const members = await loadEventMembers({ canManageMembers });
    if (assignmentsExist === null) {
      elements.drawSection.innerHTML =
        '<div class="alert alert-warning" role="status">No pudimos confirmar el estado del sorteo. Por seguridad, no se habilitan acciones sobre participantes ni el sorteo.</div>';
      return;
    }

    try {
      await setupDrawUI(assignmentsExist, members?.length || 0);
    } catch (error) {
      console.error("No se pudo cargar el sorteo:", error);
      elements.drawSection.innerHTML =
        '<div class="alert alert-warning" role="status">El evento está disponible, pero no pudimos cargar el estado del sorteo. Actualizá la página para reintentar.</div>';
    }
  } catch (error) {
    console.error("No se pudo abrir el evento:", error);
    elements.eventLoading.innerHTML =
      '<div class="alert alert-danger" role="alert">No pudimos abrir este evento. Iniciá sesión con la cuenta invitada o volvé a tus eventos para entrar con el código.</div><a href="../join/" class="btn btn-ai mt-3">Volver a mis eventos</a>';
  }
}

async function setupDrawUI(alreadyHasAssignments, memberCount) {
  elements.organizerActions.classList.add("d-none");
  elements.organizerActions.replaceChildren();
  elements.revealSection.classList.add("d-none");

  if (isEventRevealed(currentEvent)) {
    if (!alreadyHasAssignments) {
      elements.drawSection.innerHTML = `
        <section class="card">
          <div class="card-body">
            <span class="page-eyebrow">Encuentro iniciado</span>
            <h3>El sorteo ya no está disponible</h3>
            <p class="mb-0">La fecha del encuentro pasó sin asignaciones. La lista de participantes y las acciones del evento quedaron cerradas.</p>
          </div>
        </section>
      `;
      return;
    }

    elements.drawSection.innerHTML = `
      <div class="alert alert-info" role="status">
        <i class="bi bi-info-circle me-2" aria-hidden="true"></i>La fecha del encuentro ya llegó. Acá están los resultados del sorteo.
      </div>
    `;
    elements.revealSection.classList.remove("d-none");
    const revealData = await fetchReveal(eventId);
    elements.revealTableBody.innerHTML = revealData
      .map(
        (row) => `
      <tr>
        <td>${escapeHtml(row.giver_name)}</td>
        <td><span class="reveal-arrow" aria-hidden="true">→</span> ${escapeHtml(row.receiver_name)}</td>
      </tr>
    `,
      )
      .join("");
    return;
  }

  if (alreadyHasAssignments) {
    const assignment = await fetchMyAssignment(eventId);
    if (assignment?.length) {
      const receiver = assignment[0];
      const receiverName =
        receiver.receiver_alias ||
        `${receiver.receiver_first_name} ${receiver.receiver_last_name}`.trim();
      elements.drawSection.innerHTML = `
        <section class="assignment-panel">
          <span class="assignment-kicker">Tu momento secreto</span>
          <h3>Ya tenés a quién sorprender</h3>
          <div class="assignment-receiver-hidden" id="receiverName" hidden>${escapeHtml(receiverName)}</div>
          <p class="assignments-hidden-note">Revelá tu asignación cuando estés a solas.</p>
          <div class="assignment-actions">
            <button class="assignment-reveal-btn" id="assignmentRevealBtn" type="button" aria-expanded="false" aria-controls="receiverName">Ver quién te tocó</button>
            <a class="btn btn-light assignment-wishlist-link" href="../wishlist/?user=${encodeURIComponent(receiver.receiver_id)}" hidden>Ver su wishlist <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i></a>
          </div>
        </section>
      `;
      setupAssignmentReveal(elements.drawSection);
    } else {
      elements.drawSection.innerHTML =
        '<div class="alert alert-warning" role="status">No encontramos una asignación para tu usuario en este evento.</div>';
    }
  } else if (isCreator) {
    const canDraw = memberCount >= 2;
    elements.drawSection.innerHTML = `
      <section class="card">
        <div class="card-body">
          <span class="page-eyebrow">Sorteo</span>
          <h3>Aún no se realizó el sorteo</h3>
          <p>${canDraw ? "Cuando estés listo, asigná a cada participante su amigo invisible." : "Invitá al menos a una persona más para habilitar el sorteo."}</p>
          ${canDraw ? '<button class="btn btn-ai" id="runDrawButton" type="button"><i class="bi bi-shuffle me-2" aria-hidden="true"></i>Realizar sorteo</button>' : ""}
        </div>
      </section>
    `;

    const runDrawButton = document.getElementById("runDrawButton");
    runDrawButton?.addEventListener("click", () =>
      showActionConfirmation({
        title: "Realizar sorteo",
        message:
          "Se asignará una persona destinataria a cada participante. Revisá que la lista esté completa antes de continuar.",
        warning:
          "El sorteo solo puede realizarse antes de la fecha del encuentro y no se puede repetir mientras esté vigente.",
        confirmLabel: "Confirmar sorteo",
        onConfirm: async () => {
          const succeeded = await executeDraw(eventId);
          if (succeeded) await loadEvent();
        },
      }),
    );
  } else {
    elements.drawSection.innerHTML = `
      <section class="card">
        <div class="card-body">
          <span class="page-eyebrow">Sorteo</span>
          <h3>El organizador todavía no sorteó</h3>
          <p class="mb-0">El sorteo se habilita cuando hay al menos dos participantes y antes de la fecha del encuentro.</p>
        </div>
      </section>
    `;
  }

  if (!isCreator) return;
  elements.organizerActions.classList.remove("d-none");

  if (alreadyHasAssignments) {
    elements.organizerActions.innerHTML = `
      <section class="card">
        <div class="card-body">
          <span class="page-eyebrow">Organización</span>
          <h3>Administrar sorteo</h3>
          <p>La lista ya está cerrada para este sorteo. Si necesitás corregirlo, podés cancelarlo antes de la fecha del encuentro.</p>
          <div class="d-flex flex-wrap gap-2">
            <button class="btn btn-outline-danger" id="cancelDrawButton" type="button"><i class="bi bi-trash me-2" aria-hidden="true"></i>Cancelar sorteo</button>
            <button class="btn btn-outline-ai" id="redrawButton" type="button"><i class="bi bi-shuffle me-2" aria-hidden="true"></i>Volver a sortear</button>
          </div>
        </div>
      </section>
    `;

    document.getElementById("cancelDrawButton").addEventListener("click", () =>
      showActionConfirmation({
        title: "Cancelar sorteo",
        message: "Se eliminarán todas las asignaciones vigentes del evento.",
        warning:
          "Esta opción solo está disponible antes de la fecha del encuentro.",
        confirmLabel: "Cancelar sorteo",
        confirmClass: "btn-danger",
        onConfirm: async () => {
          await cancelDrawEvent(eventId);
          showSuccess("Sorteo cancelado.");
          await loadEvent();
        },
      }),
    );

    document.getElementById("redrawButton").addEventListener("click", () =>
      showActionConfirmation({
        title: "Volver a sortear",
        message:
          "Se reemplazará el reparto actual por una nueva asignación aleatoria.",
        warning:
          "Todas las personas deberán consultar nuevamente su asignación.",
        confirmLabel: "Volver a sortear",
        confirmClass: "btn-danger",
        onConfirm: async () => {
          await cancelDrawEvent(eventId);
          const succeeded = await executeDraw(eventId);
          if (succeeded) {
            showSuccess("Se realizó un nuevo sorteo.");
            await loadEvent();
          }
        },
      }),
    );
    return;
  }

  elements.organizerActions.innerHTML = `
    <section class="card">
      <div class="card-body">
        <span class="page-eyebrow">Organización</span>
        <h3>Gestionar participantes</h3>
        <p class="mb-3">Podés quitar personas mientras el encuentro no haya comenzado y todavía no exista un sorteo.</p>
        <button class="btn btn-outline-ai" id="copyInviteLinkBtn2" type="button"><i class="bi bi-copy me-2" aria-hidden="true"></i>Copiar invitación</button>
      </div>
    </section>
  `;

  document
    .getElementById("copyInviteLinkBtn2")
    .addEventListener("click", copyInviteLink);
}

async function copyInviteLink() {
  const link = elements.inviteLinkInput.value;
  if (!link) return;

  try {
    await navigator.clipboard.writeText(link);
    showSuccess("Enlace de invitación copiado.");
  } catch {
    showError(
      "No se pudo copiar el enlace. Seleccionalo y copialo manualmente.",
    );
  }
}

elements.actionConfirm.addEventListener("click", async () => {
  if (!pendingEventAction || eventActionInProgress) return;

  eventActionInProgress = true;
  elements.actionConfirm.disabled = true;
  const originalLabel = elements.actionConfirm.textContent;
  elements.actionConfirm.textContent = "Procesando…";

  try {
    await pendingEventAction();
  } catch (error) {
    showError(error.message || "No se pudo completar la acción.");
  } finally {
    pendingEventAction = null;
    eventActionInProgress = false;
    elements.actionConfirm.disabled = false;
    elements.actionConfirm.textContent = originalLabel;
    actionModal.hide();
  }
});

elements.actionModal.addEventListener("hidden.bs.modal", () => {
  if (!eventActionInProgress) pendingEventAction = null;
});

elements.membersGrid.addEventListener("click", (event) => {
  const button = event.target.closest(".remove-member-btn");
  if (!button) return;

  const memberName = button.dataset.memberName || "esta persona";
  showActionConfirmation({
    title: "Quitar participante",
    message: `Vas a quitar a ${memberName} de este evento.`,
    warning:
      "Solo se puede hacer antes de la fecha del encuentro y mientras no haya asignaciones.",
    confirmLabel: "Quitar participante",
    confirmClass: "btn-danger",
    onConfirm: async () => {
      await removeEventMember(eventId, button.dataset.memberId);
      showSuccess(`${memberName} ya no participa del evento.`);
      await loadEvent();
    },
  });
});

document
  .getElementById("copyInviteLinkBtn")
  .addEventListener("click", copyInviteLink);
elements.navLogout.addEventListener("click", (event) => {
  event.preventDefault();
  logout();
});

elements.deleteEventBtn.addEventListener("click", () => {
  showActionConfirmation({
    title: "Eliminar evento",
    message: `¿Estás seguro de que querés eliminar "${currentEvent.name}"?`,
    warning:
      "Esta acción es irreversible. Se eliminarán el evento, sus participantes y las asignaciones asociadas.",
    confirmLabel: "Eliminar evento",
    confirmClass: "btn-danger",
    onConfirm: async () => {
      await deleteEvent(eventId);
      window.location.replace("../join/");
    },
  });
});

if (!eventId) {
  window.location.replace("../join/");
} else {
  void loadUserNav();
  void loadEvent();
}
