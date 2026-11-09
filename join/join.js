import { supabase } from '../js/supabase-client.js';
    import { getCurrentUser, getCurrentProfile, logout } from '../js/auth.js';
    import { getMyEvents, getEventStatus, formatDateTime, joinEvent, runDraw } from '../js/events.js';
    import {
      showError, showSuccess, initToasts, getDisplayName, getAvatarUrl, formatCurrency
    } from '../js/ui.js';

    initToasts();

    const elements = {
      navUserName: document.getElementById('navUserName'),
      navAvatar: document.getElementById('navAvatar'),
      navLogout: document.getElementById('navLogout'),
      welcomeName: document.getElementById('welcomeName'),
      eventsLoading: document.getElementById('eventsLoading'),
      eventsEmpty: document.getElementById('eventsEmpty'),
      eventsContainer: document.getElementById('eventsContainer'),
      eventsCount: document.getElementById('eventsCount'),
      noEventsNotice: document.getElementById('noEventsNotice'),
      joinForm: document.getElementById('joinForm'),
      joinCode: document.getElementById('joinEventCode'),
    };

    let currentUser = null;

    function escapeHtml(value) {
      return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]);
    }

    function renderMemberAvatar(profile) {
      const url = getAvatarUrl(profile);
      if (url) {
        return `<img class="member-avatar"
          src="${escapeHtml(url)}"
          alt="${escapeHtml(`${profile.first_name || 'Usuario'} ${profile.last_name || ''}`.trim())}"
          loading="lazy">`;
      }
      return '<div class="join-member-avatar-placeholder"><i class="bi bi-person-circle"></i></div>';
    }

    function renderMembers(members = []) {
      if (!members.length) return '';
      const visibleMembers = members.slice(0, 4).map(profile => `
        <div class="join-member-group">
          ${renderMemberAvatar(profile)}
          <span class="join-member-name" title="${escapeHtml(getDisplayName(profile))}">
            ${escapeHtml(getDisplayName(profile))}
          </span>
        </div>
      `).join('');

      const remaining = members.length > 4
        ? `<span class="join-member-count">+${members.length - 4} más</span>`
        : '';

      return `
        <div class="join-event-members">
          <span class="members-title">Participantes</span>
          ${visibleMembers}
          # ${remaining}
        <!-- join-event-members desactivado - usa .event-card-members en su lugar -->
        `;
    }

    async function loadUserProfile() {
      const profile = await getCurrentProfile();

      if (profile) {
        const displayName = getDisplayName(profile);
        elements.navUserName.textContent = displayName;
        elements.welcomeName.textContent = `¡Hola, ${displayName}! 👋`;

        const avatarUrl = getAvatarUrl(profile);
        if (avatarUrl) {
          elements.navAvatar.src = avatarUrl;
          elements.navAvatar.style.display = 'inline-block';
        } else {
          elements.navAvatar.style.display = 'none';
        }
        return;
      }

      const user = await getCurrentUser();
      const fallbackName = user?.email || '¡Hola!';
      elements.navUserName.textContent = fallbackName;
      elements.welcomeName.textContent = `¡Hola, ${fallbackName}! 👋`;
      elements.navAvatar.style.display = 'none';
    }

    function renderEvent(event, currentUserId) {
      const status = getEventStatus(event);
      const isCompleted = status === 'completed';
      const isCreator = event.created_by === currentUserId;
      const members = Array.isArray(event.event_members) ? event.event_members : [];
      const eventCode = String(event.event_code || '').toUpperCase();

      return `
        <div class="col-md-6 col-xl-4">
          <article class="join-event-card event-card h-100">
            <div class="event-card-top">
              <span class="event-status ${isCompleted ? 'is-completed' : 'is-active'}">
                <span class="event-status-dot"></span>
                ${isCompleted ? 'Finalizado' : 'En preparación'}
              </span>
              ${isCreator ? '<span class="event-role"><i class="bi bi-star-fill me-1"></i>Organizador</span>' : ''}
            </div>

            <div class="event-card-main">
              <h3 class="event-card-title">${escapeHtml(event.name)}</h3>

              <div class="event-card-details">
                <div class="event-detail">
                  <span class="event-detail-icon"><i class="bi bi-calendar3"></i></span>
                  <span>${escapeHtml(formatDateTime(event.event_datetime))}</span>
                </div>
                <div class="event-detail">
                  <span class="event-detail-icon"><i class="bi bi-geo-alt"></i></span>
                  <span>${escapeHtml(event.location || 'Lugar a confirmar')}</span>
                </div>
                <div class="event-detail">
                  <span class="event-detail-icon"><i class="bi bi-gift"></i></span>
                  <span>${escapeHtml(formatCurrency(event.gift_min_value))} – ${escapeHtml(formatCurrency(event.gift_max_value))}</span>
                </div>
              </div>
            </div>

            <div class="event-card-members">
              <div class="event-card-members-heading">
                <span>Participantes</span>
                <span class="event-member-total">${members.length}</span>
              </div>
              ${members.length
                ? renderMembers(members)
                : '<p class="event-no-members mb-0">Todavía no hay participantes.</p>'}
            </div>

            <div class="event-card-footer">
              <div class="event-code-row">
                <div>
                  <span class="event-code-label">Código de invitación</span>
                  <strong class="event-code-value">${escapeHtml(eventCode || '—')}</strong>
                </div>
                <button class="event-copy-btn copy-code-btn" type="button"
                        data-code="${escapeHtml(event.event_code || '')}"
                        aria-label="Copiar código de invitación" title="Copiar código">
                  <i class="bi bi-copy"></i>
                </button>
              </div>

              <div class="event-card-actions">
                <a href="../event/?id=${encodeURIComponent(event.id)}" class="btn btn-outline-ai">
                  Ver evento <i class="bi bi-arrow-up-right ms-1"></i>
                </a>
                ${isCreator && !isCompleted ? `
                  <button class="btn btn-ai run-draw-btn" type="button" data-id="${escapeHtml(event.id)}">
                    <i class="bi bi-shuffle me-1"></i>Sortear
                  </button>
                ` : ''}
              </div>
            </div>
          </article>
        </div>
      `;
    }

    async function loadEvents() {
      elements.eventsLoading.classList.remove('d-none');
      elements.eventsEmpty.classList.add('d-none');
      elements.eventsContainer.classList.add('d-none');
      elements.eventsLoading.innerHTML = `
        <div class="spinner-border-ai text-ai" role="status" aria-label="Cargando"></div>
        <p class="mt-3 text-muted">Cargando tus eventos...</p>
      `;

      try {
        const events = await getMyEvents(currentUser.id);
        elements.eventsLoading.classList.add('d-none');
        elements.eventsCount.textContent = String(events?.length || 0);

        if (!events?.length) {
          elements.eventsContainer.innerHTML = '';
          elements.eventsEmpty.classList.remove('d-none');
          elements.noEventsNotice.textContent = 'Todavía no participás en ningún evento.';
          return;
        }

        elements.eventsEmpty.classList.add('d-none');
        elements.eventsContainer.classList.remove('d-none');
        elements.noEventsNotice.textContent =
          `${events.length} ${events.length === 1 ? 'evento' : 'eventos'} en tu cuenta.`;

        elements.eventsContainer.innerHTML = events
          .map(event => renderEvent(event, currentUser.id))
          .join('');

      } catch (error) {
        console.error('[Amigo Invisible] Error al cargar eventos:', error);
        elements.eventsLoading.classList.add('d-none');
        elements.eventsContainer.classList.add('d-none');
        elements.eventsEmpty.classList.remove('d-none');
        elements.eventsCount.textContent = '0';
        elements.eventsEmpty.innerHTML = `
          <div class="empty-icon"><i class="bi bi-exclamation-triangle"></i></div>
          <h3 class="fw-semibold">No se pudieron cargar los eventos</h3>
          <p class="text-muted">Revisá tu conexión e intentá nuevamente.</p>
          <button type="button" class="btn btn-outline-ai mt-3" id="retryEventsButton">
            <i class="bi bi-arrow-clockwise me-1"></i>Reintentar
          </button>
        `;
        document.getElementById('retryEventsButton')
          .addEventListener('click', loadEvents, { once: true });
      }
    }

    elements.eventsContainer.addEventListener('click', async event => {
      const copyButton = event.target.closest('.copy-code-btn');
      if (copyButton) {
        try {
          await navigator.clipboard.writeText(copyButton.dataset.code || '');
          const previousHtml = copyButton.innerHTML;
          copyButton.innerHTML = '<i class="bi bi-check me-1"></i>¡Copiado!';
          copyButton.classList.add('btn-success');
          setTimeout(() => {
            copyButton.innerHTML = previousHtml;
            copyButton.classList.remove('btn-success');
          }, 1800);
        } catch (error) {
          console.error('[Amigo Invisible] No se pudo copiar el código:', error);
          showError('No se pudo copiar el código. Seleccionalo y copialo manualmente.');
        }
        return;
      }

      const drawButton = event.target.closest('.run-draw-btn');
      if (!drawButton) return;

      if (!confirm('¿Estás seguro de ejecutar el sorteo? Esta acción no se podrá deshacer.')) return;

      const originalHtml = drawButton.innerHTML;
      drawButton.disabled = true;
      drawButton.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Procesando...';

      try {
        await runDraw(drawButton.dataset.id);
        showSuccess('¡Sorteo ejecutado!');
        await loadEvents();
      } catch (error) {
        showError(error.message || 'Error al ejecutar el sorteo.');
      } finally {
        drawButton.disabled = false;
        drawButton.innerHTML = originalHtml;
      }
    });

    elements.joinForm.addEventListener('submit', async event => {
      event.preventDefault();

      const code = elements.joinCode.value.trim().toUpperCase();
      elements.joinCode.value = code;

      if (!elements.joinForm.checkValidity()) {
        event.stopPropagation();
        elements.joinForm.classList.add('was-validated');
        elements.joinCode.focus();
        return;
      }

      const submitButton = elements.joinForm.querySelector('button[type="submit"]');
      const originalHtml = submitButton.innerHTML;
      submitButton.disabled = true;
      submitButton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Uniendo...';

      try {
        await joinEvent(code);
        showSuccess('¡Te sumaste al evento!');
        elements.joinForm.reset();
        elements.joinForm.classList.remove('was-validated');
        await loadEvents();
      } catch (error) {
        showError(error.message || 'Error al unirse al evento.');
      } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = originalHtml;
      }
    });

    elements.joinCode.addEventListener('input', () => {
      elements.joinCode.value = elements.joinCode.value.toUpperCase().replace(/\s/g, '');
    });

    elements.navLogout.addEventListener('click', event => {
      event.preventDefault();
      logout();
    });

    async function initialize() {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error && error.name !== 'AuthSessionMissingError') {
          console.warn('[Amigo Invisible] Error al validar la sesión:', error);
        }

        currentUser = data?.user || null;

        // Mantiene el código de invitación al enviar al usuario al login.
        const urlParams = new URLSearchParams(window.location.search);
        const inviteCode = (urlParams.get('code') || '').trim().toUpperCase();
        const isValidInviteCode = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(inviteCode);

        if (!currentUser) {
          const loginUrl = new URL('../index/', window.location.href);
          if (isValidInviteCode) loginUrl.searchParams.set('code', inviteCode);
          window.location.replace(loginUrl.href);
          return;
        }

        if (currentUser && urlParams.has('code') && isValidInviteCode) {
          // Ya hay usuario con código válido: unirse directamente
          try {
            await joinEvent(inviteCode);
            showSuccess('¡Te sumaste al evento!');
            window.history.replaceState({}, document.title, window.location.pathname);
          } catch (error) {
            showError(error.message || 'No pudimos aceptar la invitación.');
          }
        }

        await loadUserProfile();
        await loadEvents();
      } catch (error) {
        // Si falla todo, intentar aun así redirigir si hay código de invitación
        const urlParams = new URLSearchParams(window.location.search);
        const inviteCode = (urlParams.get('code') || '').trim().toUpperCase();
        const isValidInviteCode = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/.test(inviteCode);
        if (isValidInviteCode) {
          window.location.replace(`../index/?${new URLSearchParams({ code: inviteCode }).toString()}`);
        } else {
          showError('No se pudo iniciar la página. Actualizá e intentá nuevamente.');
        }
      }
    }

    initialize();
