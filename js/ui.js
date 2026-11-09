// ============================================================================
// UI: toasts, helpers de render, formato de fechas
// ============================================================================

let toastSequence = 0;

export function showToast(message, type = 'success', delay = 5000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const isSuccess = type === 'success';
  const toastElement = document.createElement('div');
  toastElement.className = 'toast toast-custom';
  toastElement.id = `toast-${++toastSequence}`;
  toastElement.setAttribute('role', 'status');
  toastElement.setAttribute('aria-live', isSuccess ? 'polite' : 'assertive');
  toastElement.setAttribute('aria-atomic', 'true');

  const header = document.createElement('div');
  header.className = `toast-header ${isSuccess ? 'bg-success' : 'bg-danger'} text-white`;
  const icon = document.createElement('i');
  icon.className = `bi bi-${isSuccess ? 'check-circle' : 'exclamation-triangle'}-fill me-2`;
  icon.setAttribute('aria-hidden', 'true');
  const title = document.createElement('strong');
  title.className = 'me-auto';
  title.textContent = isSuccess ? 'Listo' : 'No se pudo completar';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'btn-close btn-close-white';
  closeButton.dataset.bsDismiss = 'toast';
  closeButton.setAttribute('aria-label', 'Cerrar aviso');
  header.append(icon, title, closeButton);

  const body = document.createElement('div');
  body.className = 'toast-body';
  body.textContent = String(message ?? '');
  toastElement.append(header, body);
  container.append(toastElement);

  const toast = new bootstrap.Toast(toastElement, { autohide: true, delay });
  toastElement.addEventListener('hidden.bs.toast', () => toastElement.remove(), { once: true });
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
  return date.toLocaleDateString('es-AR', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function formatDateTimeShort(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('es-AR', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return 'No especificado';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(value);
}

export function getDisplayName(profile) {
  if (!profile) return 'Usuario';
  const alias = String(profile.alias || '').trim();
  if (alias) return alias;
  return [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() || 'Usuario';
}

export function getSafeHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return '';

  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.href;
  } catch {
    return '';
  }
}

export function getAvatarUrl(profile) {
  return getSafeHttpUrl(profile?.avatar_url) || null;
}

let _toastsInitialized = false;

export function initToasts() {
  if (_toastsInitialized) return;

  const existingContainer = document.querySelector('.toast-container');
  if (existingContainer) {
    existingContainer.id = 'toast-container';
  } else {
    const container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container position-fixed top-0 end-0 p-3';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');
    document.body.appendChild(container);
  }

  _toastsInitialized = true;
}
