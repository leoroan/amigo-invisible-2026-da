import { supabase } from "./supabase-client.js";
import { CacheManager } from "./cache-manager.js";

const indexPageUrl = new URL("../index/", import.meta.url);

const PROFILE_CACHE_TTL = 5 * 60 * 1000;

// ============================================================================
// Auth
// ============================================================================

export async function isLoggedIn() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  return !error && !!user;
}

/**
 * La identidad no se obtiene de nuestra caché.
 * Supabase Auth es la fuente de verdad.
 */
export async function getCurrentUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  return user;
}

/**
 * El perfil sí se puede cachear, separado por usuario.
 */
export async function getCurrentProfile(userId = null) {
  const user = await getCurrentUser();

  if (!user) return null;

  // No permitir consultar el perfil de otro usuario mediante este helper.
  if (userId && userId !== user.id) return null;

  const cachedProfile = CacheManager.get(
    "profiles",
    user.id,
    PROFILE_CACHE_TTL,
  );

  if (cachedProfile !== null) {
    return cachedProfile;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    CacheManager.invalidate("profiles", user.id);
    return null;
  }

  CacheManager.set("profiles", profile, user.id);

  return profile;
}

export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (!error) {
    CacheManager.invalidateAll();
    return data;
  }

  const message = String(error.message || "").toLowerCase();

  if (
    message.includes("invalid login credentials") ||
    message.includes("invalid email or password")
  ) {
    throw new Error("El correo o la contraseña no son correctos.");
  }

  if (message.includes("email not confirmed")) {
    throw new Error(
      "Confirmá tu correo desde el enlace que te enviamos antes de iniciar sesión.",
    );
  }

  throw new Error(
    "No pudimos iniciar sesión. Revisá tu conexión e intentá de nuevo.",
  );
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

  if (error) {
    const message = String(error.message || "").toLowerCase();

    if (
      message.includes("already registered") ||
      message.includes("already exists")
    ) {
      throw new Error(
        "No pudimos crear la cuenta con ese correo. Si ya tenés cuenta, iniciá sesión.",
      );
    }

    if (
      message.includes("weak password") ||
      message.includes("password should")
    ) {
      throw new Error(
        "Elegí una contraseña más segura, de al menos 6 caracteres.",
      );
    }

    if (
      message.includes("invalid email") ||
      message.includes("email_address_invalid")
    ) {
      throw new Error("Revisá el formato del correo electrónico.");
    }

    if (
      message.includes("rate limit") ||
      message.includes("too many requests")
    ) {
      throw new Error(
        "Hubo muchos intentos seguidos. Esperá un momento y probá de nuevo.",
      );
    }

    throw new Error(
      "No pudimos crear la cuenta. Revisá los datos e intentá de nuevo.",
    );
  }

  return data;
}

export async function logout() {
  CacheManager.invalidateAll();

  await supabase.auth.signOut();

  window.location.replace(indexPageUrl.href);
}

// ============================================================================
// Perfil
// ============================================================================

export async function updateProfile(updates) {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("Usuario no autenticado");
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select()
    .single();

  if (error) throw error;

  CacheManager.invalidate("profiles", user.id);

  return data;
}

export async function uploadAvatar(file) {
  const user = await getCurrentUser();

  if (!user) {
    throw new Error("Usuario no autenticado");
  }

  const extensionByType = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  if (!extensionByType[file.type]) {
    throw new Error("Elegí una imagen JPG, PNG o WEBP.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("La imagen no puede superar los 5 MB.");
  }

  const { data: currentProfile, error: currentProfileError } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .single();

  if (currentProfileError) throw currentProfileError;

  const fileName = `${user.id}/${crypto.randomUUID()}.${extensionByType[file.type]}`;

  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(fileName, file, {
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) throw uploadError;

  const {
    data: { publicUrl },
  } = supabase.storage.from("avatars").getPublicUrl(fileName);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", user.id);

  if (profileError) {
    await supabase.storage.from("avatars").remove([fileName]);
    throw profileError;
  }

  const previousPath = currentProfile?.avatar_url?.split("/avatars/")[1];

  if (previousPath?.startsWith(`${user.id}/`)) {
    await supabase.storage.from("avatars").remove([previousPath]);
  }

  CacheManager.invalidate("profiles", user.id);

  return publicUrl;
}

// ============================================================================
// Listener de autenticación
// ============================================================================

supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    CacheManager.invalidateAll();

    const currentPath = window.location.pathname.replace(/\/?$/, "/");

    if (currentPath !== indexPageUrl.pathname) {
      window.location.replace(indexPageUrl.href);
    }
  }
});
