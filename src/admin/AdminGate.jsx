import { useEffect, useState } from 'react';
import { ArrowLeft, Database, ExternalLink, Loader2, Lock, LogIn, ShieldAlert } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { getRuntimeConfig, getSupabaseDashboardUrl, isSupabaseConfigured } from '../lib/config.js';
import { getAdminSession, onAdminAuthChange, signInAdmin, signOutAdmin } from '../lib/supabase.js';

export default function AdminGate({ children }) {
  const [configVersion, setConfigVersion] = useState(0);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demoApproved, setDemoApproved] = useState(() => {
    try {
      return sessionStorage.getItem('aldosivi-demo-admin') === '1';
    } catch {
      return false;
    }
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const cfg = getRuntimeConfig();
  const configured = isSupabaseConfigured(cfg);

  useEffect(() => {
    const onCfgChange = () => setConfigVersion((v) => v + 1);
    window.addEventListener('aldosivi-config-changed', onCfgChange);
    return () => window.removeEventListener('aldosivi-config-changed', onCfgChange);
  }, []);

  useEffect(() => {
    if (!configured) {
      setSession(null);
      setLoading(false);
      return;
    }

    let alive = true;
    setLoading(true);
    getAdminSession().then((s) => {
      if (!alive) return;
      setSession(s);
      setLoading(false);
    });

    const unsub = onAdminAuthChange((s) => {
      if (!alive) return;
      setSession(s);
      setLoading(false);
    });

    return () => {
      alive = false;
      unsub();
    };
  }, [configured, configVersion]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSubmitting(true);
    try {
      const data = await signInAdmin(email, password);
      setSession(data.session ?? null);
    } catch (err) {
      setAuthError(
        err?.message === 'Invalid login credentials'
          ? 'Email o contraseña incorrectos.'
          : err?.message ?? 'No se pudo iniciar sesión.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (configured) {
      try {
        await signOutAdmin();
      } catch {
        /* ignore */
      }
    }
    try {
      sessionStorage.removeItem('aldosivi-demo-admin');
    } catch {
      /* ignore */
    }
    setDemoApproved(false);
    window.location.hash = 'encuesta';
  };

  const enterDemo = () => {
    try {
      sessionStorage.setItem('aldosivi-demo-admin', '1');
    } catch {
      /* ignore */
    }
    setDemoApproved(true);
    if (!window.location.hash.includes('integraciones')) {
      window.location.hash = 'integraciones';
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 rounded-2xl border border-brand-100 bg-surface px-6 py-4 text-sm font-semibold text-ink shadow-card">
          <Loader2 className="h-5 w-5 animate-spin text-ink-3" /> Verificando sesión de administrador…
        </div>
      </div>
    );
  }

  // Modo Demo (cuando Supabase todavía no tiene credenciales)
  if (!configured) {
    if (demoApproved) {
      return children({
        adminUser: { email: 'Modo Demo Local' },
        isDemoMode: true,
        onLogout: handleLogout,
      });
    }

    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <div className="flex items-center justify-between border-b border-gold-400/70 bg-brand-900 px-4 py-3 text-white">
          <a href="#encuesta" className="btn-ghost !px-3 !py-2 !text-xs">
            <ArrowLeft className="h-4 w-4 text-gold-400" /> Volver a encuestas
          </a>
          <ThemeToggle />
        </div>
        <main className="mx-auto flex w-full max-w-lg flex-grow items-center px-4 py-12">
          <div className="card w-full overflow-hidden">
            <div className="hero-gradient p-6 text-white">
              <span className="chip bg-gold-400 text-brand-900">Configuración inicial</span>
              <h1 className="mt-3 font-display text-2xl font-extrabold">Panel Administrador</h1>
              <p className="mt-1 text-sm text-emerald-100/90">
                Supabase todavía no está conectado en este dominio.
              </p>
            </div>
            <div className="space-y-4 p-6 text-sm">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Podés entrar en <strong>Modo Demo</strong> para ver el dashboard completo, probar gráficos con datos
                  locales y cargar las credenciales de <strong>Supabase</strong> y <strong>Google Sheets</strong>.
                </span>
              </div>
              <button type="button" onClick={enterDemo} className="btn-primary w-full !py-3">
                <Database className="h-4 w-4 text-gold-400" /> Entrar en Modo Demo / Configurar BD
              </button>
              <a href="#encuesta" className="btn-soft w-full">
                Volver al portal público de encuestas
              </a>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Supabase configurado pero sin sesión iniciada
  if (!session) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <div className="flex items-center justify-between border-b border-gold-400/70 bg-brand-900 px-4 py-3 text-white">
          <a href="#encuesta" className="btn-ghost !px-3 !py-2 !text-xs">
            <ArrowLeft className="h-4 w-4 text-gold-400" /> Volver a encuestas
          </a>
          <ThemeToggle />
        </div>
        <main className="mx-auto flex w-full max-w-md flex-grow items-center px-4 py-12">
          <div className="card w-full overflow-hidden">
            <div className="hero-gradient p-6 text-white">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400 text-brand-900">
                <Lock className="h-5 w-5" />
              </div>
              <h1 className="font-display text-2xl font-extrabold">Acceso Administrador</h1>
              <p className="mt-1 text-sm text-emerald-100/90">
                Dashboard estratégico, resultados y configuración de base de datos.
              </p>
            </div>
            <form onSubmit={handleLogin} className="space-y-4 p-6">
              <label className="block text-xs font-bold text-slate-700">
                Email administrador
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@aldosivi.com"
                  className="form-input"
                  autoComplete="username"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Contraseña
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="form-input"
                  autoComplete="current-password"
                />
              </label>
              {authError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                  {authError}
                </div>
              )}
              <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 disabled:opacity-70">
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-gold-400" /> Ingresando…
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4 text-gold-400" /> Ingresar al panel
                  </>
                )}
              </button>
              <a
                href={getSupabaseDashboardUrl(cfg.supabaseUrl)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 pt-2 text-xs font-semibold text-slate-500 hover:text-ink"
              >
                Gestionar usuarios en Supabase <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return children({
    adminUser: session.user,
    isDemoMode: false,
    onLogout: handleLogout,
  });
}
