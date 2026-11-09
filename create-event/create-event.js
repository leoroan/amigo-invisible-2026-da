import { createEvent } from '../js/events.js';
    import { showError, showSuccess, initToasts } from '../js/ui.js';

    initToasts();

    const form = document.getElementById('createEventForm');
    const dateInput = document.getElementById('eventDatetime');
    const toLocalInputValue = (date) => {
      const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
      return localDate.toISOString().slice(0, 16);
    };
    dateInput.min = toLocalInputValue(new Date());
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(19, 0, 0, 0);
    dateInput.value = toLocalInputValue(tomorrow);

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!form.checkValidity()) {
          e.stopPropagation();
          form.classList.add('was-validated');
          return;
        }

        const minVal = parseFloat(document.getElementById('eventMinValue').value);
        const maxVal = parseFloat(document.getElementById('eventMaxValue').value);
        if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal < 0 || maxVal <= 0 || maxVal < minVal) {
          showError('Revisá el presupuesto: el máximo debe ser mayor a cero y no menor al mínimo.');
          return;
        }

        try {
          const btn = form.querySelector('button[type="submit"]');
          btn.textContent = 'Creando...';
          btn.disabled = true;

          const event = await createEvent({
            name: document.getElementById('eventName').value,
            event_datetime: document.getElementById('eventDatetime').value,
            location: document.getElementById('eventLocation').value,
            gift_min_value: minVal,
            gift_max_value: maxVal,
          });

          if (event.accessWarning) {
            showError(event.accessWarning);
          } else {
            showSuccess('Evento creado');
          }
          const code = event.event_code.toUpperCase();
          document.getElementById('displayEventCode').textContent = code;

          const inviteLink = new URL(`../join/?${new URLSearchParams({ code })}`, window.location.href).href;
          document.getElementById('displayInviteLink').value = inviteLink;
          document.getElementById('createdEventLink').href = `../event/?id=${encodeURIComponent(event.id)}`;
          new bootstrap.Modal(document.getElementById('eventCodeModal')).show();
        } catch (error) {
          showError(error.message || 'No pudimos crear el evento. Intentá de nuevo.');
        } finally {
          const btn = form.querySelector('button[type="submit"]');
          btn.textContent = 'Crear evento';
          btn.disabled = false;
        }
      });
    }

    document.getElementById('copyCodeBtn').addEventListener('click', async () => {
      const code = document.getElementById('displayEventCode').textContent;
      try {
        await navigator.clipboard.writeText(code);
        const btn = document.getElementById('copyCodeBtn');
        btn.innerHTML = '<i class="bi bi-check me-1" aria-hidden="true"></i>¡Copiado!';
        btn.classList.add('btn-success');
        setTimeout(() => {
          btn.innerHTML = '<i class="bi bi-copy me-1" aria-hidden="true"></i>Código evento';
          btn.classList.remove('btn-success');
        }, 2000);
      } catch {
        showError('No pudimos copiar el código. Seleccionalo y copialo manualmente.');
      }
    });

    // Copy invitation link button
    document.getElementById('copyInviteLinkBtn').addEventListener('click', async () => {
      const link = document.getElementById('displayInviteLink').value;
      if (!link) {
        showError('No hay enlace para copiar');
        return;
      }
      try {
        await navigator.clipboard.writeText(link);
        const btn = document.getElementById('copyInviteLinkBtn');
        btn.innerHTML = '<i class="bi bi-check"></i> ¡Copiado!';
        btn.classList.add('btn-success');
        setTimeout(() => {
          btn.innerHTML = '<i class="bi bi-copy"></i> Copiar enlace';
          btn.classList.remove('btn-success');
        }, 2000);
      } catch (err) {
        showError('Error al copiar enlace');
      }
    });
