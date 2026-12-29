import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import schemaSql from '../../supabase/schema.sql?raw';
import appsScriptCode from '../../scripts/google-apps-script.gs?raw';
import { PageHero, SectionTitle } from '../components/ui.jsx';
import { useCopy, useToast } from '../components/Toast.jsx';
import {
  clearRuntimeConfigOverride,
  downloadConfigJson,
  getRuntimeConfig,
  getSupabaseDashboardUrl,
  hasLocalConfigOverride,
  isSheetsConfigured,
  isSupabaseConfigured,
  saveRuntimeConfig,
} from '../lib/config.js';
import { clearDemoResponses, testConnections } from '../lib/surveysApi.js';

export default function Integraciones() {
  const toast = useToast();
  const copy = useCopy();
  const [form, setForm] = useState(() => getRuntimeConfig());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [openCode, setOpenCode] = useState(''); // '' | 'sql' | 'gas'

  const setField = (k, v) => setForm((s) => ({ ...s, [k]: v }));

  const supabaseReady = isSupabaseConfigured(form);
  const sheetsReady = isSheetsConfigured(form);
  const supabaseDashUrl = getSupabaseDashboardUrl(form.supabaseUrl);

  const handleSave = (e) => {
    e.preventDefault();
    saveRuntimeConfig(form);
    toast?.('Credenciales guardadas en este navegador. Descargá config.json para Hostinger.');
  };

  const handleTest = async () => {
    saveRuntimeConfig(form);
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testConnections(form);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleResetOverride = () => {
    if (!window.confirm('¿Borrar las credenciales guardadas en este navegador y volver a leer config.json?')) return;
    clearRuntimeConfigOverride();
    setTimeout(() => {
      setForm(getRuntimeConfig());
      setTestResult(null);
      toast?.('Se restauró la configuración desde config.json / .env.');
    }, 50);
  };

  const handleClearDemo = () => {
    if (!window.confirm('¿Eliminar todas las respuestas guardadas en el Modo Demo local?')) return;
    clearDemoResponses();
    toast?.('Respuestas demo eliminadas.');
  };

  return (
    <div className="space-y-8">
      <PageHero
        chip="Base de datos dual + Hostinger"
        title="Supabase & Google Sheets"
        aside={
          <div className="flex flex-wrap gap-2">
            <a href={supabaseDashUrl} target="_blank" rel="noreferrer" className="btn-gold !py-2 !text-xs">
              <Database className="h-4 w-4" /> Abrir Supabase <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {form.sheetsUrl && (
              <a href={form.sheetsUrl} target="_blank" rel="noreferrer" className="btn-ghost !py-2 !text-xs">
                <FileSpreadsheet className="h-4 w-4" /> Abrir Google Sheets <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        }
      >
        Cargá las credenciales una sola vez, guardalas en este navegador para pruebas o descargá el archivo{' '}
        <strong>config.json</strong> para subirlo directo a <code>public_html/</code> en Hostinger sin recompilar el
        sitio.
      </PageHero>

      {/* Formulario de credenciales */}
      <form onSubmit={handleSave} className="card space-y-6 p-6 sm:p-8">
        <SectionTitle
          icon={Database}
          title="Credenciales de conexión"
          subtitle="La clave Anon Key de Supabase es pública por diseño y está protegida con Row Level Security (RLS)."
          right={
            <div className="flex flex-wrap gap-2 text-xs">
              <span
                className={`chip ${supabaseReady ? 'bg-brand-50 text-ink-2' : 'bg-amber-50 text-amber-800'}`}
              >
                Supabase: {supabaseReady ? 'Listo' : 'Pendiente'}
              </span>
              <span
                className={`chip ${sheetsReady ? 'bg-brand-50 text-ink-2' : 'bg-slate-100 text-slate-600'}`}
              >
                Sheets: {sheetsReady ? 'Listo' : 'Opcional'}
              </span>
            </div>
          }
        />

        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-brand-100 bg-brand-50/50 p-5">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <Database className="h-4 w-4 text-ink-3" /> Supabase (PostgreSQL + Auth)
            </h4>
            <label className="block text-xs font-bold text-slate-700">
              Supabase Project URL
              <input
                type="url"
                value={form.supabaseUrl}
                onChange={(e) => setField('supabaseUrl', e.target.value)}
                placeholder="https://tuproyecto.supabase.co"
                className="form-input font-mono text-xs"
              />
            </label>
            <label className="block text-xs font-bold text-slate-700">
              Supabase Anon Public Key
              <textarea
                rows={3}
                value={form.supabaseAnonKey}
                onChange={(e) => setField('supabaseAnonKey', e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="form-input font-mono text-xs"
              />
            </label>
            <a
              href={`${supabaseDashUrl}/settings/api`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-ink-3 hover:underline"
            >
              Ver Project URL y Anon Key en Supabase <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <FileSpreadsheet className="h-4 w-4 text-ink-3" /> Google Sheets (Apps Script)
            </h4>
            <label className="block text-xs font-bold text-slate-700">
              URL Webhook de Apps Script (/exec)
              <input
                type="url"
                value={form.sheetsWebhookUrl}
                onChange={(e) => setField('sheetsWebhookUrl', e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="form-input font-mono text-xs"
              />
            </label>
            <label className="block text-xs font-bold text-slate-700">
              Link de tu planilla Google Sheets (acceso rápido)
              <input
                type="url"
                value={form.sheetsUrl}
                onChange={(e) => setField('sheetsUrl', e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="form-input font-mono text-xs"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-slate-600">
              Cada respuesta se guarda en Supabase y se envía automáticamente a Google Sheets en hojas separadas listas
              para graficar (barras o torta).
            </p>
          </div>
        </div>

        {testResult && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
                testResult.supabase.ok
                  ? 'border-brand-100 bg-brand-50 text-ink-2'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {testResult.supabase.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <strong>Supabase:</strong> {testResult.supabase.message}
              </div>
            </div>

            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
                testResult.sheets.ok
                  ? 'border-brand-100 bg-brand-50 text-ink-2'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {testResult.sheets.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <strong>Google Sheets:</strong> {testResult.sheets.message}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary">
              <Save className="h-4 w-4 text-gold-400" /> Guardar en este navegador
            </button>
            <button type="button" onClick={handleTest} disabled={testing} className="btn-soft">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Probar
              conexión
            </button>
            <button
              type="button"
              onClick={() => {
                downloadConfigJson(form);
                toast?.('Descargado config.json. Subilo a public_html/ en Hostinger.');
              }}
              className="btn-gold"
            >
              <Download className="h-4 w-4" /> Descargar config.json (Hostinger)
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {hasLocalConfigOverride() && (
              <button type="button" onClick={handleResetOverride} className="btn-soft !text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar defaults
              </button>
            )}
            <button type="button" onClick={handleClearDemo} className="btn-soft !text-xs text-red-700">
              <Trash2 className="h-3.5 w-3.5" /> Limpiar datos demo
            </button>
          </div>
        </div>
      </form>

      {/* Scripts listos para copiar */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-4 p-6">
          <SectionTitle
            icon={Database}
            title="1. Script SQL de Supabase"
            subtitle="Crea la tabla, los bloqueos UNIQUE (DNI y N° socio), la función anti-duplicados y políticas RLS."
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copy(schemaSql, 'SQL de Supabase copiado')}
              className="btn-primary !py-2 !text-xs"
            >
              <Copy className="h-4 w-4 text-gold-400" /> Copiar schema.sql
            </button>
            <button
              type="button"
              onClick={() => setOpenCode(openCode === 'sql' ? '' : 'sql')}
              className="btn-soft !py-2 !text-xs"
            >
              {openCode === 'sql' ? 'Ocultar código' : 'Ver código'}
            </button>
          </div>
          {openCode === 'sql' && (
            <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
              {schemaSql}
            </pre>
          )}
        </section>

        <section className="card space-y-4 p-6">
          <SectionTitle
            icon={FileSpreadsheet}
            title="2. Script de Google Apps Script"
            subtitle="Se pega en Extensiones → Apps Script de tu Google Sheet e implementa como Aplicación Web."
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copy(appsScriptCode, 'Script de Apps Script copiado')}
              className="btn-primary !py-2 !text-xs"
            >
              <Copy className="h-4 w-4 text-gold-400" /> Copiar google-apps-script.gs
            </button>
            <button
              type="button"
              onClick={() => setOpenCode(openCode === 'gas' ? '' : 'gas')}
              className="btn-soft !py-2 !text-xs"
            >
              {openCode === 'gas' ? 'Ocultar código' : 'Ver código'}
            </button>
          </div>
          {openCode === 'gas' && (
            <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700">
              {appsScriptCode}
            </pre>
          )}
        </section>
      </div>

      {/* Guía rápida de deploy en Hostinger */}
      <section className="card space-y-4 p-6">
        <SectionTitle
          icon={Globe}
          title="3. Cómo publicarlo en tu dominio de Hostinger"
          subtitle="Tu dominio principal muestra solo la encuesta y /admin.html (o /#admin) abre este panel."
        />
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
          <li>
            Ejecutá <code>npm run build</code> y subí todo el contenido de la carpeta <code>dist/</code> a{' '}
            <code>public_html/</code> desde el Administrador de Archivos de Hostinger.
          </li>
          <li>
            Reemplazá el archivo <code>public_html/config.json</code> por el que descargaste arriba con tus credenciales
            reales de Supabase y Google Sheets.
          </li>
          <li>
            En Supabase → <strong>Authentication → Users</strong>, creá tu usuario y contraseña de administrador.
          </li>
          <li>
            Compartí <code>https://tudominio.com/</code> con los socios (solo ven el login + encuestas) y entrá a{' '}
            <code>https://tudominio.com/admin.html</code> o <code>https://tudominio.com/#admin</code> para ver este
            dashboard.
          </li>
        </ol>
      </section>
    </div>
  );
}
