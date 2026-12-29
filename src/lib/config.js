const STORAGE_KEY = 'aldosivi-runtime-config';

const DEFAULT_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  sheetsWebhookUrl: '',
  sheetsUrl: '',
};

let fileConfigCache = null;
let loadedOnce = false;
let currentConfig = { ...DEFAULT_CONFIG };

function cleanUrl(v) {
  return typeof v === 'string' ? v.trim().replace(/\/+$/, '') : '';
}

function cleanStr(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function normalizeConfig(raw = {}) {
  return {
    supabaseUrl: cleanUrl(raw.supabaseUrl),
    supabaseAnonKey: cleanStr(raw.supabaseAnonKey),
    sheetsWebhookUrl: cleanStr(raw.sheetsWebhookUrl),
    sheetsUrl: cleanStr(raw.sheetsUrl),
  };
}

function readLocalOverride() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readEnvConfig() {
  return {
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
    sheetsWebhookUrl: import.meta.env.VITE_SHEETS_WEBHOOK_URL ?? '',
    sheetsUrl: import.meta.env.VITE_SHEETS_URL ?? '',
  };
}

async function fetchConfigJson() {
  if (fileConfigCache !== null) return fileConfigCache;
  try {
    const res = await fetch(`./config.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      fileConfigCache = {};
    } else {
      fileConfigCache = await res.json();
    }
  } catch {
    fileConfigCache = {};
  }
  return fileConfigCache;
}

/**
 * Carga la configuración en orden de prioridad:
 * localStorage (panel Admin) > public/config.json (Hostinger) > variables VITE_*
 */
export async function loadRuntimeConfig(force = false) {
  if (loadedOnce && !force) return currentConfig;
  if (force) fileConfigCache = null;

  const envCfg = normalizeConfig(readEnvConfig());
  const fileCfg = normalizeConfig(await fetchConfigJson());
  const localRaw = readLocalOverride();
  const localCfg = localRaw ? normalizeConfig(localRaw) : null;

  const pick = (key) => localCfg?.[key] || fileCfg[key] || envCfg[key] || '';

  currentConfig = {
    supabaseUrl: pick('supabaseUrl'),
    supabaseAnonKey: pick('supabaseAnonKey'),
    sheetsWebhookUrl: pick('sheetsWebhookUrl'),
    sheetsUrl: pick('sheetsUrl'),
  };
  loadedOnce = true;
  return currentConfig;
}

export function getRuntimeConfig() {
  if (!loadedOnce) {
    const envCfg = normalizeConfig(readEnvConfig());
    const localRaw = readLocalOverride();
    const localCfg = localRaw ? normalizeConfig(localRaw) : null;
    const pick = (key) => localCfg?.[key] || envCfg[key] || '';
    return {
      supabaseUrl: pick('supabaseUrl'),
      supabaseAnonKey: pick('supabaseAnonKey'),
      sheetsWebhookUrl: pick('sheetsWebhookUrl'),
      sheetsUrl: pick('sheetsUrl'),
    };
  }
  return currentConfig;
}

export function hasLocalConfigOverride() {
  return readLocalOverride() !== null;
}

export function saveRuntimeConfig(cfg) {
  const next = normalizeConfig(cfg);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage quota issues */
  }
  currentConfig = next;
  loadedOnce = true;
  window.dispatchEvent(new CustomEvent('aldosivi-config-changed', { detail: next }));
  return next;
}

export function clearRuntimeConfigOverride() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  loadedOnce = false;
  window.dispatchEvent(new CustomEvent('aldosivi-config-changed'));
}

export function isSupabaseConfigured(cfg = getRuntimeConfig()) {
  return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && /^https?:\/\//i.test(cfg.supabaseUrl));
}

export function isSheetsConfigured(cfg = getRuntimeConfig()) {
  return Boolean(cfg.sheetsWebhookUrl && /^https?:\/\//i.test(cfg.sheetsWebhookUrl));
}

/**
 * Extrae el project-ref de https://<ref>.supabase.co y devuelve el enlace directo al dashboard.
 */
export function getSupabaseDashboardUrl(supabaseUrl = getRuntimeConfig().supabaseUrl) {
  if (!supabaseUrl) return 'https://supabase.com/dashboard';
  const match = supabaseUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  if (match && match[1]) {
    return `https://supabase.com/dashboard/project/${match[1]}`;
  }
  return 'https://supabase.com/dashboard';
}

/**
 * Descarga un archivo config.json listo para subir a public_html/ en Hostinger.
 */
export function downloadConfigJson(cfg = getRuntimeConfig()) {
  const clean = normalizeConfig(cfg);
  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'config.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
