import { forms as formDefs } from '../data/forms.js';
import { MEMBER_STATUSES, memberStatusById } from './surveysApi.js';

const stripBold = (t) => (typeof t === 'string' ? t : t?.title ?? '').replace(/\*\*/g, '');

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerCsvDownload(filename, rows) {
  const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function getFormDef(slug) {
  return formDefs.find((f) => f.slug === slug) ?? formDefs[0];
}

/**
 * Resume métricas generales y distribución por pregunta para armar gráficos de barras / torta.
 */
export function aggregateOverview(responses) {
  const total = responses.length;
  const synced = responses.filter((r) => r.synced_to_sheets).length;

  const statusDistribution = MEMBER_STATUSES.map((s) => {
    const count = responses.filter((r) => r.member_status === s.id).length;
    return {
      id: s.id,
      name: s.label,
      shortName: s.shortLabel,
      count,
      pct: total ? Math.round((count / total) * 100) : 0,
      color: s.color,
    };
  });

  const npsRows = responses.filter((r) => r.nps_score !== null && r.nps_score !== undefined);
  let nps = null;
  if (npsRows.length > 0) {
    const promoters = npsRows.filter((r) => Number(r.nps_score) >= 9).length;
    const passives = npsRows.filter((r) => Number(r.nps_score) >= 7 && Number(r.nps_score) <= 8).length;
    const detractors = npsRows.filter((r) => Number(r.nps_score) <= 6).length;
    const score = Math.round(((promoters - detractors) / npsRows.length) * 100);
    nps = { total: npsRows.length, promoters, passives, detractors, score };
  }

  return { total, synced, pending: total - synced, statusDistribution, nps };
}

export function aggregateByForm(responses, formSlug) {
  const form = getFormDef(formSlug);
  const rows = responses.filter((r) => r.form_slug === formSlug);
  const total = rows.length;

  const questions = form.questions.map((q, idx) => {
    const key = `q${idx + 1}`;
    const title = stripBold(q.q);

    if (q.type === 'text') {
      const items = rows
        .map((r) => {
          const val = r.answers?.[key];
          const text = typeof val === 'string' ? val.trim() : '';
          if (!text) return null;
          return {
            text,
            created_at: r.created_at,
            email: r.email,
            dni: r.dni,
            member_status: memberStatusById(r.member_status)?.label ?? r.member_status,
          };
        })
        .filter(Boolean);
      return { index: idx, key, title, type: 'text', totalResponses: items.length, items };
    }

    if (q.type === 'nps') {
      const counts = Array.from({ length: 11 }, (_, n) => ({ name: String(n), count: 0, pct: 0 }));
      let answered = 0;
      let promoters = 0;
      let passives = 0;
      let detractors = 0;

      rows.forEach((r) => {
        const val = r.answers?.[key] ?? r.nps_score;
        if (val === null || val === undefined || val === '') return;
        const n = Number(val);
        if (n >= 0 && n <= 10) {
          counts[n].count += 1;
          answered += 1;
          if (n >= 9) promoters += 1;
          else if (n >= 7) passives += 1;
          else detractors += 1;
        }
      });

      counts.forEach((c) => {
        c.pct = answered ? Math.round((c.count / answered) * 100) : 0;
      });

      const npsSegments = [
        { name: 'Promotores (9-10)', count: promoters, pct: answered ? Math.round((promoters / answered) * 100) : 0, color: '#15803d' },
        { name: 'Pasivos (7-8)', count: passives, pct: answered ? Math.round((passives / answered) * 100) : 0, color: '#eab308' },
        { name: 'Detractores (0-6)', count: detractors, pct: answered ? Math.round((detractors / answered) * 100) : 0, color: '#dc2626' },
      ];

      const score = answered ? Math.round(((promoters - detractors) / answered) * 100) : null;
      return { index: idx, key, title, type: 'nps', totalResponses: answered, data: counts, npsSegments, score };
    }

    // single, multi, offer
    const optionLabels = (q.options ?? []).map((o) => stripBold(o));
    const counts = optionLabels.map((name) => ({ name, count: 0, pct: 0 }));
    let answered = 0;

    rows.forEach((r) => {
      const val = r.answers?.[key];
      if (q.type === 'multi') {
        if (Array.isArray(val) && val.length > 0) {
          answered += 1;
          val.forEach((k) => {
            if (counts[k]) counts[k].count += 1;
          });
        }
      } else if (val !== null && val !== undefined && counts[val]) {
        answered += 1;
        counts[val].count += 1;
      }
    });

    counts.forEach((c) => {
      c.pct = answered ? Math.round((c.count / answered) * 100) : 0;
    });

    return {
      index: idx,
      key,
      title,
      type: q.type,
      totalResponses: answered,
      data: counts,
    };
  });

  return { form, total, rows, questions };
}

export function downloadResponsesCsv(responses, formSlug) {
  const form = getFormDef(formSlug);
  const rows = responses.filter((r) => r.form_slug === formSlug);

  const header = [
    'Fecha',
    'Categoría',
    'Email',
    'DNI',
    'N° Socio',
    'NPS',
    'Consentimiento',
    'Sincronizado Sheets',
    ...form.fields.map((f) => f.label),
    ...form.questions.map((q, i) => `P${i + 1}: ${stripBold(q.q)}`),
  ];

  const dataRows = rows.map((r) => {
    const dateStr = r.created_at ? new Date(r.created_at).toLocaleString('es-AR') : '';
    const statusLabel = memberStatusById(r.member_status)?.label ?? r.member_status;
    const readableMap = new Map(
      Array.isArray(r.answers_readable) ? r.answers_readable.map((it) => [it.index, it.answer]) : []
    );

    return [
      dateStr,
      statusLabel,
      r.email ?? '',
      r.dni ?? '',
      r.numero_socio ?? '',
      r.nps_score ?? '',
      r.consent ?? '',
      r.synced_to_sheets ? 'Sí' : 'No',
      ...form.fields.map((f) => r.fields?.[f.label] ?? ''),
      ...form.questions.map((_q, idx) => readableMap.get(idx) ?? ''),
    ];
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`aldosivi-respuestas-${form.slug}-${dateTag}.csv`, [header, ...dataRows]);
}

export function downloadSummaryCsv(responses, formSlug) {
  const agg = aggregateByForm(responses, formSlug);
  const rows = [['Encuesta', 'Pregunta', 'Opción', 'Cantidad', 'Porcentaje (%)']];

  agg.questions.forEach((q) => {
    if (q.type === 'text') return;
    if (q.type === 'nps') {
      q.npsSegments.forEach((s) => rows.push([agg.form.shortName, `${q.title} (Segmento)`, s.name, s.count, s.pct]));
      q.data.forEach((d) => rows.push([agg.form.shortName, `${q.title} (Puntaje)`, d.name, d.count, d.pct]));
      return;
    }
    q.data.forEach((d) => rows.push([agg.form.shortName, q.title, d.name, d.count, d.pct]));
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`aldosivi-resumen-graficos-${agg.form.slug}-${dateTag}.csv`, rows);
}
