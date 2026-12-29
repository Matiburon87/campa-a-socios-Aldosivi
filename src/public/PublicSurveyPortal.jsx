import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  IdCard,
  Loader2,
  Lock,
  Mail,
  MessageSquareQuote,
  Send,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { forms } from '../data/forms.js';
import { LINKS } from '../data/content.js';
import { Banner, Choice, FormFooter, Question, rich } from '../forms/FormPage.jsx';
import { initialState, isAnswered } from '../forms/drafts.js';
import { isSupabaseConfigured } from '../lib/config.js';
import {
  MEMBER_STATUSES,
  checkEligibility,
  isValidDni,
  isValidEmail,
  memberStatusById,
  normalizeDni,
  normalizeSocio,
  submitSurveyResponse,
} from '../lib/surveysApi.js';

const statusIcons = {
  soy_socio: BadgeCheck,
  soy_pero_debo: AlertCircle,
  no_soy_pero_fui: UserMinus,
  nunca_fui: UserPlus,
};

const isRedundantField = (label) => {
  const low = label.toLowerCase();
  return low.includes('email') || low.includes('dni') || low.includes('n° de socio') || low.includes('n° socio');
};

export default function PublicSurveyPortal() {
  const [step, setStep] = useState('login'); // 'login' | 'survey' | 'thanks'
  const [email, setEmail] = useState('');
  const [dni, setDni] = useState('');
  const [memberStatus, setMemberStatus] = useState('');
  const [numeroSocio, setNumeroSocio] = useState('');
  const [checking, setChecking] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [identity, setIdentity] = useState(null);
  const [formState, setFormState] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resultInfo, setResultInfo] = useState(null);

  const selectedStatus = memberStatus ? memberStatusById(memberStatus) : null;
  const activeForm = identity
    ? forms.find((f) => f.slug === memberStatusById(identity.memberStatus)?.formSlug) ?? forms[0]
    : null;
  const supabaseReady = isSupabaseConfigured();

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanDni = normalizeDni(dni);
    const cleanSocio = normalizeSocio(numeroSocio);

    if (!isValidEmail(cleanEmail)) {
      setLoginError('Ingresá un correo electrónico válido.');
      return;
    }
    if (!isValidDni(cleanDni)) {
      setLoginError('Ingresá un DNI válido (7 a 9 números, sin puntos).');
      return;
    }
    if (!selectedStatus) {
      setLoginError('Seleccioná tu situación con el club para continuar.');
      return;
    }
    if (selectedStatus.socioMode === 'required' && !cleanSocio) {
      setLoginError('Para esta opción tenés que ingresar tu número de socio.');
      return;
    }

    setChecking(true);
    try {
      const check = await checkEligibility({
        dni: cleanDni,
        numeroSocio: selectedStatus.socioMode === 'none' ? '' : cleanSocio,
      });

      if (!check.eligible) {
        setLoginError(check.message || 'No podés volver a responder con estos datos.');
        return;
      }

      const targetForm = forms.find((f) => f.slug === selectedStatus.formSlug) ?? forms[0];
      const nextState = initialState(targetForm);
      // Pre-completar campos equivalentes para consistencia en respuestas guardadas
      targetForm.fields.forEach((f, i) => {
        const low = f.label.toLowerCase();
        if (low.includes('email')) nextState.fields[i] = cleanEmail;
        else if (low.includes('n° de socio') && low.includes('dni')) {
          nextState.fields[i] = cleanSocio ? `Socio #${cleanSocio} / DNI ${cleanDni}` : `DNI ${cleanDni}`;
        } else if (low.includes('n° de socio') || low.includes('n° socio')) {
          nextState.fields[i] = cleanSocio;
        }
      });

      setIdentity({
        email: cleanEmail,
        dni: cleanDni,
        memberStatus: selectedStatus.id,
        numeroSocio: selectedStatus.socioMode === 'none' ? '' : cleanSocio,
      });
      setFormState(nextState);
      setStep('survey');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setLoginError(err?.message ?? 'Error al validar tus datos. Intentá nuevamente.');
    } finally {
      setChecking(false);
    }
  };

  const rows = useMemo(() => {
    if (!activeForm) return [];
    const out = [];
    activeForm.questions.forEach((q, i) => {
      const last = out[out.length - 1];
      if (q.half && last?.half && last.items.length === 1) last.items.push(i);
      else out.push({ half: !!q.half, items: [i] });
    });
    return out;
  }, [activeForm]);

  const answeredCount =
    activeForm && formState ? activeForm.questions.filter((q, i) => isAnswered(q, formState.answers[i])).length : 0;
  const progress = activeForm ? Math.round((answeredCount / activeForm.questions.length) * 100) : 0;

  const setAnswer = (i, v) =>
    setFormState((s) => ({ ...s, answers: s.answers.map((a, j) => (j === i ? v : a)) }));
  const setField = (i, v) =>
    setFormState((s) => ({ ...s, fields: s.fields.map((a, j) => (j === i ? v : a)) }));

  const handleSurveySubmit = async (e) => {
    e.preventDefault();
    if (!activeForm || !identity || !formState) return;
    setSubmitError('');

    if (answeredCount === 0) {
      setSubmitError('Respondé al menos una pregunta antes de enviar la encuesta.');
      return;
    }

    const missing = activeForm.questions.length - answeredCount;
    if (missing > 0) {
      const ok = window.confirm(
        `Te quedan ${missing} ${missing === 1 ? 'pregunta' : 'preguntas'} sin responder. ¿Querés enviar la encuesta igualmente?`
      );
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      const res = await submitSurveyResponse({ identity, form: activeForm, state: formState });
      setResultInfo(res);
      setStep('thanks');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err?.message ?? 'No se pudo enviar la encuesta. Intentá nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetToLogin = () => {
    setStep('login');
    setLoginError('');
    setSubmitError('');
    setIdentity(null);
    setFormState(null);
    setResultInfo(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Header público limpio (sin menús del dashboard) */}
      <header className="sticky top-0 z-40 border-b border-gold-400/70 bg-brand-900/95 text-white shadow-md backdrop-blur">
        {step === 'survey' && (
          <div
            className="absolute inset-x-0 bottom-0 h-1 bg-white/10"
            role="progressbar"
            aria-label="Progreso de la encuesta"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full bg-gold-400 transition-[width] duration-300" style={{ width: `${progress}%` }} />
          </div>
        )}
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 to-gold-500 p-[2px]">
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-brand-800 p-1">
                <img src="escudo-aldosivi.png" alt="Escudo Club Atlético Aldosivi" className="h-full w-full object-contain" />
              </div>
            </div>
            <div className="min-w-0">
              <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-gold-400">
                Campaña de Socios 2026-2027
              </span>
              <span className="block truncate font-display text-base font-extrabold sm:text-lg">
                Encuesta Oficial · Aldosivi
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {step === 'survey' && (
              <span className="hidden rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-gold-300 sm:inline-flex">
                {progress}% completado
              </span>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-grow px-4 py-8 sm:py-10">
        {!supabaseReady && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Modo Demo local activo:</strong> la base de datos Supabase todavía no está configurada. Las respuestas
              se guardan en este navegador para pruebas (se pueden conectar Supabase y Google Sheets desde el{' '}
              <a href="#admin" className="font-bold underline">
                Panel Admin
              </a>
              ).
            </span>
          </div>
        )}

        {step === 'login' && (
          <section className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-brand-100 bg-surface shadow-card">
            <div className="hero-gradient p-6 text-white sm:p-8">
              <span className="chip bg-gold-400 text-brand-900">1 respuesta por persona</span>
              <h1 className="mt-3 font-display text-2xl font-extrabold leading-tight sm:text-3xl">
                ¡Tu voz nos ayuda a construir el club que queremos!
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">
                Completá tus datos para ingresar a la encuesta correspondiente a tu situación con Aldosivi. Te lleva menos
                de 2 minutos.
              </p>
            </div>

            <form onSubmit={handleLoginSubmit} className="space-y-6 p-6 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-ink-3" /> Correo electrónico *
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tuemail@ejemplo.com"
                    className="form-input"
                    autoComplete="email"
                  />
                </label>

                <label className="block text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <IdCard className="h-3.5 w-3.5 text-ink-3" /> DNI (sin puntos) *
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={dni}
                    onChange={(e) => setDni(normalizeDni(e.target.value))}
                    placeholder="Ej: 38123456"
                    className="form-input"
                  />
                </label>
              </div>

              <fieldset className="space-y-3">
                <legend className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Users className="h-3.5 w-3.5 text-ink-3" /> ¿Cuál es tu situación actual con el club? *
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MEMBER_STATUSES.map((s) => {
                    const Icon = statusIcons[s.id];
                    const selected = memberStatus === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setMemberStatus(s.id);
                          setLoginError('');
                          if (s.socioMode === 'none') setNumeroSocio('');
                        }}
                        aria-pressed={selected}
                        className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${
                          selected
                            ? 'border-brand-700 bg-brand-50 shadow-sm'
                            : 'border-slate-200 bg-surface hover:border-brand-700/40 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            selected ? 'bg-brand-800 text-gold-400' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-display text-sm font-extrabold text-ink">{s.label}</span>
                          <span className="mt-0.5 block text-xs text-slate-600">{s.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {selectedStatus && selectedStatus.socioMode !== 'none' && (
                <div className="rounded-2xl border border-brand-100 bg-brand-50/70 p-4 animate-fade-up">
                  <label className="block text-xs font-bold text-ink">
                    <span className="flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-ink-3" /> Número de socio{' '}
                      {selectedStatus.socioMode === 'required' ? '(obligatorio) *' : '(opcional)'}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required={selectedStatus.socioMode === 'required'}
                      value={numeroSocio}
                      onChange={(e) => setNumeroSocio(normalizeSocio(e.target.value))}
                      placeholder="Ej: 14520"
                      className="form-input"
                    />
                  </label>
                  <p className="mt-1.5 text-[11px] text-slate-600">
                    {selectedStatus.socioMode === 'required'
                      ? 'Validamos que tu N° de socio y tu DNI no hayan respondido anteriormente.'
                      : 'Si recordás tu número de socio anterior podés cargarlo (también validamos que no se repita).'}
                  </p>
                </div>
              )}

              {loginError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <button type="submit" disabled={checking} className="btn-primary w-full !py-3.5 text-base disabled:opacity-70">
                {checking ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-gold-400" /> Verificando datos…
                  </>
                ) : (
                  <>
                    Ingresar a la encuesta <ArrowRight className="h-5 w-5 text-gold-400" />
                  </>
                )}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-ink-3" /> Tus datos se usan solo para validar una única respuesta y
                mejorar los beneficios del club.
              </p>
            </form>
          </section>
        )}

        {step === 'survey' && activeForm && formState && identity && (
          <form onSubmit={handleSurveySubmit} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-surface px-4 py-3 text-xs shadow-sm">
              <div className="flex flex-wrap items-center gap-2 text-slate-700">
                <span className="chip bg-brand-800 text-gold-300">
                  {memberStatusById(identity.memberStatus)?.label}
                </span>
                <span>
                  <strong>DNI:</strong> {identity.dni}
                </span>
                {identity.numeroSocio && (
                  <span>
                    <strong>Socio #:</strong> {identity.numeroSocio}
                  </span>
                )}
                <span className="text-slate-500">{identity.email}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('¿Volver al inicio? Se perderán las respuestas sin enviar.')) resetToLogin();
                }}
                className="flex items-center gap-1 font-bold text-ink-3 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Cambiar datos
              </button>
            </div>

            <article className="overflow-hidden rounded-2xl border border-brand-100 bg-surface shadow-card">
              <Banner form={activeForm} />

              <div className="space-y-6 p-5 sm:p-8">
                <div className="space-y-2 rounded-r-xl border-l-4 border-brand-700 bg-brand-50 p-5 text-sm">
                  <div className="flex items-center gap-2 font-bold text-ink">
                    <MessageSquareQuote className="h-4 w-4 text-ink-3" /> {activeForm.intro.title}
                  </div>
                  <p className="italic leading-relaxed text-slate-700">{rich(activeForm.intro.text)}</p>
                  {activeForm.intro.consent && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {activeForm.intro.consent.map((c, i) => (
                        <Choice
                          key={c}
                          type="radio"
                          name="consent"
                          checked={formState.consent === i}
                          onChange={() => setFormState((s) => ({ ...s, consent: i }))}
                          pill
                        >
                          {c}
                        </Choice>
                      ))}
                    </div>
                  )}
                </div>

                {/* Campos extra no redundantes (Nombre, WhatsApp, Segmento, etc.) */}
                {activeForm.fields.some((f) => !isRedundantField(f.label)) && (
                  <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                    {activeForm.fields.map((f, i) => {
                      if (isRedundantField(f.label)) return null;
                      return (
                        <label key={f.label} className="block text-xs font-bold text-slate-700">
                          {f.label}
                          {f.type === 'select' ? (
                            <select
                              value={formState.fields[i]}
                              onChange={(e) => setField(i, e.target.value)}
                              className="form-input"
                            >
                              <option value="">Seleccionar…</option>
                              {f.options.map((o) => (
                                <option key={o}>{o}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={f.type ?? 'text'}
                              value={formState.fields[i]}
                              onChange={(e) => setField(i, e.target.value)}
                              placeholder={f.placeholder}
                              className="form-input"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>
                    {answeredCount} de {activeForm.questions.length} preguntas respondidas
                  </span>
                  <span>{progress}%</span>
                </div>

                <div className="space-y-4">
                  {rows.map((row) => (
                    <div key={row.items[0]} className={row.half ? 'grid gap-4 sm:grid-cols-2' : ''}>
                      {row.items.map((i) => (
                        <Question
                          key={i}
                          n={i + 1}
                          q={activeForm.questions[i]}
                          value={formState.answers[i]}
                          onChange={(v) => setAnswer(i, v)}
                        />
                      ))}
                    </div>
                  ))}
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500">
                    Al enviar, tu respuesta queda registrada y no podrás volver a completarla con el mismo DNI
                    {identity.numeroSocio ? ' ni N° de socio' : ''}.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-gold shrink-0 !px-6 !py-3.5 text-sm disabled:opacity-70"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Enviando…
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" /> Enviar encuesta
                      </>
                    )}
                  </button>
                </div>

                <FormFooter />
              </div>
            </article>
          </form>
        )}

        {step === 'thanks' && (
          <section className="mx-auto max-w-xl overflow-hidden rounded-3xl border border-brand-100 bg-surface text-center shadow-card">
            <div className="hero-gradient px-6 py-10 text-white">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gold-400 text-brand-900 shadow-lg">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h1 className="font-display text-2xl font-extrabold sm:text-3xl">¡Gracias por participar!</h1>
              <p className="mt-2 text-sm text-emerald-100/90">
                Tu respuesta quedó registrada correctamente para ayudar a mejorar Club Atlético Aldosivi.
              </p>
            </div>
            <div className="space-y-5 p-6 sm:p-8">
              {resultInfo?.mode === 'demo' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Guardado en <strong>modo demo local</strong> (conectá Supabase desde el panel Admin para almacenamiento en
                  la nube).
                </div>
              )}
              {resultInfo?.sheetsResult && !resultInfo.sheetsResult.skipped && (
                <p className="text-xs text-slate-600">
                  {resultInfo.sheetsResult.ok
                    ? '✓ Sincronizado también en Google Sheets.'
                    : 'Guardado en la base de datos. La sincronización con Google Sheets quedará pendiente para el admin.'}
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
                <a href={LINKS.web} target="_blank" rel="noreferrer" className="btn-primary">
                  Ir a aldosivi.com/socio <ExternalLink className="h-4 w-4 text-gold-400" />
                </a>
                <button type="button" onClick={resetToLogin} className="btn-soft">
                  Finalizar
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-surface py-5 text-xs text-slate-500">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-2 px-4 sm:flex-row">
          <span>Club Atlético Aldosivi · Portal oficial de encuestas 2026-2027</span>
          <a
            href="#admin"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 transition hover:text-ink"
          >
            <Lock className="h-3.5 w-3.5" /> Acceso Admin
          </a>
        </div>
      </footer>
    </div>
  );
}
