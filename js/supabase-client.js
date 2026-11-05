import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Verificar que las credenciales estén configuradas
const isConfigured =
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  !SUPABASE_URL.includes('TU_SUPABASE_URL') &&
  !SUPABASE_ANON_KEY.includes('TU_SUPABASE_ANON_KEY');

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export { isConfigured };

// Alertar si no está configurado
if (!isConfigured) {
  console.warn(
    '⚠️ Supabase no está configurado. Edita js/config.js con tu SUPABASE_URL y SUPABASE_ANON_KEY.'
  );
}