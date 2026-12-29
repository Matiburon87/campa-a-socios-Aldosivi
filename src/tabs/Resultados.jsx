import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  MessageSquareText,
  PieChart as PieChartIcon,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHero, SectionTitle, Segmented } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import { forms as formDefs } from '../data/forms.js';
import { getRuntimeConfig, isSheetsConfigured } from '../lib/config.js';
import { aggregateByForm, aggregateOverview, downloadResponsesCsv, downloadSummaryCsv } from '../lib/exportUtils.js';
import { fetchResponses, memberStatusById, syncPendingToSheets } from '../lib/surveysApi.js';

const PALETTE = ['#15803d', '#eab308', '#0f766e', '#166534', '#f59e0b', '#0284c7', '#475569', '#dc2626', '#7c3aed'];

function shortLabel(text, max = 32) {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function ChartCard({ question, defaultChart = 'bar' }) {
  const [chartType, setChartType] = useState(defaultChart);
  const data = question.type === 'nps' ? question.npsSegments : question.data;
  const hasData = question.totalResponses > 0;

  return (
    <article className="card space-y-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-brand-800 px-2 py-0.5 text-[10px] font-bold text-gold-300">
              P{question.index + 1}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {question.type === 'multi'
                ? 'Selección múltiple'
                : question.type === 'nps'
                  ? 'NPS (0-10)'
                  : 'Opción única'}
              {' · '}
              {question.totalResponses} {question.totalResponses === 1 ? 'respuesta' : 'respuestas'}
            </span>
            {question.type === 'nps' && question.score !== null && (
              <span className="chip bg-brand-50 text-ink-2">Score NPS: {question.score}</span>
            )}
          </div>
          <h4 className="font-display text-sm font-bold text-ink sm:text-base">{question.title}</h4>
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setChartType('bar')}
            aria-pressed={chartType === 'bar'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              chartType === 'bar' ? 'bg-brand-800 text-white shadow-sm' : 'text-slate-600 hover:text-ink'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> Barras
          </button>
          <button
            type="button"
            onClick={() => setChartType('pie')}
            aria-pressed={chartType === 'pie'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              chartType === 'pie' ? 'bg-brand-800 text-white shadow-sm' : 'text-slate-600 hover:text-ink'
            }`}
          >
            <PieChartIcon className="h-3.5 w-3.5" /> Torta
          </button>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500">
          Todavía no hay respuestas para graficar en esta pregunta.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="h-64 w-full lg:col-span-3">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={145}
                    tickFormatter={(v) => shortLabel(v, 24)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <Tooltip
                    formatter={(val, _n, item) => [`${val} (${item.payload.pct}%)`, 'Respuestas']}
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                    {data.map((entry, idx) => (
                      <Cell key={entry.name} fill={entry.color ?? PALETTE[idx % PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <PieChart>
                  <Pie
                    data={data.filter((d) => d.count > 0)}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={86}
                    innerRadius={38}
                    paddingAngle={2}
                    label={({ pct }) => `${pct}%`}
                  >
                    {data
                      .filter((d) => d.count > 0)
                      .map((entry, idx) => (
                        <Cell key={entry.name} fill={entry.color ?? PALETTE[idx % PALETTE.length]} />
                      ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name, item) => [`${val} (${item.payload.pct}%)`, name]}
                    contentStyle={{ borderRadius: 12, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => shortLabel(v, 28)} />
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 pr-2">Opción</th>
                  <th className="px-2 py-1.5 text-right">Cant.</th>
                  <th className="py-1.5 pl-2 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((d, idx) => (
                  <tr key={d.name}>
                    <td className="flex items-start gap-2 py-1.5 pr-2 text-slate-700">
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: d.color ?? PALETTE[idx % PALETTE.length] }}
                      />
                      <span>{d.name}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-bold text-ink">{d.count}</td>
                    <td className="py-1.5 pl-2 text-right text-slate-500">{d.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </article>
  );
}

export default function Resultados({ onNavigate }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [mode, setMode] = useState('demo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSlug, setSelectedSlug] = useState(formDefs[0].slug);
  const [dateRange, setDateRange] = useState('all'); // all | 7d | 30d
  const [overviewChart, setOverviewChart] = useState('pie');
  const [searchTerm, setSearchTerm] = useState('');
  const [syncing, setSyncing] = useState(false);

  const cfg = getRuntimeConfig();
  const sheetsReady = isSheetsConfigured(cfg);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchResponses();
      setRows(res.rows);
      setMode(res.mode);
    } catch (err) {
      setError(err?.message ?? 'No se pudieron cargar las respuestas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRows = useMemo(() => {
    if (dateRange === 'all') return rows;
    const days = dateRange === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return rows.filter((r) => !r.created_at || Date.parse(r.created_at) >= cutoff);
  }, [rows, dateRange]);

  const overview = useMemo(() => aggregateOverview(filteredRows), [filteredRows]);
  const formAgg = useMemo(() => aggregateByForm(filteredRows, selectedSlug), [filteredRows, selectedSlug]);

  const searchedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return formAgg.rows;
    return formAgg.rows.filter(
      (r) =>
        String(r.email ?? '').toLowerCase().includes(q) ||
        String(r.dni ?? '').includes(q) ||
        String(r.numero_socio ?? '').includes(q)
    );
  }, [formAgg.rows, searchTerm]);

  const handleSyncSheets = async () => {
    setSyncing(true);
    try {
      const res = await syncPendingToSheets(rows);
      toast?.(
        res.total === 0
          ? 'No hay respuestas pendientes por sincronizar.'
          : `Sincronizadas: ${res.synced}/${res.total}${res.failed ? ` (${res.failed} fallaron)` : ''}`
      );
      await loadData();
    } catch (err) {
      toast?.(err?.message ?? 'Error al sincronizar con Sheets.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHero
        chip={mode === 'supabase' ? 'Conectado a Supabase' : 'Modo Demo Local'}
        title="Resultados de Encuestas y Gráficos"
        aside={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={loadData} disabled={loading} className="btn-ghost !py-2 !text-xs">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Actualizar
            </button>
            {cfg.sheetsUrl && (
              <a href={cfg.sheetsUrl} target="_blank" rel="noreferrer" className="btn-gold !py-2 !text-xs">
                <FileSpreadsheet className="h-4 w-4" /> Abrir Sheets <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        }
      >
        Visualizá cada pregunta en formato de <strong>barras o torta</strong>, descargá los datos en CSV listo para Excel
        o Google Sheets y controlá el estado de sincronización.
      </PageHero>

      {mode === 'demo' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Estás viendo datos locales de prueba (<strong>Modo Demo</strong>). Conectá tu proyecto de Supabase y Google
            Sheets para centralizar todas las respuestas reales.
          </span>
          <button
            type="button"
            onClick={() => onNavigate?.('integraciones')}
            className="btn-gold shrink-0 !px-3 !py-1.5 !text-xs"
          >
            Configurar Supabase &amp; Sheets
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</div>
      )}

      {/* KPIs principales */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card space-y-1 p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-slate-500">
            Total respuestas <Users className="h-4 w-4 text-ink-3" />
          </div>
          <p className="font-display text-3xl font-black text-ink">{overview.total}</p>
          <p className="text-xs text-slate-500">
            {dateRange === 'all' ? 'Histórico completo' : `Últimos ${dateRange === '7d' ? 7 : 30} días`}
          </p>
        </div>

        <div className="card space-y-1 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Socios (Activos + Debe)</div>
          <p className="font-display text-3xl font-black text-ink">
            {(overview.statusDistribution.find((s) => s.id === 'soy_socio')?.count ?? 0) +
              (overview.statusDistribution.find((s) => s.id === 'soy_pero_debo')?.count ?? 0)}
          </p>
          <p className="text-xs text-slate-500">Con N° de socio validado</p>
        </div>

        <div className="card space-y-1 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Ex-Socios + No Socios</div>
          <p className="font-display text-3xl font-black text-ink">
            {(overview.statusDistribution.find((s) => s.id === 'no_soy_pero_fui')?.count ?? 0) +
              (overview.statusDistribution.find((s) => s.id === 'nunca_fui')?.count ?? 0)}
          </p>
          <p className="text-xs text-slate-500">Oportunidad de alta / recupero</p>
        </div>

        <div className="card space-y-1 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">NPS Global</div>
          <p className="font-display text-3xl font-black text-ink">
            {overview.nps ? overview.nps.score : '—'}
          </p>
          <p className="text-xs text-slate-500">
            {overview.nps ? `${overview.nps.total} respuestas NPS (meta > 50)` : 'Sin respuestas NPS aún'}
          </p>
        </div>
      </div>

      {/* Distribución general por categoría */}
      <section className="card space-y-4 p-6">
        <SectionTitle
          icon={PieChartIcon}
          title="Distribución por situación con el club"
          subtitle="Comparativa general entre las 4 categorías del login."
          right={
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label="Filtro de fecha"
                value={dateRange}
                onChange={setDateRange}
                options={[
                  { value: 'all', label: 'Todo' },
                  { value: '7d', label: '7 días' },
                  { value: '30d', label: '30 días' },
                ]}
              />
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setOverviewChart('bar')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    overviewChart === 'bar' ? 'bg-brand-800 text-white' : 'text-slate-600'
                  }`}
                >
                  Barras
                </button>
                <button
                  type="button"
                  onClick={() => setOverviewChart('pie')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    overviewChart === 'pie' ? 'bg-brand-800 text-white' : 'text-slate-600'
                  }`}
                >
                  Torta
                </button>
              </div>
            </div>
          }
        />

        {overview.total === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
            Todavía no hay respuestas registradas. Compartí el enlace{' '}
            <a href="#encuesta" className="font-bold text-ink underline">
              público de encuestas
            </a>{' '}
            para empezar a recolectar datos.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="h-64 w-full lg:col-span-3">
              <ResponsiveContainer width="100%" height="100%">
                {overviewChart === 'bar' ? (
                  <BarChart data={overview.statusDistribution} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                    <XAxis dataKey="shortName" tick={{ fontSize: 12, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val, _n, item) => [`${val} (${item.payload.pct}%)`, 'Respuestas']} />
                    <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                      {overview.statusDistribution.map((s) => (
                        <Cell key={s.id} fill={s.color} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <PieChart>
                    <Pie
                      data={overview.statusDistribution.filter((s) => s.count > 0)}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={90}
                      paddingAngle={2}
                      label={({ pct }) => `${pct}%`}
                    >
                      {overview.statusDistribution
                        .filter((s) => s.count > 0)
                        .map((s) => (
                          <Cell key={s.id} fill={s.color} />
                        ))}
                    </Pie>
                    <Tooltip formatter={(val, name, item) => [`${val} (${item.payload.pct}%)`, name]} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>
            <div className="grid gap-3 self-center lg:col-span-2">
              {overview.statusDistribution.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                >
                  <span className="flex items-center gap-2.5 font-semibold text-slate-700">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                  <span className="font-display font-black text-ink">
                    {s.count} <span className="text-xs font-semibold text-slate-500">({s.pct}%)</span>
                  </span>
                </div>
              ))}
              {sheetsReady && (
                <div className="flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50 px-4 py-2.5 text-xs text-ink-2">
                  <span>
                    Sheets: <strong>{overview.synced}</strong> sincronizadas · <strong>{overview.pending}</strong>{' '}
                    pendientes
                  </span>
                  {overview.pending > 0 && (
                    <button
                      type="button"
                      onClick={handleSyncSheets}
                      disabled={syncing}
                      className="inline-flex items-center gap-1 font-bold underline"
                    >
                      {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Sincronizar
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Selector de formulario + exportaciones */}
      <section className="space-y-5">
        <div className="card flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <Segmented
            label="Seleccionar encuesta"
            value={selectedSlug}
            onChange={setSelectedSlug}
            options={formDefs.map((f) => ({
              value: f.slug,
              label: `${f.n}. ${f.shortName} (${filteredRows.filter((r) => r.form_slug === f.slug).length})`,
            }))}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadSummaryCsv(filteredRows, selectedSlug)}
              disabled={formAgg.total === 0}
              className="btn-primary !py-2 !text-xs disabled:opacity-50"
            >
              <Download className="h-4 w-4 text-gold-400" /> CSV Resumen (Gráficos)
            </button>
            <button
              type="button"
              onClick={() => downloadResponsesCsv(filteredRows, selectedSlug)}
              disabled={formAgg.total === 0}
              className="btn-soft !py-2 !text-xs disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" /> CSV Respuestas
            </button>
          </div>
        </div>

        {/* Gráficos por pregunta */}
        <div className="space-y-4">
          {formAgg.questions
            .filter((q) => q.type !== 'text')
            .map((q) => (
              <ChartCard key={q.key} question={q} defaultChart={q.type === 'multi' ? 'bar' : 'pie'} />
            ))}
        </div>

        {/* Respuestas abiertas */}
        {formAgg.questions.some((q) => q.type === 'text') && (
          <section className="card space-y-4 p-6">
            <SectionTitle
              icon={MessageSquareText}
              title="Respuestas abiertas (texto libre)"
              subtitle={`Comentarios de los encuestados en ${formAgg.form.shortName}.`}
            />
            <div className="grid gap-4 md:grid-cols-2">
              {formAgg.questions
                .filter((q) => q.type === 'text')
                .map((q) => (
                  <div key={q.key} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <h4 className="text-xs font-bold text-ink">
                      P{q.index + 1}: {q.title} ({q.totalResponses})
                    </h4>
                    {q.items.length === 0 ? (
                      <p className="text-xs italic text-slate-500">Sin comentarios todavía.</p>
                    ) : (
                      <ul className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
                        {q.items.map((it, idx) => (
                          <li key={idx} className="rounded-lg border border-slate-200 bg-surface p-2.5 text-slate-700">
                            <p>{it.text}</p>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {it.member_status} · DNI {it.dni}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Tabla de respuestas individuales */}
        <section className="card space-y-4 p-6">
          <SectionTitle
            icon={Users}
            title={`Registro de respuestas (${searchedRows.length})`}
            subtitle="Verificá DNI, N° de socio y sincronización con Google Sheets."
            right={
              <label className="relative block w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar DNI, email o socio…"
                  className="form-input !mt-0 pl-9"
                />
              </label>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="px-3 py-2">Categoría</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">DNI</th>
                  <th className="px-3 py-2">N° Socio</th>
                  <th className="px-3 py-2 text-center">NPS</th>
                  <th className="py-2 pl-3 text-right">Sheets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {searchedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No hay respuestas que coincidan con la búsqueda.
                    </td>
                  </tr>
                ) : (
                  searchedRows.map((r, i) => (
                    <tr key={r.id ?? `${r.dni}-${i}`} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-slate-500">
                        {r.created_at ? new Date(r.created_at).toLocaleString('es-AR') : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-ink">
                        {memberStatusById(r.member_status)?.shortLabel ?? r.member_status}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{r.email}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">{r.dni}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">{r.numero_socio || '—'}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-ink">
                        {r.nps_score !== null && r.nps_score !== undefined ? r.nps_score : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        {r.synced_to_sheets ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 font-bold text-ink-2">
                            <CheckCircle2 className="h-3 w-3" /> OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                            <Clock className="h-3 w-3" /> Pend.
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </div>
  );
}
