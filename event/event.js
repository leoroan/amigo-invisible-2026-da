import { getCurrentUser, getCurrentProfile, logout } from '../js/auth.js';
    import { getEventById, getEventMembers, hasAssignments, runDraw, getMyAssignment, revealEvent, formatDateTime, getEventStatus } from '../js/events.js';
    import { executeDraw, cancelDrawEvent, fetchMyAssignment, fetchReveal, isEventRevealed, setupAssignmentReveal } from '../js/draw.js';
    import { showError, showSuccess, initToasts, getDisplayName, getAvatarUrl, getSafeHttpUrl } from '../js/ui.js';

    initToasts();

    const params = new URLSearchParams(window.location.search);
    const eventId = params.get('id');
    if (!eventId) { window.location.href = '../join/'; }

    const navUserName = document.getElementById('navUserName');
    const navAvatar = document.getElementById('navAvatar');
    const navLogout = document.getElementById('navLogout');
    const eventLoading = document.getElementById('eventLoading');
    const eventContent = document.getElementById('eventContent');
    const drawSection = document.getElementById('drawSection');
    const revealSection = document.getElementById('revealSection');

    let currentEvent = null;
    let isCreator = false;
    let userProfile = null;

    async function loadUserNav() {
      const profile = await getCurrentProfile();
      if (profile) {
        if (navUserName) navUserName.textContent = getDisplayName(profile);
        const avatar = getAvatarUrl(profile);
        if (avatar) navAvatar.src = avatar;
        userProfile = profile;
      }
    }

    async function loadEventMembers(membersGrid) {
      try {
        const members = await getEventMembers(eventId);
        membersGrid.innerHTML = members.map((member) => {
          const profile = member.profiles || {};
          const avatar = getSafeHttpUrl(profile.avatar_url);
          const name = profile.alias?.trim()
            || [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
            || 'Participante';
          return `
            <div class="member-card">
              ${avatar ? `<img src="${escapeHtml(avatar)}" class="member-avatar" alt="" loading="lazy">` : `<div class="member-avatar-placeholder" aria-hidden="true"><i class="bi bi-person"></i></div>`}
              <div class="member-name">${escapeHtml(name)}</div>
            </div>
          `;
        }).join('');
      } catch (error) {
        console.error('No se pudo cargar la lista de participantes:', error);
        membersGrid.innerHTML = '<p class="text-muted" role="status">No se pudo cargar la lista de participantes.</p>';
      }
    }

    async function loadEvent() {
      try {
        currentEvent = await getEventById(eventId);
        const user = await getCurrentUser();
        isCreator = Boolean(user && currentEvent.created_by === user.id);

        document.getElementById('eventTitle').textContent = currentEvent.name;
        document.getElementById('eventCodeDisplay').textContent = currentEvent.event_code.toUpperCase();
        document.getElementById('eventDate').textContent = formatDateTime(currentEvent.event_datetime);
        document.getElementById('eventLocation').textContent = currentEvent.location;
        document.getElementById('eventMin').textContent = parseFloat(currentEvent.gift_min_value);
        document.getElementById('eventMax').textContent = parseFloat(currentEvent.gift_max_value);


        const inviteUrl = new URL('../join/', window.location.href);
        inviteUrl.searchParams.set('code', currentEvent.event_code);
        const inviteLink = inviteUrl.href;
        document.getElementById('inviteLinkInput').value = inviteLink;
        const inviteLinkContainer = document.querySelector('.invitation-link');
        if (inviteLinkContainer) {
          inviteLinkContainer.style.display = isCreator ? 'block' : 'none';
        }

        const copyInviteLinkBtn = document.getElementById('copyInviteLinkBtn');
        if (copyInviteLinkBtn) {
          copyInviteLinkBtn.addEventListener('click', async () => {
            const link = document.getElementById('inviteLinkInput').value;
            if (!link) return;
            try {
              await navigator.clipboard.writeText(link);
              const btn = document.getElementById('copyInviteLinkBtn');
              btn.innerHTML = '<i class="bi bi-check"></i> ¡Copiado!';
              btn.classList.add('btn-success');
              setTimeout(() => {
                btn.innerHTML = '<i class="bi bi-copy me-1"></i>Copiar link';
                btn.classList.remove('btn-success');
              }, 2000);
            } catch (err) {
              console.error('Error copying invite link:', err);
            }
          });
        }

        setupCountdown(currentEvent.event_datetime);
        eventLoading.classList.add('d-none');
        eventContent.classList.remove('d-none');

        void loadEventMembers(document.getElementById('membersGrid'));
        void setupDrawUI().catch((error) => {
          console.error('No se pudo cargar el estado del sorteo:', error);
          drawSection.innerHTML = '<div class="alert alert-warning" role="status">El evento está disponible, pero no se pudo cargar el estado del sorteo. Recargá la página para reintentar.</div>';
        });
      } catch (error) {
        console.error('No se pudo abrir el evento:', error);
        eventLoading.innerHTML = '<div class="alert alert-danger" role="alert">No pudimos abrir este evento. Iniciá sesión con la cuenta invitada o volvé a tus eventos para entrar con el código.</div><a href="../join/" class="btn btn-ai mt-3">Volver a mis eventos</a>';
      }
    }

    function setupCountdown(eventDateTime) {
      const target = new Date(eventDateTime);
      const daysEl = document.getElementById('countdownDays');
      const hoursEl = document.getElementById('countdownHours');
      const minsEl = document.getElementById('countdownMinutes');
      const secsEl = document.getElementById('countdownSeconds');

      function update() {
        const now = new Date();
        const diff = target - now;
        if (diff <= 0) {
          daysEl.textContent = '00';
          hoursEl.textContent = '00';
          minsEl.textContent = '00';
          secsEl.textContent = '00';
          return;
        }
        const d = Math.floor(diff / (1000 * 60 * 60 * 24));
        const h = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const s = Math.floor((diff % (1000 * 60)) / 1000);
        daysEl.textContent = String(d).padStart(2, '0');
        hoursEl.textContent = String(h).padStart(2, '0');
        minsEl.textContent = String(m).padStart(2, '0');
        secsEl.textContent = String(s).padStart(2, '0');
      }
      update();
      setInterval(update, 1000);
    }

    function escapeHtml(text) {
      if (!text) return '';
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    async function setupDrawUI() {
      const revealed = isEventRevealed(currentEvent);
      const alreadyHasAssignments = await hasAssignments(eventId);

      if (revealed && !alreadyHasAssignments) {
        drawSection.innerHTML = `
          <div class="empty-state compact-empty-state">
            <span class="empty-state-icon"><i class="bi bi-calendar-x" aria-hidden="true"></i></span>
            <h3>Este encuentro ya pasó</h3>
            <p>No se realizó el sorteo antes de la fecha, así que no hay asignaciones para revelar.</p>
          </div>
        `;
        return;
      }

      if (revealed) {
        drawSection.innerHTML = `
          <div class="alert alert-info">
            <i class="bi bi-info-circle me-2" aria-hidden="true"></i>El encuentro ya ocurrió. Acá está el resultado del sorteo.
          </div>
        `;
        revealSection.classList.remove('d-none');
        const revealData = await fetchReveal(eventId);
        const tbody = document.getElementById('revealTableBody');
        tbody.innerHTML = revealData.map(r => `
          <tr>
            <td>${escapeHtml(r.giver_name)}</td>
            <td><span class="reveal-arrow">→</span> ${escapeHtml(r.receiver_name)}</td>
          </tr>
        `).join('');
        return;
      }

      if (isCreator && !alreadyHasAssignments) {
        drawSection.innerHTML = `
          <div class="card">
            <div class="card-body text-center">
              <h5>Aún no se ha realizado el sorteo</h5>
              <p class="text-muted">Como organizador, podés ejecutar el sorteo y asignar a cada persona.</p>
              <button class="btn btn-ai" data-bs-toggle="modal" data-bs-target="#confirmDrawModal">Ejecutar sorteo</button>
            </div>
          </div>
        `;
        document.getElementById('confirmDrawBtn').addEventListener('click', async () => {
          const modalEl = document.getElementById('confirmDrawModal');
          const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
          modal.hide();
          const ok = await executeDraw(eventId);
          if (ok) { loadEvent(); }
        });
      } else if (alreadyHasAssignments) {
        const myAssignment = await fetchMyAssignment(eventId);
        if (myAssignment && myAssignment.length > 0) {
          const a = myAssignment[0];
          const receiverName = a.receiver_alias || `${a.receiver_first_name} ${a.receiver_last_name}`;
          drawSection.innerHTML = `
            <div class="assignment-panel">
              <span class="assignment-kicker">Tu momento secreto</span>
              <h3>Ya tenés a quién sorprender</h3>
              <div class="assignment-receiver-hidden" id="receiverName" hidden>${escapeHtml(receiverName)}</div>
              <p class="assignments-hidden-note">Revelá tu asignación cuando estés a solas.</p>
              <div class="assignment-actions">
                <button class="assignment-reveal-btn" id="assignmentRevealBtn" type="button" aria-expanded="false" aria-controls="receiverName">Ver quién te tocó</button>
                <a class="btn btn-light assignment-wishlist-link" href="../wishlist/?user=${encodeURIComponent(a.receiver_id)}" hidden>Ver su wishlist <i class="bi bi-arrow-up-right ms-1" aria-hidden="true"></i></a>
              </div>
            </div>
          `;
          setupAssignmentReveal(drawSection);
        } else {
          drawSection.innerHTML = `
            <div class="alert alert-warning">
              <i class="bi bi-exclamation-triangle me-2"></i>No tienes una asignación en este evento.
            </div>
          `;
        }
      } else {
        drawSection.innerHTML = `
          <div class="alert alert-info">
            <i class="bi bi-info-circle me-2"></i>El sorteo aún no se ha realizado.
          </div>
        `;
      }

      // Organizer actions
      if (isCreator) {
        const organizerSection = document.getElementById('organizerActions');
        if (alreadyHasAssignments) {
          organizerSection.classList.remove('d-none');
          organizerSection.innerHTML = `
            <div class="card">
              <div class="card-body">
                <h5><i class="bi bi-tools me-2"></i>Acciones del organizador</h5>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-outline-danger" id="cancelDrawBtn">
                    <i class="bi bi-trash me-2"></i>Cancelar sorteo
                  </button>
                  <button class="btn btn-outline-ai" id="redrawBtn">
                    <i class="bi bi-shuffle me-2"></i>Volver a sortear
                  </button>
                </div>
              </div>
            </div>
          `;
          document.getElementById('cancelDrawBtn').addEventListener('click', async () => {
            if (!confirm('¿Cancelar sorteo? Se perderán todas las asignaciones actuales.')) return;
            try {
              await cancelDrawEvent(eventId);
              showSuccess('Sorteo cancelado');
              loadEvent();
            } catch (err) {
              showError(err.message || 'Error al cancelar sorteo');
            }
          });
          document.getElementById('redrawBtn').addEventListener('click', async () => {
            if (!confirm('¿Volver a sortear? Se repartirán nuevamente los amigos invisibles.')) return;
            try {
              await cancelDrawEvent(eventId);
              await executeDraw(eventId);
              showSuccess('Nuevo sorteo realizado');
              loadEvent();
            } catch (err) {
              showError(err.message || 'Error al volver a sortear');
            }
          });
        } else {
          organizerSection.classList.remove('d-none');
          organizerSection.innerHTML = `
            <div class="card">
              <div class="card-body">
                <h5><i class="bi bi-tools me-2"></i>Acciones del organizador</h5>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-ai" id="runDrawOrganizerBtn">
                    <i class="bi bi-shuffle me-2"></i>Realizar sorteo
                  </button>
                  <a href="../wishlist/?user=own" class="btn btn-outline-ai" hidden>Placeholder</a>
                </div>
                <div class="mt-2">
                  <button class="btn btn-outline-ai btn-sm" id="copyInviteLinkBtn2">
                    <i class="bi bi-copy me-1"></i>Copiar link de invitación
                  </button>
                </div>
              </div>
            </div>
          `;
          document.getElementById('runDrawOrganizerBtn').addEventListener('click', async () => {
            if (!confirm('¿Realizar sorteo? No se podrá deshacer.')) return;
            try {
              const ok = await executeDraw(eventId);
              if (ok) { loadEvent(); }
            } catch (err) {
              showError(err.message || 'Error al realizar sorteo');
            }
          });
          document.getElementById('copyInviteLinkBtn2').addEventListener('click', async () => {
            const link = document.getElementById('inviteLinkInput').value;
            if (!link) return;
            try {
              await navigator.clipboard.writeText(link);
              const btn = document.getElementById('copyInviteLinkBtn2');
              const originalHtml = btn.innerHTML;
              btn.innerHTML = '<i class="bi bi-check"></i> ¡Copiado!';
              btn.classList.add('btn-success');
              setTimeout(() => {
                btn.innerHTML = originalHtml;
                btn.classList.remove('btn-success');
              }, 2000);
            } catch (err) {
              showError('Error al copiar enlace');
            }
          });
        }
      }
    }

    navLogout.addEventListener('click', (e) => { e.preventDefault(); logout(); });
    loadUserNav();
    loadEvent();
