import { getCurrentUser, getCurrentProfile, logout, updateProfile, uploadAvatar } from '../js/auth.js';
    import { getMyWishlist, addWishlistItem, deleteWishlistItem, updateWishlistItem, renderWishlistItems } from '../js/wishlist.js';
    import { showError, showSuccess, initToasts, getDisplayName, getAvatarUrl } from '../js/ui.js';

    initToasts();

    const navUserName = document.getElementById('navUserName');
    const navAvatar = document.getElementById('navAvatar');
    const navLogout = document.getElementById('navLogout');
    const profileLoading = document.getElementById('profileLoading');
    const profileContent = document.getElementById('profileContent');

    async function loadProfile() {
      try {
        const profile = await getCurrentProfile();
        const user = await getCurrentUser();
        if (!profile) {
          profileLoading.innerHTML = '<p class="text-danger">Perfil no encontrado</p>';
          return;
        }
        profileLoading.classList.add('d-none');
        profileContent.classList.remove('d-none');
        if (navUserName) navUserName.textContent = getDisplayName(profile);
        const navAvatar = document.getElementById('navAvatar');
        const navAvatarUrl = getAvatarUrl(profile);
        if (navAvatarUrl) {
          navAvatar.src = navAvatarUrl;
          navAvatar.classList.remove('d-none');
        } else {
          navAvatar.classList.add('d-none');
        }
        const avatar = getAvatarUrl(profile);
        if (avatar) {
          document.getElementById('profileAvatar').src = avatar;
          document.getElementById('profileAvatar').classList.remove('d-none');
          document.getElementById('profileAvatarPlaceholder').classList.add('d-none');
        } else {
          document.getElementById('profileAvatar').classList.add('d-none');
          document.getElementById('profileAvatarPlaceholder').classList.remove('d-none');
        }
        document.getElementById('profileName').textContent = getDisplayName(profile);
        document.getElementById('profileAlias').textContent = profile.alias ? profile.alias : 'Sin alias';
        document.getElementById('profileEmail').textContent = user.email;
        document.getElementById('editFirstName').value = profile.first_name;
        document.getElementById('editLastName').value = profile.last_name;
        document.getElementById('editAlias').value = profile.alias || '';
        loadWishlist();
      } catch (error) {
        profileLoading.innerHTML = '<p class="text-danger">Error al cargar perfil</p>';
        console.error(error);
      }
    }

    async function loadWishlist() {
      try {
        const items = await getMyWishlist();
        renderWishlistItems(items, document.getElementById('wishlistContainer'), { editable: true });
      } catch (error) {
        document.getElementById('wishlistContainer').innerHTML = '<p class="text-danger" role="status">Error al cargar wishlist.</p>';
      }
    }

    document.getElementById('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!e.target.checkValidity()) {
        e.stopPropagation();
        e.target.classList.add('was-validated');
        return;
      }
      try {
        await updateProfile({
          first_name: document.getElementById('editFirstName').value,
          last_name: document.getElementById('editLastName').value,
          alias: document.getElementById('editAlias').value || null,
        });
        showSuccess('Perfil actualizado');
        loadProfile();
      } catch (error) {
        showError(error.message || 'Error al actualizar perfil');
      }
    });

    document.getElementById('uploadAvatarBtn').addEventListener('click', async () => {
      const fileInput = document.getElementById('avatarInput');
      if (!fileInput.files[0]) { showError('Selecciona una imagen'); return; }
      try {
        const url = await uploadAvatar(fileInput.files[0]);
        navAvatar.src = url;
        navAvatar.classList.remove('d-none');
        document.getElementById('profileAvatar').src = url;
        document.getElementById('profileAvatar').classList.remove('d-none');
        document.getElementById('profileAvatarPlaceholder').classList.add('d-none');
        showSuccess('Avatar actualizado');
      } catch (error) {
        showError(error.message || 'Error al subir avatar');
      }
    });

    document.getElementById('addItemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!e.target.checkValidity()) {
        e.stopPropagation();
        e.target.classList.add('was-validated');
        return;
      }
      try {
        await addWishlistItem({
          name: document.getElementById('itemName').value,
          description: document.getElementById('itemDescription').value,
          url: document.getElementById('itemUrl').value,
          image_url: document.getElementById('itemImage').value,
          estimated_value: document.getElementById('itemValue').value,
        });
        showSuccess('Item agregado');
        bootstrap.Modal.getInstance(document.getElementById('addItemModal')).hide();
        e.target.reset();
        e.target.classList.remove('was-validated');
        loadWishlist();
      } catch (error) {
        showError(error.message || 'Error al agregar item');
      }
    });

    navLogout.addEventListener('click', (e) => { e.preventDefault(); logout(); });
    loadProfile();

    let editingItemId = null;
    let deletingItemId = null;
    const wishlistContainer = document.getElementById('wishlistContainer');
    const deleteItemModal = new bootstrap.Modal(document.getElementById('deleteWishlistItemModal'));

    wishlistContainer.addEventListener('click', async (e) => {
      const deleteButton = e.target.closest('.delete-wishlist');
      if (deleteButton) {
        deletingItemId = deleteButton.dataset.id;
        const itemCard = deleteButton.closest('.wishlist-item-card');
        document.getElementById('deleteWishlistItemName').textContent = itemCard?.querySelector('.wishlist-item-name')?.textContent || 'este item';
        deleteItemModal.show();
        return;
      }

      const editButton = e.target.closest('.edit-wishlist');
      if (!editButton) return;
      editingItemId = editButton.dataset.id;
      try {
        const items = await getMyWishlist();
        const item = items.find((wishlistItem) => wishlistItem.id === editingItemId);
        if (!item) return;
        document.getElementById('editItemName').value = item.name;
        document.getElementById('editItemDescription').value = item.description || '';
        document.getElementById('editItemUrl').value = item.url || '';
        document.getElementById('editItemImage').value = item.image_url || '';
        document.getElementById('editItemValue').value = item.estimated_value || '';
        new bootstrap.Modal(document.getElementById('editItemModal')).show();
      } catch (error) {
        showError(error.message || 'Error al cargar item.');
      }
    });

    document.getElementById('confirmDeleteWishlistItem').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      if (!deletingItemId || button.disabled) return;

      button.disabled = true;
      button.textContent = 'Eliminando…';
      try {
        await deleteWishlistItem(deletingItemId);
        deleteItemModal.hide();
        showSuccess('Item eliminado de tu wishlist.');
        deletingItemId = null;
        await loadWishlist();
      } catch (error) {
        showError(error.message || 'No se pudo eliminar el item.');
      } finally {
        button.disabled = false;
        button.textContent = 'Eliminar item';
      }
    });

    document.getElementById('editItemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!e.target.checkValidity()) {
        e.stopPropagation();
        e.target.classList.add('was-validated');
        return;
      }
      try {
        await updateWishlistItem(editingItemId, {
          name: document.getElementById('editItemName').value,
          description: document.getElementById('editItemDescription').value || null,
          url: document.getElementById('editItemUrl').value || null,
          image_url: document.getElementById('editItemImage').value || null,
          estimated_value: document.getElementById('editItemValue').value || null,
        });
        showSuccess('Item actualizado');
        bootstrap.Modal.getInstance(document.getElementById('editItemModal')).hide();
        e.target.reset();
        e.target.classList.remove('was-validated');
        loadWishlist();
      } catch (err) {
        showError(err.message || 'Error al actualizar item');
      }
    });
