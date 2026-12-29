import { getRuntimeConfig, isSheetsConfigured, isSupabaseConfigured } from './config.js';
import { getSupabaseClient } from './supabase.js';

const DEMO_STORAGE_KEY = 'aldosivi-demo-responses';

export const MEMBER_STATUSES = [
  {
    id: 'soy_socio',
    label: 'Soy socio',
    shortLabel: 'Socio activo',
    formSlug: 'socios-activos',
    socioMode: 'required',
    desc: 'Socio activo con cuota al día',
    color: '#15803d',
  },
  {
    id: 'soy_pero_debo',
    label: 'Soy pero debo',
    shortLabel: 'Con deuda',
    formSlug: 'deudores-regularizacion',
    socioMode: 'required',
    desc: 'Socio con cuotas pendientes',
    color: '#eab308',
  },
  {
    id: 'no_soy_pero_fui',
    label: 'No soy pero fui',
    shortLabel: 'Ex-socio',
    formSlug: 'ex-socios',
    socioMode: 'optional',
    desc: 'Fui socio y dejé de pagar',
    color: '#0f766e',
  },
  {
    id: 'nunca_fui',
    label: 'Nunca fui socio',
    shortLabel: 'No socio',
    formSlug: 'leads-potenciales',
    socioMode: 'none',
    desc: 'Hincha o simpatizante',
    color: '#475569',
  },
];

export const memberStatusById = (id) => MEMBER_STATUSES.find((s) => s.id === id);

export const normalizeDni = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 9);
export const normalizeSocio = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 12);
export const isValidEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v ?? '').trim());
export const isValidDni = (v) => {
  const n = normalizeDni(v);
  return n.length >= 7 && n.length <= 9;
};

const stripBold = (t) => (typeof t === 'string' ? t : t?.title ?? '').replace(/\*\*/g, '');

function readDemoResponses() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDemoResponses(list) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function clearDemoResponses() {
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function buildReadableAnswers(form, state) {
  let npsScore = null;
  const answersMap = {};
  const readable = [];

  form.questions.forEach((q, i) => {
    const a = state.answers[i];
    const key = `q${i + 1}`;
    answersMap[key] = a;

    let txt = '';
    if (q.type === 'multi') {
      txt = Array.isArray(a) && a.length ? a.map((k) => stripBold(q.options[k])).join('; ') : '';
    } else if (q.type === 'text') {
      txt = typeof a === 'string' ? a.trim() : '';
    } else if (q.type === 'nps') {
      if (a !== null && a !== undefined) {
        npsScore = Number(a);
        const label = npsScore <= 6 ? 'Detractor' : npsScore <= 8 ? 'Pasivo' : 'Promotor';
        txt = `${npsScore} (${label})`;
      }
    } else if (a !== null && a !== undefined) {
      txt = stripBold(q.options[a]);
    }

    readable.push({
      index: i,
      question: stripBold(q.q),
      type: q.type,
      answer: txt,
    });
  });

  const fieldsMap = {};
  form.fields.forEach((f, i) => {
    fieldsMap[f.label] = String(state.fields[i] ?? '').trim();
  });

  const consentText =
    form.intro?.consent && state.consent !== null && state.consent !== undefined
      ? stripBold(form.intro.consent[state.consent])
      : null;

  return {
    fieldsMap,
    answersMap,
    readable,
    npsScore,
    consentText,
  };
}

/**
 * Verifica que ni el DNI ni el N° de socio (cuando corresponde) hayan respondido ya.
 */
export async function checkEligibility({ dni, numeroSocio }) {
  const cleanDni = normalizeDni(dni);
  const cleanSocio = normalizeSocio(numeroSocio);

  if (!isValidDni(cleanDni)) {
    return { eligible: false, reason: 'invalid_dni', message: 'Ingresá un DNI válido (7 a 9 dígitos, sin puntos).' };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.rpc('check_respondent_eligibility', {
      p_dni: cleanDni,
      p_numero_socio: cleanSocio || null,
    });

    if (error) {
      console.error('Error checking eligibility:', error);
      throw new Error('No se pudo verificar tu DNI en la base de datos. Intentá nuevamente.');
    }

    if (data?.eligible) return { eligible: true, mode: 'supabase' };
    if (data?.reason === 'dni') {
      return {
        eligible: false,
        reason: 'dni',
        message: 'Este DNI ya respondió la encuesta. Solo se permite 1 respuesta por persona.',
      };
    }
    if (data?.reason === 'numero_socio') {
      return {
        eligible: false,
        reason: 'numero_socio',
        message: 'Este N° de socio ya respondió la encuesta. Solo se permite 1 respuesta por socio.',
      };
    }
    return { eligible: false, reason: data?.reason ?? 'unknown', message: 'No pudimos validar tus datos.' };
  }

  // Modo Demo local (sin Supabase configurado aún)
  const demo = readDemoResponses();
  if (demo.some((r) => normalizeDni(r.dni) === cleanDni)) {
    return {
      eligible: false,
      reason: 'dni',
      mode: 'demo',
      message: 'Este DNI ya respondió la encuesta (modo demo local). Solo se permite 1 respuesta por persona.',
    };
  }
  if (cleanSocio && demo.some((r) => r.numero_socio && normalizeSocio(r.numero_socio) === cleanSocio)) {
    return {
      eligible: false,
      reason: 'numero_socio',
      mode: 'demo',
      message: 'Este N° de socio ya respondió la encuesta (modo demo local). Solo se permite 1 respuesta por socio.',
    };
  }
  return { eligible: true, mode: 'demo' };
}

/**
 * Envía una respuesta al webhook de Google Apps Script.
 * Usa text/plain para evitar preflight CORS en Apps Script.
 */
export async function sendToGoogleSheets(payload, webhookUrl = getRuntimeConfig().sheetsWebhookUrl) {
  if (!webhookUrl) return { ok: false, skipped: true };
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      return { ok: Boolean(json.ok), data: json };
    } catch {
      return { ok: true };
    }
  } catch (err) {
    return { ok: false, error: err?.message ?? 'Error de red' };
  }
}

function translateDuplicateError(err) {
  const msg = String(err?.message ?? '').toLowerCase();
  const details = String(err?.details ?? '').toLowerCase();
  if (msg.includes('numero_socio') || details.includes('numero_socio')) {
    return new Error('Este N° de socio ya respondió la encuesta. Solo se permite 1 respuesta por socio.');
  }
  if (msg.includes('dni') || details.includes('dni')) {
    return new Error('Este DNI ya respondió la encuesta. Solo se permite 1 respuesta por persona.');
  }
  return new Error('Ya existe una respuesta registrada con este DNI o N° de socio.');
}

export async function submitSurveyResponse({ identity, form, state }) {
  const cleanDni = normalizeDni(identity.dni);
  const cleanSocio = normalizeSocio(identity.numeroSocio);
  const cleanEmail = String(identity.email ?? '').trim().toLowerCase();

  const { fieldsMap, answersMap, readable, npsScore, consentText } = buildReadableAnswers(form, state);

  const record = {
    email: cleanEmail,
    dni: cleanDni,
    member_status: identity.memberStatus,
    numero_socio: cleanSocio || null,
    form_slug: form.slug,
    consent: consentText,
    fields: fieldsMap,
    answers: answersMap,
    answers_readable: readable,
    nps_score: npsScore,
    synced_to_sheets: false,
  };

  const cfg = getRuntimeConfig();
  const supabase = getSupabaseClient();
  let savedRecord = null;

  if (supabase) {
    // No pedimos .select() porque anon no tiene permiso SELECT por seguridad (RLS).
    const { error } = await supabase.from('survey_responses').insert([record]);
    if (error) {
      if (error.code === '23505') throw translateDuplicateError(error);
      console.error('Error inserting survey response:', error);
      throw new Error('No se pudo guardar tu respuesta. Revisá tu conexión e intentá nuevamente.');
    }
    savedRecord = { ...record, created_at: new Date().toISOString() };
  } else {
    // Modo Demo local
    const demo = readDemoResponses();
    if (demo.some((r) => normalizeDni(r.dni) === cleanDni)) {
      throw new Error('Este DNI ya respondió la encuesta (modo demo local).');
    }
    if (cleanSocio && demo.some((r) => r.numero_socio && normalizeSocio(r.numero_socio) === cleanSocio)) {
      throw new Error('Este N° de socio ya respondió la encuesta (modo demo local).');
    }
    savedRecord = {
      ...record,
      id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      created_at: new Date().toISOString(),
    };
    writeDemoResponses([savedRecord, ...demo]);
  }

  // Sincronización dual con Google Sheets (no bloquea ni falla el guardado principal si Sheets tarda)
  let sheetsResult = { ok: false, skipped: true };
  if (isSheetsConfigured(cfg)) {
    sheetsResult = await sendToGoogleSheets(savedRecord, cfg.sheetsWebhookUrl);
    if (sheetsResult.ok && !supabase) {
      const demo = readDemoResponses().map((r) =>
        r.id === savedRecord.id ? { ...r, synced_to_sheets: true } : r
      );
      writeDemoResponses(demo);
      savedRecord.synced_to_sheets = true;
    }
  }

  return {
    record: savedRecord,
    mode: supabase ? 'supabase' : 'demo',
    sheetsResult,
  };
}

export async function fetchResponses() {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('survey_responses')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return { rows: data ?? [], mode: 'supabase' };
  }
  return { rows: readDemoResponses(), mode: 'demo' };
}

export async function syncPendingToSheets(responses) {
  const cfg = getRuntimeConfig();
  if (!isSheetsConfigured(cfg)) {
    throw new Error('Primero configurá la URL del webhook de Google Sheets.');
  }

  const pending = responses.filter((r) => !r.synced_to_sheets);
  const supabase = getSupabaseClient();
  let synced = 0;
  let failed = 0;

  for (const row of pending) {
    const res = await sendToGoogleSheets(row, cfg.sheetsWebhookUrl);
    if (res.ok) {
      synced += 1;
      if (supabase && row.id) {
        await supabase.from('survey_responses').update({ synced_to_sheets: true }).eq('id', row.id);
      } else if (row.id) {
        const demo = readDemoResponses().map((r) => (r.id === row.id ? { ...r, synced_to_sheets: true } : r));
        writeDemoResponses(demo);
      }
    } else {
      failed += 1;
    }
  }

  return { total: pending.length, synced, failed };
}

export async function testConnections(cfg = getRuntimeConfig()) {
  const result = {
    supabase: { configured: isSupabaseConfigured(cfg), ok: false, message: 'No configurado' },
    sheets: { configured: isSheetsConfigured(cfg), ok: false, message: 'No configurado' },
  };

  if (result.supabase.configured) {
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('check_respondent_eligibility', {
        p_dni: '00000000',
        p_numero_socio: null,
      });
      if (error) {
        result.supabase.message = `Error RPC: ${error.message}`;
      } else {
        result.supabase.ok = true;
        result.supabase.message = 'Conectado correctamente (tabla y RPC activos)';
      }
    } catch (err) {
      result.supabase.message = err?.message ?? 'No se pudo conectar a Supabase';
    }
  }

  if (result.sheets.configured) {
    const res = await sendToGoogleSheets({ action: 'ping' }, cfg.sheetsWebhookUrl);
    if (res.ok) {
      result.sheets.ok = true;
      result.sheets.message = 'Webhook de Google Sheets respondió correctamente';
    } else {
      result.sheets.message = `No respondió OK: ${res.error ?? 'verificá permisos "Cualquier persona"'}`;
    }
  }

  return result;
}
