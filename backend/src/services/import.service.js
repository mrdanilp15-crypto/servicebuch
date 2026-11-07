// Import von Ausgaben-/Service-Listen aus Excel (.xlsx) oder CSV.
//
// Erwartet eine Tabelle mit Kopfzeile, z.B. "Was gekauft? | Wie viel bezahlt? | Datum".
// Die Spalten werden an den Überschriften erkannt (erste passende Spalte von
// links), alles andere in der Tabelle (z.B. daneben stehende Ratenpläne)
// wird ignoriert. Zeilen ohne Bezeichnung werden übersprungen; unvollständige
// Zeilen (Datum/Betrag fehlt) bleiben in der Vorschau sichtbar, damit man sie
// dort ergänzen kann.
const { default: readXlsxFile } = require('read-excel-file/node');

const HEADER_PATTERNS = {
  type: /was|gekauft|artikel|beschreibung|bezeichnung|titel|arbeit|leistung|text/i,
  cost: /bezahlt|betrag|preis|kosten|summe|euro|€|ausgabe/i,
  date: /datum|wann|date|tag/i,
  mileage: /km|kilometer|tacho/i,
  workshop: /werkstatt|händler|haendler|laden|shop|bei wem/i,
  notes: /notiz|bemerkung|kommentar|info/i,
};

const PLACEHOLDER = /^spalte\s*\d+$/i;
const MAX_ROWS = 1000;

function iso(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function parseDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return iso(value);
  const s = String(value).trim();
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return iso(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return iso(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return null; // z.B. "?" oder Freitext
}

function parseMoney(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  // "12,50 €", "1.234,56", "12.5"
  let s = String(value).replace(/[€\s]/g, '');
  if (/,/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

function parseInteger(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/[.\s]|km/gi, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

// Einfacher CSV-Parser (Komma oder Semikolon, Anführungszeichen).
function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => (c === '' ? null : c)));
}

async function readRows(buffer, filename) {
  if (/\.csv$/i.test(filename) || /\.txt$/i.test(filename)) return parseCsv(buffer.toString('utf8'));
  return readXlsxFile(buffer);
}

function detectColumns(headerRow) {
  const map = {};
  headerRow.forEach((cell, idx) => {
    if (cell == null) return;
    const text = String(cell);
    for (const [key, re] of Object.entries(HEADER_PATTERNS)) {
      // Pro Feld zählt die erste (am weitesten links stehende) passende Spalte,
      // jede Spalte wird nur einem Feld zugeordnet.
      if (map[key] === undefined && !Object.values(map).includes(idx) && re.test(text)) {
        map[key] = idx;
        break;
      }
    }
  });
  return map;
}

// Liest die Datei und liefert Zeilen für die Vorschau.
async function previewImport(buffer, filename, existing = []) {
  const all = await readRows(buffer, filename);
  if (!all.length) return { columns: {}, rows: [], skipped: 0 };

  // Kopfzeile = erste Zeile, in der Bezeichnungs- UND Betrags-Spalte erkannt werden.
  let headerIdx = all.findIndex((r) => {
    const m = detectColumns(r);
    return m.type !== undefined && m.cost !== undefined;
  });
  if (headerIdx < 0) {
    const err = new Error(
      'Die Spalten wurden nicht erkannt. Die Tabelle braucht eine Kopfzeile mit z. B. „Was gekauft?“ und „Wie viel bezahlt?“ (optional „Datum“).'
    );
    err.status = 400;
    throw err;
  }
  const cols = detectColumns(all[headerIdx]);

  const seen = new Set(
    existing.map((s) => `${iso(s.date)}|${String(s.type).trim().toLowerCase()}|${Math.round((s.cost || 0) * 100)}`)
  );
  const rows = [];
  let skipped = 0;
  for (let i = headerIdx + 1; i < all.length && rows.length < MAX_ROWS; i += 1) {
    const r = all[i];
    const typeRaw = r[cols.type];
    const type = typeRaw == null ? '' : String(typeRaw).trim();
    if (!type) {
      skipped += 1; // leere Zeile / nur Werte in anderen Spalten
      continue;
    }
    const issues = [];
    if (PLACEHOLDER.test(type)) issues.push('Platzhalter-Zeile');
    const cost = parseMoney(r[cols.cost]);
    if (cost == null) issues.push('Betrag fehlt');
    const date = cols.date !== undefined ? parseDate(r[cols.date]) : null;
    if (!date) issues.push('Datum fehlt');

    const row = {
      row: i + 1, // Zeilennummer wie in Excel
      type: type.slice(0, 100),
      cost,
      date,
      mileage: cols.mileage !== undefined ? parseInteger(r[cols.mileage]) : null,
      workshop: cols.workshop !== undefined && r[cols.workshop] != null ? String(r[cols.workshop]).trim() : '',
      notes: cols.notes !== undefined && r[cols.notes] != null ? String(r[cols.notes]).trim() : '',
      issues,
      duplicate: false,
    };
    if (date && cost != null && seen.has(`${date}|${type.toLowerCase()}|${Math.round(cost * 100)}`)) {
      row.duplicate = true;
      row.issues.push('Bereits vorhanden');
    }
    rows.push(row);
  }
  return { columns: cols, rows, skipped, headers: all[headerIdx].map((h) => (h == null ? null : String(h))) };
}

module.exports = { previewImport, parseDate, parseMoney, MAX_ROWS };
