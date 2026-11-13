import { supabase } from './supabase-client.js';
import { formatCurrency, getSafeHttpUrl } from './ui.js';
import { getCurrentUser } from './auth.js';
import { CacheManager } from './cache-manager.js';

// ============================================================================
// Wishlist: CRUD + render
// ============================================================================

export async function getMyWishlist(userId = null) {
  const targetUserId = userId || (await getCurrentUser())?.id;

  // Intentar obtener del caché primero (TTL: 5 minutos)
  const cachedWishlist = CacheManager.get('my_wishlist', targetUserId, 5 * 60 * 1000);
  if (cachedWishlist !== null) return cachedWishlist;

  // Si no hay caché, consultar Supabase
  const user = targetUserId ? await getCurrentUser(targetUserId) : await getCurrentUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('wishlist_items')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;

  // Guardar en caché
  CacheManager.set('my_wishlist', data, targetUserId, 5 * 60 * 1000);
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

  const name = String(item.name || '').trim();
  if (name.length < 2 || name.length > 120) throw new Error('El nombre debe tener entre 2 y 120 caracteres.');
  const url = normalizeOptionalUrl(item.url, 'El enlace del producto');
  const imageUrl = normalizeOptionalUrl(item.image_url, 'La imagen');
  const description = String(item.description || '').trim();
  const estimatedValue = item.estimated_value === '' || item.estimated_value == null
    ? null
    : Number(item.estimated_value);
  if (estimatedValue !== null && (!Number.isFinite(estimatedValue) || estimatedValue < 0)) {
    throw new Error('El valor estimado debe ser un número positivo.');
  }

  const { data, error } = await supabase
    .from('wishlist_items')
    .insert({
      user_id: user.id,
      name,
      description: description || null,
      url,
      image_url: imageUrl,
      estimated_value: estimatedValue,
    })
    .select()
    .single();

  if (error) throw error;
  // Invalidar caché después de agregar un nuevo item
  if (user) {
    CacheManager.invalidate('my_wishlist', user.id);
  }
  return data;
}

export async function updateWishlistItem(itemId, updates) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const allowedFields = ['name', 'description', 'url', 'image_url', 'estimated_value'];
  if (Object.keys(updates).some((field) => !allowedFields.includes(field))) {
    throw new Error('La actualización contiene campos no permitidos.');
  }
  const safeUpdates = { ...updates };
  if ('name' in safeUpdates) {
    safeUpdates.name = String(safeUpdates.name || '').trim();
    if (safeUpdates.name.length < 2 || safeUpdates.name.length > 120) {
      throw new Error('El nombre debe tener entre 2 y 120 caracteres.');
    }
  }
  if ('description' in safeUpdates) safeUpdates.description = String(safeUpdates.description || '').trim() || null;
  if ('url' in safeUpdates) safeUpdates.url = normalizeOptionalUrl(safeUpdates.url, 'El enlace del producto');
  if ('image_url' in safeUpdates) safeUpdates.image_url = normalizeOptionalUrl(safeUpdates.image_url, 'La imagen');
  if ('estimated_value' in safeUpdates) {
    const value = safeUpdates.estimated_value === '' || safeUpdates.estimated_value == null
      ? null
      : Number(safeUpdates.estimated_value);
    if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error('El valor estimado no es válido.');
    safeUpdates.estimated_value = value;
  }

  const { data, error } = await supabase
    .from('wishlist_items')
    .update(safeUpdates)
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

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) throw new Error('Usá una imagen JPG, PNG o WEBP.');
  if (file.size > 5 * 1024 * 1024) throw new Error('La imagen no puede superar los 5 MB.');

  const fileExt = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const fileName = `${user.id}/${crypto.randomUUID()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('wishlist-images')
    .upload(fileName, file, { upsert: false, contentType: file.type });

  if (uploadError) throw uploadError;

  // Invalidar caché después de actualizar un item de wishlist
  if (user) {
    CacheManager.invalidate('my_wishlist', user.id);
  }

  const { data: { publicUrl } } = supabase.storage.from('wishlist-images').getPublicUrl(fileName);
  return publicUrl;
}

export { formatCurrency };

export function renderWishlistItems(items, container, options = {}) {
  const { editable = false, showImage = true } = options;

  if (!items || items.length === 0) {
    container.innerHTML = `
      <div class="wishlist-empty">
        <i class="bi bi-gift" aria-hidden="true"></i>
        <h4>${editable ? 'Tu wishlist está vacía' : 'Esta wishlist todavía no tiene ideas'}</h4>
        <p>${editable ? 'Agregá regalos que te gustaría recibir.' : 'Por ahora, esta persona no compartió sugerencias de regalos.'}</p>
        ${editable ? '<button class="btn btn-ai mt-3" data-bs-toggle="modal" data-bs-target="#addItemModal"><i class="bi bi-plus me-2" aria-hidden="true"></i>Agregar primer item</button>' : ''}
      </div>
    `;
    return;
  }

  container.innerHTML = items.map(item => {
    const imageUrl = getSafeHttpUrl(item.image_url);
    const productUrl = getSafeHttpUrl(item.url);

    return `
      <div class="wishlist-item-card" data-id="${escapeHtml(item.id)}">
        <div class="wishlist-item-image-wrapper">
          ${showImage && imageUrl
            ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(item.name)}" class="wishlist-item-image" loading="lazy">`
            : `<div class="wishlist-item-image-placeholder" aria-hidden="true"><i class="bi bi-gift"></i></div>`}
        </div>
        <div class="wishlist-item-info">
          <div class="wishlist-item-name">${escapeHtml(item.name)}</div>
          ${item.description ? `<div class="wishlist-item-desc">${escapeHtml(item.description)}</div>` : ''}
          <div class="wishlist-item-meta">
            ${item.estimated_value !== null && item.estimated_value !== undefined
              ? `<span class="wishlist-item-value">${formatCurrency(item.estimated_value)}</span>`
              : ''}
            ${productUrl ? `<a href="${escapeHtml(productUrl)}" target="_blank" rel="noopener noreferrer" class="wishlist-item-link"><i class="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>Ver producto</a>` : ''}
          </div>
        </div>
        ${editable ? `
        <div class="wishlist-item-actions">
          <button class="btn btn-sm btn-outline-ai edit-wishlist" data-id="${escapeHtml(item.id)}" aria-label="Editar ${escapeHtml(item.name)}"><i class="bi bi-pencil" aria-hidden="true"></i></button>
          <button class="btn btn-sm btn-outline-danger delete-wishlist" data-id="${escapeHtml(item.id)}" aria-label="Eliminar ${escapeHtml(item.name)}"><i class="bi bi-trash" aria-hidden="true"></i></button>
        </div>
        ` : ''}
      </div>
    `;
  }).join('');
}



function normalizeOptionalUrl(value, label) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const safeUrl = getSafeHttpUrl(String(value));
  if (!safeUrl) throw new Error(`${label} debe ser un enlace http o https válido.`);
  return safeUrl;
}

function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}
