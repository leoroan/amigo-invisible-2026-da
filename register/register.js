import { register } from '../js/auth.js';
    import { initToasts, showError, showSuccess } from '../js/ui.js';

    initToasts();

    const urlParams = new URLSearchParams(window.location.search);
    const inviteCode = (urlParams.get('code') || '').trim().toUpperCase();
    const invitePattern = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/;
    if (invitePattern.test(inviteCode)) {
      sessionStorage.setItem('inviteCode', inviteCode);
    } else if (urlParams.has('code')) {
      sessionStorage.removeItem('inviteCode');
      showError('El código de invitación no tiene un formato válido.');
    }

    const form = document.getElementById('registerForm');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) {
        e.stopPropagation();
        form.classList.add('was-validated');
        return;
      }

      const password = document.getElementById('regPassword').value;
      const confirmInput = document.getElementById('regConfirmPassword');
      if (password !== confirmInput.value) {
        confirmInput.classList.add('is-invalid');
        return;
      }
      confirmInput.classList.remove('is-invalid');

      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      button.textContent = 'Creando cuenta…';

      try {
        const result = await register(
          document.getElementById('regEmail').value.trim(),
          password,
          document.getElementById('regFirstName').value.trim(),
          document.getElementById('regLastName').value.trim()
        );

        if (!result.session) {
          form.classList.add('d-none');
          const confirmation = document.getElementById('registerConfirmation');
          confirmation.querySelector('#registerConfirmationMessage').textContent = 'Te enviamos un correo para confirmar tu cuenta. Después de confirmarlo, volvé e iniciá sesión para aceptar la invitación.';
          confirmation.classList.remove('d-none');
          return;
        }

        const pendingCode = sessionStorage.getItem('inviteCode');
        if (pendingCode) {
          try {
            const { joinEvent } = await import('../js/events.js');
            await joinEvent(pendingCode);
            showSuccess('Cuenta creada y ya estás dentro del evento.');
          } catch (error) {
            showError(error.message || 'La cuenta quedó creada, pero no pudimos aceptar la invitación.');
          } finally {
            sessionStorage.removeItem('inviteCode');
          }
        } else {
          showSuccess('¡Cuenta creada!');
        }
        setTimeout(() => { window.location.replace('../join/'); }, 1000);
      } catch (error) {
        showError(error.message || 'No pudimos crear la cuenta. Intentá de nuevo.');
      } finally {
        button.textContent = 'Crear cuenta';
        button.disabled = false;
      }
    });
