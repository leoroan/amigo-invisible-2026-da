import { supabase } from '../js/supabase-client.js';
    import { login } from '../js/auth.js';
    import { initToasts, showError, showSuccess } from '../js/ui.js';

    initToasts();

    const urlParams = new URLSearchParams(window.location.search);
    const inviteCode = (urlParams.get('code') || '').trim().toUpperCase();
    const invitePattern = /^(?:[A-F0-9]{8}|[A-F0-9]{12})$/;
    const invitePanel = document.getElementById('inviteChoicePanel');
    const loginFormContainer = document.getElementById('loginFormContainer');

    if (invitePattern.test(inviteCode)) {
      sessionStorage.setItem('inviteCode', inviteCode);
      invitePanel.classList.remove('d-none');
      loginFormContainer.classList.add('d-none');
      document.getElementById('btnLoginInvite').addEventListener('click', () => {
        invitePanel.classList.add('d-none');
        loginFormContainer.classList.remove('d-none');
        document.getElementById('loginEmail').focus();
      });
      document.getElementById('btnRegisterInvite').addEventListener('click', () => {
        const params = new URLSearchParams({ code: inviteCode });
        window.location.href = `../register/?${params}`;
      });
    } else if (urlParams.has('code')) {
      sessionStorage.removeItem('inviteCode');
      showError('El código de invitación no tiene un formato válido.');
    }

    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!loginForm.checkValidity()) {
          e.stopPropagation();
          loginForm.classList.add('was-validated');
          return;
        }

        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        try {
          const btn = loginForm.querySelector('button[type="submit"]');
          const originalText = btn.textContent;
          btn.textContent = 'Ingresando...';
          btn.disabled = true;

          await login(email, password);
          // Sync session to ensure RPC can access authenticated user context
          await supabase.auth.getSession();
          showSuccess('¡Bienvenido de vuelta!');
          const pendingCode = sessionStorage.getItem('inviteCode');
          if (pendingCode) {
            try {
              const { joinEvent } = await import('../js/events.js');
              await joinEvent(pendingCode);
              sessionStorage.removeItem('inviteCode');
              showSuccess('Ya estás dentro del evento.');
            } catch (err) {
              showError(err.message || 'No pudimos aceptar la invitación.');
              sessionStorage.removeItem('inviteCode');
            }
          }
          setTimeout(() => { window.location.href = '../join/'; }, 800);
        } catch (error) {
          showError(error.message || 'Error al iniciar sesión');
          sessionStorage.removeItem('inviteCode');
        } finally {
          const btn = loginForm.querySelector('button[type="submit"]');
          btn.textContent = 'Ingresar';
          btn.disabled = false;
        }
      });
    }

    // Redirigir si ya hay sesión
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error('Error getting session:', error);
        return;
      }
      if (data.session) {
        const pendingCode = sessionStorage.getItem('inviteCode');
        if (pendingCode) {
          const params = new URLSearchParams({ code: pendingCode });
          window.location.replace(`../join/?${params}`);
        } else {
          window.location.replace('../join/');
        }
      }
    });
