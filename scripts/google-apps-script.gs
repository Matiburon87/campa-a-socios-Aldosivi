/**
 * Club Atlético Aldosivi — Sincronización de Encuestas hacia Google Sheets
 *
 * INSTRUCCIONES:
 * 1. Creá una planilla nueva en Google Sheets.
 * 2. Menú Extensiones → Apps Script.
 * 3. Borrá el contenido inicial, pegá TODO este código y guardá.
 * 4. Hacé clic en "Implementar" → "Nueva implementación".
 * 5. Tipo: "Aplicación web".
 *    - Ejecutar como: "Yo"
 *    - Quién tiene acceso: "Cualquier persona"
 * 6. Autorizá los permisos y copiá la URL de la aplicación web (/exec).
 * 7. Pegá esa URL en el panel Admin → Datos & BD → Supabase & Sheets.
 */

var SUMMARY_SHEET = '0_Resumen_General';

var FORM_SHEETS = {
  'socios-activos': '1_Socios_Activos',
  'leads-potenciales': '2_Leads_No_Socios',
  'ex-socios': '3_Ex_Socios',
  'deudores-regularizacion': '4_Deudores',
};

var STATUS_LABELS = {
  soy_socio: 'Soy socio',
  no_soy_pero_fui: 'No soy pero fui',
  soy_pero_debo: 'Soy pero debo',
  nunca_fui: 'Nunca fui socio',
};

var SUMMARY_HEADERS = [
  'Fecha',
  'Categoría',
  'Encuesta',
  'Email',
  'DNI',
  'N° Socio',
  'Nombre',
  'WhatsApp',
  'NPS',
  'Consentimiento',
];

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

function dniExists(sheet, dni) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var values = sheet.getRange(2, 5, lastRow - 1, 1).getValues();
  var target = String(dni || '').replace(/\D/g, '');
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).replace(/\D/g, '') === target) {
      return true;
    }
  }
  return false;
}

function doGet() {
  return jsonOut({
    ok: true,
    service: 'Aldosivi Encuestas Sheets Webhook',
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    // Ping de prueba desde el Panel Admin
    if (data && data.action === 'ping') {
      return jsonOut({ ok: true, pong: true });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var summarySheet = getOrCreateSheet(ss, SUMMARY_SHEET, SUMMARY_HEADERS);

    var dni = String(data.dni || '').replace(/\D/g, '');
    if (!dni) {
      return jsonOut({ ok: false, error: 'DNI faltante' });
    }

    // Evitar duplicados también en Google Sheets
    if (dniExists(summarySheet, dni)) {
      return jsonOut({ ok: true, duplicate: true });
    }

    var createdAt = data.created_at ? new Date(data.created_at) : new Date();
    var statusLabel = STATUS_LABELS[data.member_status] || data.member_status || '';
    var formSlug = data.form_slug || 'desconocido';
    var fields = data.fields || {};
    var nombre = fields['Nombre y apellido'] || fields['Nombre'] || fields['Nombre del socio'] || '';
    var whatsapp = fields['Teléfono WhatsApp'] || fields['WhatsApp de contacto'] || fields['WhatsApp'] || '';
    var nps = data.nps_score === null || data.nps_score === undefined ? '' : data.nps_score;

    // 1. Insertar en Resumen General
    summarySheet.appendRow([
      createdAt,
      statusLabel,
      formSlug,
      data.email || '',
      dni,
      data.numero_socio || '',
      nombre,
      whatsapp,
      nps,
      data.consent || '',
    ]);

    // 2. Insertar en la hoja específica de la encuesta con columnas legibles
    var sheetName = FORM_SHEETS[formSlug] || 'Otros';
    var readable = Array.isArray(data.answers_readable) ? data.answers_readable : [];
    var baseHeaders = ['Fecha', 'Categoría', 'Email', 'DNI', 'N° Socio', 'Nombre', 'WhatsApp', 'NPS', 'Consentimiento'];
    var qHeaders = readable.map(function (item, idx) {
      return 'P' + (idx + 1) + ': ' + String(item.question || '').replace(/\s+/g, ' ').trim();
    });
    var fullHeaders = baseHeaders.concat(qHeaders);

    var formSheet = getOrCreateSheet(ss, sheetName, fullHeaders);
    // Si la hoja ya existía con menos columnas, sincronizar encabezados
    if (formSheet.getLastColumn() < fullHeaders.length) {
      formSheet.getRange(1, 1, 1, fullHeaders.length).setValues([fullHeaders]);
      formSheet.getRange(1, 1, 1, fullHeaders.length).setFontWeight('bold');
    }

    var baseValues = [
      createdAt,
      statusLabel,
      data.email || '',
      dni,
      data.numero_socio || '',
      nombre,
      whatsapp,
      nps,
      data.consent || '',
    ];
    var qValues = readable.map(function (item) {
      return item.answer || '';
    });

    formSheet.appendRow(baseValues.concat(qValues));

    return jsonOut({ ok: true, sheet: sheetName });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}
