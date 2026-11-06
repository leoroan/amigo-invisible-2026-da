// ============================================================================
// UI: toasts, helpers de render, formato de fechas
// ============================================================================

export function showToast(message, type = 'success', delay = 5000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toastId = 'toast-' + Date.now();
  const bgClass = type === 'success' ? 'bg-success text-white' : 'bg-danger text-white';
  const borderClass = type === 'success' ? 'border-success' : 'border-danger';

  const toastHtml = `
    <div id="${toastId}" class="toast toast-custom" role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="${delay}">
      <div class="toast-header ${bgClass} ${borderClass}">
        <i class="bi bi-${type === 'success' ? 'check-circle' : 'exclamation-triangle'}-fill me-2"></i>
        <strong class="me-auto">${type === 'success' ? 'Éxito' : 'Error'}</strong>
        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="toast" aria-label="Cerrar"></button>
      </div>
      <div class="toast-body">
        ${message}
      </div>
    </div>
  `;

  container.insertAdjacentHTML('beforeend', toastHtml);

  const toastElement = document.getElementById(toastId);
  const toast = new bootstrap.Toast(toastElement, { autohide: true, delay });

  toastElement.addEventListener('hidden.bs.toast', () => {
    toastElement.remove();
  });

  toast.show();
}

export function showSuccess(message, delay) {
  showToast(message, 'success', delay);
}

export function showError(message, delay) {
  showToast(message, 'danger', delay || 7000);
}

export function showLoading(container) {
  container.innerHTML = `
    <div class="text-center py-5">
      <div class="spinner-border-ai text-ai" role="status"></div>
      <p class="mt-3 text-muted">Cargando...</p>
    </div>
  `;
}

export function showSkeleton(container, count = 3) {
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `
      <div class="skeleton-text mb-3"></div>
      <div class="skeleton-text last mb-3"></div>
    `;
  }
  container.innerHTML = `<div class="skeleton-container">${html}</div>`;
}

export function formatDateShort(isoString) {
  const date = new Date(isoString);
  return date.toLocaleDateString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function formatDateTimeShort(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function getDisplayName(profile) {
  if (!profile) return 'Usuario';
  if (profile.alias) return profile.alias;
  return `${profile.first_name} ${profile.last_name}`;
}

export function getAvatarUrl(profile) {
  if (profile.avatar_url) return profile.avatar_url;
  return null;
}

let _toastsInitialized = false;

export function initToasts() {
  // Singleton: solo inicializar una vez
  if (_toastsInitialized) return;
  
  // Asegurar que el contenedor de toasts exista
  if (!document.getElementById('toast-container')) {
    const container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container position-fixed top-0 end-0 p-3';
    container.style.zIndex = '1055';
    document.body.appendChild(container);
  }
  
  _toastsInitialized = true;
}