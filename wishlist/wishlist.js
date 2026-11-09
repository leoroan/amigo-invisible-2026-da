import { supabase } from '../js/supabase-client.js';
    import { getCurrentUser } from '../js/auth.js';
    import { getWishlistForUser } from '../js/wishlist.js';
    import { getSafeHttpUrl } from '../js/ui.js';
    import { renderWishlistItems } from '../js/wishlist.js';
    import { showError, showSuccess, initToasts, getDisplayName, getAvatarUrl } from '../js/ui.js';

    initToasts();

    const params = new URLSearchParams(window.location.search);
    const targetUserId = params.get('user');

    async function loadWishlist() {
      try {
        if (!targetUserId) {
          window.location.href = '../join/';
          return;
        }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, first_name, last_name, alias, avatar_url')
          .eq('id', targetUserId)
          .single();

        if (profileError || !profile) {
          document.getElementById('wishlistLoading').innerHTML = '<p class="text-danger">Usuario no encontrado</p>';
          return;
        }

        document.getElementById('wishlistOwnerName').textContent = getDisplayName(profile);
        document.getElementById('wishlistOwnerDisplayName').textContent = getDisplayName(profile);

        const isOwn = (await getCurrentUser())?.id === targetUserId;
        const avatar = getSafeHttpUrl(getAvatarUrl(profile));
        const avatarEl = document.getElementById('wishlistOwnerAvatar');
        avatarEl.replaceChildren();
        if (avatar) {
          const image = document.createElement('img');
          image.src = avatar;
          image.className = 'profile-avatar';
          image.alt = `Foto de ${getDisplayName(profile)}`;
          image.loading = 'lazy';
          avatarEl.append(image);
        } else {
          const icon = document.createElement('i');
          icon.className = 'bi bi-person';
          icon.setAttribute('aria-hidden', 'true');
          avatarEl.append(icon);
        }

        if (isOwn) {
          document.getElementById('wishlistOwnerNote').textContent = 'Esta es tu wishlist.';
          document.querySelector('a[href="../join/"]').style.display = 'none';
        } else {
          document.getElementById('wishlistOwnerNote').textContent = 'Estás viendo esta wishlist porque te tocó regalarle a esta persona.';
        }

        const items = await getWishlistForUser(targetUserId);
        document.getElementById('wishlistLoading').classList.add('d-none');
        document.getElementById('wishlistContent').classList.remove('d-none');
        document.getElementById('wishlistItemsContainer').innerHTML = '';

        renderWishlistItems(items, document.getElementById('wishlistItemsContainer'), { editable: false });
      } catch (error) {
        document.getElementById('wishlistLoading').innerHTML = '<p class="text-danger">Error al cargar</p>';
        console.error(error);
      }
    }

    loadWishlist();
