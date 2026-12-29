import { createClient } from '@supabase/supabase-js';
import { getRuntimeConfig, isSupabaseConfigured } from './config.js';

let cachedKey = '';
let cachedClient = null;

export function getSupabaseClient() {
  const cfg = getRuntimeConfig();
  if (!isSupabaseConfigured(cfg)) {
    cachedKey = '';
    cachedClient = null;
    return null;
  }

  const key = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (cachedClient && cachedKey === key) return cachedClient;

  cachedClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedKey = key;
  return cachedClient;
}

export async function signInAdmin(email, password) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado todavía.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signOutAdmin() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getAdminSession() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session ?? null;
}

export function onAdminAuthChange(callback) {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session ?? null);
  });
  return () => data.subscription.unsubscribe();
}
