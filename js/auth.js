import { supabase } from './supabase-client.js';
import { showToast, showError, showSuccess } from './ui.js';

// ============================================================================
// Auth: login, registro, logout, sesión
// ============================================================================

export async function isLoggedIn() {
  const { data: { user }, error } = await supabase.auth.getUser();
  return !error && !!user;
}

export async function getCurrentUser() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

export async function getCurrentProfile() {
  const user = await getCurrentUser();
  if (!user) return null;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error || !profile) return null;
  return profile;
}

export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function register(email, password, firstName, lastName) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        first_name: firstName,
        last_name: lastName,
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function logout() {
  await supabase.auth.signOut();
  localStorage.removeItem('sb-access-token');
  window.location.href = 'index.html';
}

export async function updateProfile(updates) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function uploadAvatar(file) {
  const user = await getCurrentUser();
  if (!user) throw new Error('Usuario no autenticado');

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) throw new Error('Solo JPG, PNG o WEBP');

  const maxSize = 5 * 1024 * 1024;
  if (file.size > maxSize) throw new Error('Maximo 5MB');

  const { data: currentProfile } = await supabase
    .from('profiles').select('avatar_url').eq('id', user.id).single();

  if (currentProfile?.avatar_url) {
    try {
      const oldPath = currentProfile.avatar_url.split('/avatars/')[1];
      if (oldPath) await supabase.storage.from('avatars').remove([oldPath]);
    } catch (e) { console.warn('No se pudo borrar avatar anterior:', e); }
  }

  const fileExt = file.name.split('.').pop().toLowerCase();
  const fileName = `${user.id}/${Date.now()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('avatars').upload(fileName, file, { upsert: true, contentType: file.type });

  if (uploadError) throw uploadError;

  const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName);

  await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', user.id);

  return publicUrl;
}


// Inicializar listener de cambios de auth
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    // Solo redirigir si no estamos ya en index.html
    if (!window.location.pathname.endsWith('index.html') && 
        !window.location.pathname.endsWith('/')) {
      window.location.href = 'index.html';
    }
  }
});