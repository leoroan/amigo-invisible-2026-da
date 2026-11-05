import { supabase } from './supabase-client.js';
import { showToast, showError, showSuccess } from './ui.js';
import { getCurrentUser } from './auth.js';

// ============================================================================
// Wishlist: CRUD + render
// ============================================================================

export async function getMyWishlist() {
  const user = await getCurrentUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('wishlist_items')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function getWishlistForUser(userId) {
  const { data, error } = await supabase
    .from('wishlist_items')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function addWishlistItem(item) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const { data, error } = await supabase
    .from('wishlist_items')
    .insert({
      user_id: user.id,
      name: item.name,
      description: item.description || null,
      url: item.url || null,
      image_url: item.image_url || null,
      estimated_value: item.estimated_value || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateWishlistItem(itemId, updates) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const { data, error } = await supabase
    .from('wishlist_items')
    .update(updates)
    .eq('id', itemId)
    .eq('user_id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteWishlistItem(itemId) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const { error } = await supabase
    .from('wishlist_items')
    .delete()
    .eq('id', itemId)
    .eq('user_id', user.id);

  if (error) throw error;
  return true;
}

export async function uploadWishlistImage(file) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const fileExt = file.name.split('.').pop();
  const fileName = `${user.id}/${Date.now()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('wishlist-images')
    .upload(fileName, file, { upsert: true });

  if (uploadError) throw uploadError;

  const { data: { publicUrl } } = supabase.storage.from('wishlist-images').getPublicUrl(fileName);
  return publicUrl;
}

export function formatCurrency(value) {
  if (!value) return 'No especificado';
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(value);
}

export function renderWishlistItems(items, container, options = {}) {
  const { editable = false, showImage = true } = options;

  if (!items || items.length === 0) {
    container.innerHTML = `
      <div class="wishlist-empty">
        <i class="bi bi-gift"></i>
        <h4>Tu wishlist está vacía</h4>
        <p>Agregá productos que te gustaría recibir.</p>
        ${editable ? '<button class="btn btn-ai mt-3" data-bs-toggle="modal" data-bs-target="#addItemModal"><i class="bi bi-plus me-2"></i>Agregar primer item</button>' : ''}
      </div>
    `;
    return;
  }

  container.innerHTML = items.map(item => `
    <div class="wishlist-item-card" data-id="${item.id}">
      <div class="wishlist-item-image-wrapper">
        ${showImage && item.image_url
          ? `<img src="${item.image_url}" alt="${escapeHtml(item.name)}" class="wishlist-item-image">`
          : `<div class="wishlist-item-image-placeholder"><i class="bi bi-gift"></i></div>`}
      </div>
      <div class="wishlist-item-info">
        <div class="wishlist-item-name">${escapeHtml(item.name)}</div>
        ${item.description ? `<div class="wishlist-item-desc">${escapeHtml(item.description)}</div>` : ''}
        <div class="wishlist-item-meta">
          ${item.estimated_value !== null && item.estimated_value !== undefined
            ? `<span class="wishlist-item-value">${formatCurrency(item.estimated_value)}</span>`
            : ''}
          ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" class="wishlist-item-link"><i class="bi bi-box-arrow-up-right me-1"></i>Ver producto</a>` : ''}
        </div>
      </div>
      ${editable ? `
      <div class="wishlist-item-actions">
        <button class="btn btn-sm btn-outline-ai edit-wishlist" data-id="${item.id}" title="Editar"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-outline-danger delete-wishlist" data-id="${item.id}" title="Eliminar"><i class="bi bi-trash"></i></button>
      </div>
      ` : ''}
    </div>
  `).join('');
}


  container.innerHTML = items.map(item => `
    <div class="wishlist-item-card" data-id="${item.id}">
      ${showImage && item.image_url
        ? `<img src="${item.image_url}" alt="${item.name}" class="wishlist-item-image">`
        : `<div class="wishlist-item-image"><i class="bi bi-gift"></i></div>`}
      <div class="wishlist-item-info">
        <div class="wishlist-item-name">${escapeHtml(item.name)}</div>
        ${item.description ? `<div class="wishlist-item-desc text-truncate-2">${escapeHtml(item.description)}</div>` : ''}
        ${item.estimated_value !== null && item.estimated_value !== undefined
          ? `<div class="wishlist-item-value">${formatCurrency(item.estimated_value)}</div>`
          : ''}
        ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" class="text-ai"><i class="bi bi-box-arrow-up-right"></i> Ver producto</a>` : ''}
      </div>
      ${editable ? `
      <div class="wishlist-item-actions">
        <button class="btn btn-sm btn-outline-ai edit-wishlist" data-id="${item.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-outline-danger delete-wishlist" data-id="${item.id}"><i class="bi bi-trash"></i></button>
      </div>
      ` : ''}
    </div>
  `).join('');
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}