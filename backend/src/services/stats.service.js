// Auswertungen über Service-Einträge: Kosten, Kategorien, Jahre, Kosten pro 100 km.
// Rein rechnerisch (kein Datenbankzugriff), damit es sich gut testen lässt.

// Kategorie aus der frei eingegebenen Service-Art. Reihenfolge ist wichtig:
// das erste passende Muster gewinnt.
const CATEGORY_RULES = [
  ['TÜV / HU', /t(ü|ue)v|hauptunters|(^|[^a-zäöüß])hu([^a-zäöüß]|$)|abgasunters/i],
  ['Bremsen', /brems/i],
  ['Reifen & Fahrwerk', /reifen|r(ä|ae)der|felge|achs|spur|koppelstange|sto(ß|ss)d(ä|ae)mpf|fahrwerk|radlager|lager|antriebswelle|querlenker|federn/i],
  ['Wartung & Verschleiß', /(ö|oe)l|inspektion|wartung|filter|service|kerze|keilriemen|zahnriemen|riemen|fl(ü|ue)ssigkeit|k(ü|ue)hlmittel/i],
  ['Elektrik', /lichtmaschine|batterie|licht|sensor|ventil|kabel|elektr|lautsprecher|schalter|stellmotor|sicherung|anlasser|zündung|steuerger/i],
  ['Motor & Antrieb', /motor|kupplung|auspuff|katalysator|turbo|luftmasse|kraftstoff|dichtung|getriebe|einspritz|abgas|n75/i],
  ['Karosserie & Innenraum', /scheibe|lack|blech|t(ü|ue)r|matte|polster|armlehne|d(ä|ae)mmung|unterboden|karosserie|spiegel|sitz|rost|holz|pinsel|kleber/i],
];

function categoryOf(type) {
  const hit = CATEGORY_RULES.find(([, re]) => re.test(String(type)));
  return hit ? hit[0] : 'Sonstiges';
}

const round2 = (n) => Math.round(n * 100) / 100;

function partsCostOf(entry) {
  const sum = (entry.parts || []).reduce((s, p) => s + (p.price || 0) * (p.quantity || 1), 0);
  // Teile können nie mehr kosten als der gesamte Eintrag (falls dort ein niedrigerer Betrag steht).
  return entry.cost > 0 ? Math.min(sum, entry.cost) : sum;
}

// entries: Service-Einträge (mit parts), mileage: Kilometer-Verlauf (date, mileage, source)
function summarize(entries, mileage = []) {
  const total = entries.reduce((s, e) => s + (e.cost || 0), 0);
  const parts = entries.reduce((s, e) => s + partsCostOf(e), 0);

  const byCategory = new Map();
  const byYear = new Map();
  for (const e of entries) {
    const cat = categoryOf(e.type);
    byCategory.set(cat, (byCategory.get(cat) || 0) + (e.cost || 0));
    const year = new Date(e.date).getUTCFullYear();
    byYear.set(year, (byYear.get(year) || 0) + (e.cost || 0));
  }

  // Gefahrene Strecke aus dem Verlauf (ohne den oft nur geschätzten Startwert).
  const km = mileage.filter((m) => m.source !== 'INITIAL' && m.mileage > 0).map((m) => m.mileage);
  const kmSpan = km.length >= 2 ? Math.max(...km) - Math.min(...km) : 0;

  const dates = entries.map((e) => new Date(e.date).getTime()).sort((a, b) => a - b);
  const months = dates.length ? Math.max(1, Math.round((dates[dates.length - 1] - dates[0]) / (30.44 * 86400000)) + 1) : 0;

  return {
    count: entries.length,
    total: round2(total),
    partsCost: round2(parts),
    otherCost: round2(total - parts),
    laborHours: round2(entries.reduce((s, e) => s + (e.laborHours || 0), 0)),
    perMonth: months ? round2(total / months) : 0,
    kmSpan,
    // Nur sinnvoll, wenn überhaupt eine nennenswerte Strecke belegt ist.
    per100km: kmSpan >= 100 ? round2((total / kmSpan) * 100) : null,
    byCategory: [...byCategory.entries()].map(([name, cost]) => ({ name, cost: round2(cost) })).sort((a, b) => b.cost - a.cost),
    byYear: [...byYear.entries()].map(([year, cost]) => ({ year, cost: round2(cost) })).sort((a, b) => a.year - b.year),
    // Alle Einträge (neueste zuerst) - für das Aufklappen einer Kategorie in der Auswertung.
    entries: [...entries]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .map((e) => ({ id: e.id, vehicleId: e.vehicleId, type: e.type, category: categoryOf(e.type), date: e.date, cost: round2(e.cost || 0) })),
    top: [...entries]
      .sort((a, b) => (b.cost || 0) - (a.cost || 0))
      .slice(0, 5)
      .map((e) => ({ id: e.id, vehicleId: e.vehicleId, type: e.type, date: e.date, cost: round2(e.cost || 0) })),
  };
}

// CSV für Excel/Steuer: Semikolon, Dezimalkomma, UTF-8 mit BOM. Zellen, die mit
// = + - @ beginnen, werden entschärft (Schutz vor Formel-Einschleusung in Excel).
function toCsv(rows) {
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = (n) => (n == null ? '' : round2(n).toFixed(2).replace('.', ','));
  const date = (d) => {
    const x = new Date(d);
    return `${String(x.getUTCDate()).padStart(2, '0')}.${String(x.getUTCMonth() + 1).padStart(2, '0')}.${x.getUTCFullYear()}`;
  };
  const head = ['Datum', 'Fahrzeug', 'Kennzeichen', 'Art', 'Kategorie', 'Kilometerstand', 'Werkstatt', 'Kosten (EUR)', 'davon Teile (EUR)', 'Arbeitszeit (Std)', 'Notizen'];
  const lines = rows.map((r) =>
    [
      date(r.date),
      r.vehicle,
      r.plate,
      r.type,
      categoryOf(r.type),
      r.mileage > 0 ? r.mileage : '',
      r.workshop || '',
      num(r.cost || 0),
      num(partsCostOf(r)),
      r.laborHours != null ? num(r.laborHours) : '',
      (r.notes || '').replace(/\s+/g, ' '),
    ]
      .map(cell)
      .join(';')
  );
  return `\uFEFF${[head.join(';'), ...lines].join('\r\n')}\r\n`;
}

module.exports = { categoryOf, summarize, toCsv, partsCostOf };
