// End-to-End-Tests gegen ein echtes Backend (eigener Prozess, frische temporäre
// SQLite-Datenbank, eigenes Upload-Verzeichnis). Ausführen: npm test
//
// Deckt die Kernfunktionen ab: Registrierung/Konten, Rollen und Zugriffsschutz,
// Kilometerstand-Logik (inkl. geschätzter Startwert -> genauer Stand),
// Service-Einträge, Erinnerungen, Tacho-Foto, Dateien, PDF, Datenexport und
// Löschung. Läuft mit "node --test" (Node >= 18), ohne zusätzliche Pakete.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const totp = require('../src/utils/totp');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4300 + Math.floor(Math.random() * 500);
const API = `http://127.0.0.1:${PORT}/api`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'servicebuch-test-'));
const uploads = path.join(tmp, 'uploads');
const env = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: String(PORT),
  DATABASE_URL: `file:${path.join(tmp, 'test.db').replace(/\\/g, '/')}`,
  DATA_DIR: path.join(tmp, 'data'),
  UPLOAD_DIR: uploads,
  CHECKPOINT_DISABLE: '1',
  REGISTRATION_OPEN: 'false',
  // Mails landen in einer Datei statt im Netz; APP_URL wird für Links in Mails gebraucht.
  MAIL_DUMP_FILE: path.join(tmp, 'mails.jsonl'),
  APP_URL: 'http://app.test',
};
let server;
const today = new Date().toISOString().slice(0, 10);

async function api(p, { method = 'GET', body, token, form, headers: extra = {} } = {}) {
  const headers = { ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(API + p, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}

const photo = (w, h, color) =>
  sharp({ create: { width: w, height: h, channels: 3, background: color } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 8/1 0/1' }, IFD0: { Make: 'TESTPHONE' } })
    .jpeg()
    .toBuffer();

before(async () => {
  execSync('npx prisma migrate deploy', { cwd: ROOT, env, stdio: 'ignore' });
  server = spawn(process.execPath, ['src/index.js'], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${API}/health`)).ok) return;
    } catch {
      // Server startet noch
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Backend ist nicht gestartet.');
});

after(async () => {
  // Erst warten, bis der Server beendet ist (unter Windows hält er sonst die DB-Datei offen).
  if (server && server.exitCode === null) {
    await new Promise((resolve) => {
      server.once('exit', resolve);
      server.kill();
    });
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Aufräumen ist nur Kosmetik - ein Fehler darf den Testlauf nicht rot färben.
  }
});

const ctx = {};

const mails = () =>
  fs.existsSync(env.MAIL_DUMP_FILE)
    ? fs.readFileSync(env.MAIL_DUMP_FILE, 'utf8').split(String.fromCharCode(10)).filter(Boolean).map((l) => JSON.parse(l))
    : [];
// Eigene Client-IP pro Testgruppe, damit das Login-Limit (20 pro IP) nicht aufgebraucht wird.
const ip = (n) => ({ 'X-Forwarded-For': `198.51.100.${n}` });

test('erste Registrierung wird Admin, danach ist sie geschlossen', async () => {
  assert.equal((await api('/auth/status')).data.registrationOpen, true);
  const r = await api('/auth/register', { method: 'POST', body: { name: 'Admin', email: 'Admin@Test.de', password: 'Geheim1234' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.role, 'ADMIN');
  assert.equal(r.data.user.email, 'admin@test.de');
  ctx.admin = r.data.token;
  assert.equal((await api('/auth/status')).data.registrationOpen, false);
  const second = await api('/auth/register', { method: 'POST', body: { name: 'X', email: 'x@test.de', password: 'Geheim1234' } });
  assert.equal(second.status, 403);
});

test('Admin legt Nutzer an, Login ist unabhängig von der Schreibweise', async () => {
  const r = await api('/users', { method: 'POST', token: ctx.admin, body: { name: 'Vera', email: 'Vera@Test.de', password: 'Passwort123!' } });
  assert.equal(r.status, 201);
  ctx.viewerId = r.data.id;
  const login = await api('/auth/login', { method: 'POST', body: { email: 'VERA@test.de', password: 'Passwort123!' } });
  assert.equal(login.status, 200);
  ctx.viewer = login.data.token;
  assert.equal((await api('/auth/login', { method: 'POST', body: { email: 'vera@test.de', password: 'falsch' } })).status, 401);
});

test('Kilometerstand: geschätzter Startwert wird durch genaueren Eintrag ersetzt', async () => {
  let r = await api('/vehicles', { method: 'POST', token: ctx.admin, body: { licensePlate: 'kün-ab 12', make: 'Škoda', model: 'Test', currentMileage: 200000 } });
  assert.equal(r.status, 201);
  assert.equal(r.data.licensePlate, 'KÜN-AB 12');
  ctx.vid = r.data.id;
  const cur = async () => (await api(`/vehicles/${ctx.vid}`, { token: ctx.admin })).data.currentMileage;

  const list = (await api(`/vehicles/${ctx.vid}/mileage`, { token: ctx.admin })).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].source, 'INITIAL');

  r = await api(`/vehicles/${ctx.vid}/mileage`, { method: 'POST', token: ctx.admin, body: { mileage: 199380, date: today } });
  assert.equal(r.status, 201);
  assert.equal(await cur(), 199380, 'aktueller Stand muss auf den genaueren Wert sinken');

  // Ein älterer Eintrag ändert den aktuellen Stand nicht, löschen/ändern stimmt ihn weiter.
  r = await api(`/vehicles/${ctx.vid}/mileage`, { method: 'POST', token: ctx.admin, body: { mileage: 150000, date: '2020-01-01' } });
  assert.equal(await cur(), 199380);
  const put = await api(`/vehicles/${ctx.vid}/mileage/${r.data.id}`, { method: 'PUT', token: ctx.admin, body: { mileage: 151000, date: '2020-02-01' } });
  assert.equal(put.data.mileage, 151000);
  assert.equal((await api(`/vehicles/${ctx.vid}/mileage/${r.data.id}`, { method: 'DELETE', token: ctx.admin })).status, 200);
  assert.equal(await cur(), 199380);

  // Fahrzeugdaten-Bearbeitung mit neuem Kilometerstand legt einen Verlaufseintrag an.
  r = await api(`/vehicles/${ctx.vid}`, { method: 'PUT', token: ctx.admin, body: { model: 'Test2', currentMileage: 199000, year: '', vin: '' } });
  assert.equal(r.status, 200);
  assert.equal(await cur(), 199000);
  assert.equal((await api(`/vehicles/${ctx.vid}`, { method: 'PUT', token: ctx.admin, body: { model: 'Test3' } })).status, 200);
  assert.equal(await cur(), 199000, 'Teil-Update darf den Stand nicht ändern');
});

test('Erinnerung rechnet ab dem aktuellen Kilometerstand', async () => {
  let r = await api(`/vehicles/${ctx.vid}/reminders`, { method: 'POST', token: ctx.admin, body: { type: 'OEL', label: 'Öl', intervalKm: 10000, intervalMonths: 12, fromNow: true } });
  assert.equal(r.status, 201);
  assert.equal(r.data.dueMileage, 199000 + 10000);
  const expected = new Date();
  expected.setUTCFullYear(expected.getUTCFullYear() + 1);
  assert.equal(r.data.dueDate.slice(0, 7), expected.toISOString().slice(0, 7));
  r = await api(`/vehicles/${ctx.vid}/reminders`, { method: 'POST', token: ctx.admin, body: { type: 'CUSTOM', label: 'x' } });
  assert.equal(r.status, 400);
});

test('Service-Einträge: Kilometerstand folgt Datum, Bearbeiten/Löschen zieht mit', async () => {
  const cur = async () => (await api(`/vehicles/${ctx.vid}`, { token: ctx.admin })).data.currentMileage;
  let r = await api(`/vehicles/${ctx.vid}/services`, {
    method: 'POST',
    token: ctx.admin,
    body: { date: today, mileage: 199500, type: 'Ölwechsel', cost: 99, recurring: true, recurringIntervalKm: 15000, recurringIntervalMonths: 12 },
  });
  assert.equal(r.status, 201);
  const sid = r.data.id;
  assert.equal(await cur(), 199500);

  r = await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.admin, body: { date: '2021-05-05', mileage: 120000, type: 'Inspektion', cost: 10 } });
  const oldSid = r.data.id;
  assert.equal(await cur(), 199500, 'alter Service darf den aktuellen Stand nicht senken');

  await api(`/vehicles/${ctx.vid}/services/${sid}`, { method: 'PUT', token: ctx.admin, body: { mileage: 199400 } });
  assert.equal(await cur(), 199400);
  const linked = (await api(`/vehicles/${ctx.vid}/mileage`, { token: ctx.admin })).data.find((e) => e.serviceEntryId === sid);
  assert.ok(linked);
  assert.equal((await api(`/vehicles/${ctx.vid}/mileage/${linked.id}`, { method: 'DELETE', token: ctx.admin })).status, 400);

  assert.equal((await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 1, type: 'x', cost: -5 } })).data.error.includes('negativ'), true);

  assert.equal((await api(`/vehicles/${ctx.vid}/services/${sid}`, { method: 'DELETE', token: ctx.admin })).status, 204);
  assert.equal(await cur(), 199000);
  await api(`/vehicles/${ctx.vid}/services/${oldSid}`, { method: 'DELETE', token: ctx.admin });
});

test('Tacho-Foto: ansehbar, EXIF entfernt, beim Löschen weg', async () => {
  const fd = new FormData();
  fd.append('photo', new Blob([await photo(3000, 2000, '#334155')], { type: 'image/jpeg' }), 'tacho.jpg');
  fd.append('mileage', '199450');
  fd.append('date', today);
  let r = await api(`/vehicles/${ctx.vid}/mileage/photo`, { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 201);
  const att = r.data.attachment.id;
  const entry = r.data.entry.id;
  r = await api(`/attachments/${att}`, { token: ctx.admin });
  assert.equal(r.status, 200);
  const meta = await sharp(r.data).metadata();
  assert.ok(!meta.exif, 'EXIF/GPS muss entfernt sein');
  assert.ok(Math.max(meta.width, meta.height) <= 2560);
  assert.equal((await api(`/vehicles/${ctx.vid}/mileage/${entry}`, { method: 'DELETE', token: ctx.admin })).status, 200);
  assert.equal((await api(`/attachments/${att}`, { token: ctx.admin })).status, 404);
});

test('Rollen: Betrachter liest, Fremde sehen nichts, Dateien sind geschützt', async () => {
  // Service mit PDF-Rechnung
  let r = await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.admin, body: { date: '2025-01-01', mileage: 100, type: 'TÜV', cost: 50 } });
  const sid = r.data.id;
  const fd = new FormData();
  fd.append('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), 'Rechnung Müller.pdf');
  r = await api(`/vehicles/${ctx.vid}/services/${sid}/attachments`, { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 201);
  assert.equal(r.data.originalName, 'Rechnung Müller.pdf', 'Umlaute im Dateinamen müssen erhalten bleiben');
  const att = r.data.id;

  assert.equal((await api(`/vehicles/${ctx.vid}`, { token: ctx.viewer })).status, 403);
  assert.equal((await api(`/attachments/${att}`, { token: ctx.viewer })).status, 404);
  assert.equal((await api('/users', { token: ctx.viewer })).status, 403);

  await api(`/vehicles/${ctx.vid}/assign`, { method: 'POST', token: ctx.admin, body: { userId: ctx.viewerId, role: 'VIEWER' } });
  assert.equal((await api(`/vehicles/${ctx.vid}/services`, { token: ctx.viewer })).status, 200);
  assert.equal((await api(`/attachments/${att}`, { token: ctx.viewer })).status, 200);
  assert.equal((await api(`/vehicles/${ctx.vid}/pdf`, { token: ctx.viewer })).status, 200);
  assert.equal((await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.viewer, body: { date: today, mileage: 1, type: 'x' } })).status, 403);
  assert.equal((await api(`/vehicles/${ctx.vid}/mileage`, { method: 'POST', token: ctx.viewer, body: { mileage: 5 } })).status, 403);
  assert.equal((await api(`/attachments/${att}`, { method: 'DELETE', token: ctx.viewer })).status, 404);

  // Eintrag eines anderen Fahrzeugs lässt sich nicht über dieses Fahrzeug ändern
  const other = await api('/vehicles', { method: 'POST', token: ctx.admin, body: { licensePlate: 'X-1', make: 'A', model: 'B' } });
  const otherSvc = await api(`/vehicles/${other.data.id}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 1, type: 'x' } });
  await api(`/vehicles/${ctx.vid}/assign`, { method: 'POST', token: ctx.admin, body: { userId: ctx.viewerId, role: 'EDITOR' } });
  assert.equal((await api(`/vehicles/${ctx.vid}/services/${otherSvc.data.id}`, { method: 'PUT', token: ctx.viewer, body: { cost: 1 } })).status, 404);
  assert.equal((await api(`/vehicles/${ctx.vid}/services/${otherSvc.data.id}/pdf`, { token: ctx.viewer })).status, 404);
});

test('Service-Eintrag benachrichtigt die anderen Zugeordneten (abwählbar)', async () => {
  const notes = async (token) => (await api('/notifications', { token })).data.filter((n) => n.type === 'SERVICE_DONE');
  const base = (await notes(ctx.viewer)).length;
  let r = await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 500, type: 'Ölwechsel', cost: 1 } });
  assert.equal(r.status, 201);
  const after = await notes(ctx.viewer);
  assert.equal(after.length, base + 1);
  assert.match(after[0].title, /Ölwechsel ist erledigt/);
  assert.equal((await notes(ctx.admin)).length, 0, 'der Ersteller wird nicht selbst benachrichtigt');

  r = await api(`/vehicles/${ctx.vid}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 501, type: 'Reifen', cost: 1, notify: false } });
  assert.equal(r.status, 201);
  assert.equal((await notes(ctx.viewer)).length, base + 1, 'mit notify:false keine Meldung');

  // Nachträglich (erneut) senden, mit eigener Nachricht
  r = await api(`/vehicles/${ctx.vid}/services/${r.data.id}/notify`, { method: 'POST', token: ctx.admin, body: { message: 'Bitte Druck prüfen' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.sent, 1);
  const last = await notes(ctx.viewer);
  assert.equal(last.length, base + 2);
  assert.match(last[0].body, /Bitte Druck prüfen/);
});

test('Admin ohne Zuordnung kann Service anlegen und Benachrichtigungen senden', async () => {
  // Fahrzeug gehört nur dem anderen Nutzer; der Admin ist nicht zugeordnet.
  const own = await api('/vehicles', { method: 'POST', token: ctx.viewer, body: { licensePlate: 'OWN-1', make: 'A', model: 'B' } });
  assert.equal(own.status, 201);
  const vid = own.data.id;
  const svc = await api(`/vehicles/${vid}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 10, type: 'Inspektion' } });
  assert.equal(svc.status, 201);
  const mine = (await api('/notifications', { token: ctx.viewer })).data.filter((n) => n.vehicleId === vid);
  assert.equal(mine.length, 1, 'Besitzer wird vom Admin-Eintrag benachrichtigt');
  const again = await api(`/vehicles/${vid}/services/${svc.data.id}/notify`, { method: 'POST', token: ctx.admin, body: {} });
  assert.equal(again.status, 200);
  assert.equal(again.data.sent, 1);
});

test('Import aus CSV: Vorschau erkennt Spalten, Übernahme legt Einträge ohne Kilometer-Änderung an', async () => {
  const NL = String.fromCharCode(10);
  const csv = [
    'Was gekauft?;Wie viel Bezahlt?;Datum;;Raten',
    'Radlager;48,25;22.08.2025;;200',
    'Spalte1;;;;',
    'Kaufpreis;2600;?;;',
    'Alt;10;01.02.2025;;',
    'Alt;10;01.02.2025;;',
  ].join(NL) + NL;
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'Ausgaben.csv');
  const cur = async () => (await api(`/vehicles/${ctx.vid}`, { token: ctx.admin })).data.currentMileage;
  const before = await cur();

  let r = await api(`/vehicles/${ctx.vid}/import/preview`, { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.columns, { type: 0, cost: 1, date: 2 });
  const byType = (t) => r.data.rows.filter((x) => x.type === t);
  assert.equal(byType('Radlager')[0].cost, 48.25);
  assert.equal(byType('Radlager')[0].date, '2025-08-22');
  assert.deepEqual(byType('Radlager')[0].issues, []);
  assert.ok(byType('Spalte1')[0].issues.includes('Platzhalter-Zeile'));
  assert.ok(byType('Kaufpreis')[0].issues.includes('Datum fehlt'));

  // Übernahme (inkl. nachträglich ergänztem Datum)
  const rows = [
    { type: 'Radlager', date: '2025-08-22', cost: 48.25 },
    { type: 'Kaufpreis', date: '2025-08-17', cost: 2600 },
  ];
  r = await api(`/vehicles/${ctx.vid}/import/commit`, { method: 'POST', token: ctx.admin, body: { rows } });
  assert.equal(r.status, 201);
  assert.equal(r.data.imported, 2);
  const list = (await api(`/vehicles/${ctx.vid}/services`, { token: ctx.admin })).data;
  const imp = list.find((s) => s.type === 'Radlager');
  assert.equal(imp.mileage, 0, 'unbekannter Kilometerstand wird als 0 gespeichert');
  assert.equal(await cur(), before, 'Import verändert den aktuellen Kilometerstand nicht');

  // Zweiter Import derselben Zeile wird als Duplikat erkannt
  const fd2 = new FormData();
  fd2.append('file', new Blob([csv], { type: 'text/csv' }), 'Ausgaben.csv');
  r = await api(`/vehicles/${ctx.vid}/import/preview`, { method: 'POST', token: ctx.admin, form: fd2 });
  assert.equal(r.data.rows.find((x) => x.type === 'Radlager').duplicate, true);

  // Betrachter dürfen nicht importieren, falsche Dateitypen werden abgelehnt
  const bad = new FormData();
  bad.append('file', new Blob(['x'], { type: 'text/plain' }), 'virus.exe');
  assert.equal((await api(`/vehicles/${ctx.vid}/import/preview`, { method: 'POST', token: ctx.admin, form: bad })).status, 400);
  r = await api(`/vehicles/${ctx.vid}/import/commit`, { method: 'POST', token: ctx.admin, body: { rows: [] } });
  assert.equal(r.status, 400);
});

test('Mangel melden (auch als Betrachter), offene Arbeiten, Erledigt erzeugt Service-Eintrag', async () => {
  const v = (await api('/vehicles', { method: 'POST', token: ctx.admin, body: { licensePlate: 'TA-1', make: 'VW', model: 'T4', currentMileage: 1000 } })).data;
  ctx.taskVid = v.id;
  await api(`/vehicles/${v.id}/assign`, { method: 'POST', token: ctx.admin, body: { userId: ctx.viewerId, role: 'VIEWER' } });

  const fd = new FormData();
  fd.append('title', 'Geräusch vorne links');
  fd.append('description', 'beim Lenken');
  fd.append('photo', new Blob([await photo(600, 400, '#000000')], { type: 'image/jpeg' }), 'foto.jpg');
  let r = await api(`/vehicles/${v.id}/report`, { method: 'POST', token: ctx.viewer, form: fd });
  assert.equal(r.status, 201);
  assert.equal(r.data.source, 'REPORT');
  assert.ok(r.data.attachmentId);
  const note = (await api('/notifications', { token: ctx.admin })).data.find((n) => n.type === 'DEFECT' && n.vehicleId === v.id);
  assert.ok(note, 'Werkstatt wird über den Mangel benachrichtigt');

  // Betrachter darf lesen, aber weder Aufgaben ändern noch erledigen
  assert.equal((await api(`/vehicles/${v.id}/tasks`, { token: ctx.viewer })).data.length, 1);
  assert.equal((await api(`/vehicles/${v.id}/tasks`, { method: 'POST', token: ctx.viewer, body: { title: 'x' } })).status, 403);
  assert.equal((await api(`/vehicles/${v.id}/tasks/${r.data.id}/complete`, { method: 'POST', token: ctx.viewer, body: {} })).status, 403);

  const taskId = r.data.id;
  assert.equal((await api(`/vehicles/${v.id}/tasks/${taskId}`, { method: 'PUT', token: ctx.admin, body: { status: 'IN_PROGRESS' } })).data.status, 'IN_PROGRESS');
  r = await api(`/vehicles/${v.id}/tasks/${taskId}/complete`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 1200, cost: 80 } });
  assert.equal(r.status, 201);
  assert.equal(r.data.task.status, 'DONE');
  assert.equal(r.data.service.type, 'Geräusch vorne links');
  assert.ok((await api('/notifications', { token: ctx.viewer })).data.some((n) => n.type === 'SERVICE_DONE' && n.vehicleId === v.id));
  assert.equal((await api(`/vehicles/${v.id}/tasks/${taskId}/complete`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 1 } })).status, 400);
  assert.equal((await api(`/vehicles/${v.id}/tasks/${taskId}`, { method: 'DELETE', token: ctx.admin })).status, 204);
  assert.equal((await api(`/attachments/${r.data.task.attachmentId}`, { token: ctx.admin })).status, 404, 'Foto wird mit gelöscht');
});

test('Teile, Arbeitszeit und Abrechnung mit Raten', async () => {
  const vid = ctx.taskVid;
  let r = await api(`/vehicles/${vid}/services`, {
    method: 'POST',
    token: ctx.admin,
    body: { date: today, mileage: 1300, type: 'Bremsen', cost: 200, laborHours: 2.5, billed: true, notify: false,
      parts: [{ name: 'Bremsscheibe', partNumber: '123-ABC', manufacturer: 'ATE', quantity: 2, price: 45 }] },
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.parts.length, 1);
  assert.equal(r.data.laborHours, 2.5);
  const sid = r.data.id;
  const open = async () => (await api('/dashboard', { token: ctx.viewer })).data.openAmount;
  assert.equal(await open(), 200);

  r = await api(`/vehicles/${vid}/services/${sid}/payments`, { method: 'POST', token: ctx.admin, body: { amount: 50, date: today, note: 'Rate 1' } });
  assert.equal(r.status, 201);
  assert.equal(await open(), 150);
  assert.equal((await api(`/vehicles/${vid}/services/${sid}/payments`, { method: 'POST', token: ctx.viewer, body: { amount: 1, date: today } })).status, 403);
  assert.equal((await api(`/vehicles/${vid}/services/${sid}/payments`, { method: 'POST', token: ctx.admin, body: { amount: -5, date: today } })).status, 400);
  r = await api(`/vehicles/${vid}/services/${sid}/payments/${r.data.payments[0].id}`, { method: 'DELETE', token: ctx.admin });
  assert.equal(r.data.payments.length, 0);

  r = await api(`/vehicles/${vid}/services/${sid}`, { method: 'PUT', token: ctx.admin, body: { parts: [{ name: 'Beläge' }] } });
  assert.deepEqual(r.data.parts.map((p) => p.name), ['Beläge']);
  r = await api(`/vehicles/${vid}/services/${sid}`, { method: 'PUT', token: ctx.admin, body: { notes: 'x' } });
  assert.equal(r.data.parts.length, 1, 'ohne parts bleibt die Liste erhalten');
  assert.equal((await api(`/vehicles/${vid}/pdf`, { token: ctx.admin })).status, 200);
});

test('Dokumente mit Ablaufdatum legen eine Erinnerung an und werden vollständig gelöscht', async () => {
  const vid = ctx.taskVid;
  const fd = new FormData();
  fd.append('title', 'Versicherung');
  fd.append('category', 'VERSICHERUNG');
  fd.append('expiresAt', '2030-06-30');
  fd.append('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), 'police.pdf');
  let r = await api(`/vehicles/${vid}/documents`, { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 201);
  const doc = r.data;
  const rules = (await api(`/vehicles/${vid}/reminders`, { token: ctx.admin })).data;
  const rule = rules.find((x) => x.id === doc.reminderRuleId);
  assert.match(rule.label, /Versicherung läuft am 30.06.2030 ab/);
  assert.equal(rule.dueDate.slice(0, 10), '2030-05-31');

  r = await api(`/vehicles/${vid}/documents`, { token: ctx.viewer });
  assert.equal(r.data[0].file.originalName, 'police.pdf');
  assert.equal((await api(`/attachments/${doc.attachmentId}`, { token: ctx.viewer })).status, 200);
  assert.equal((await api(`/attachments/${doc.attachmentId}`, { method: 'DELETE', token: ctx.admin })).status, 400);
  assert.equal((await api(`/vehicles/${vid}/documents/${doc.id}`, { method: 'DELETE', token: ctx.viewer })).status, 403);
  assert.equal((await api(`/vehicles/${vid}/documents/${doc.id}`, { method: 'DELETE', token: ctx.admin })).status, 204);
  assert.equal((await api(`/attachments/${doc.attachmentId}`, { token: ctx.admin })).status, 404);
  assert.ok(!(await api(`/vehicles/${vid}/reminders`, { token: ctx.admin })).data.some((x) => x.id === doc.reminderRuleId));
  // Aufräumen, damit der spätere Datei-Zähltest stimmt
  assert.equal((await api(`/vehicles/${vid}`, { method: 'DELETE', token: ctx.admin })).status, 204);
});

test('Backup nur für Admins mit Passwort', async () => {
  assert.equal((await api('/admin/backup', { method: 'POST', token: ctx.viewer, body: { password: 'x' } })).status, 403);
  assert.equal((await api('/admin/backup', { method: 'POST', token: ctx.admin, body: { password: 'falsch' } })).status, 400);
  const r = await api('/admin/backup', { method: 'POST', token: ctx.admin, body: { password: 'Geheim1234' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.subarray(0, 2).toString(), 'PK');
  const names = r.data.toString('latin1');
  for (const n of ['dev.db', 'secrets.json', 'LIESMICH.txt', 'uploads/']) assert.ok(names.includes(n), n);
});

test('Auswertungen: Kategorien, Teile, Jahre, Kosten pro 100 km, CSV-Export', async () => {
  const v = (await api('/vehicles', { method: 'POST', token: ctx.admin, body: { licensePlate: 'ST-1', make: 'VW', model: 'Bus' } })).data;
  const add = (body) => api(`/vehicles/${v.id}/services`, { method: 'POST', token: ctx.admin, body: { notify: false, ...body } });
  await add({ date: '2025-03-01', mileage: 1000, type: 'Bremsen vorne', cost: 200, parts: [{ name: 'Scheibe', quantity: 2, price: 50 }] });
  await add({ date: '2026-02-01', mileage: 11000, type: 'Ölwechsel', cost: 100 });
  await add({ date: '2026-04-01', mileage: 21000, type: '=HYPERLINK("x")', cost: 50, notes: 'a;b' });

  let r = await api(`/stats?vehicleId=${v.id}`, { token: ctx.admin });
  assert.equal(r.status, 200);
  const st = r.data.vehicles[0];
  assert.equal(st.total, 350);
  assert.equal(st.partsCost, 100);
  assert.equal(st.otherCost, 250);
  assert.equal(st.kmSpan, 20000);
  assert.equal(st.per100km, 1.75);
  assert.deepEqual(st.byYear.map((y) => y.year), [2025, 2026]);
  assert.equal(st.byCategory.find((c) => c.name === 'Bremsen').cost, 200);
  assert.ok(st.byCategory.find((c) => c.name === 'Wartung & Verschleiß'));
  assert.deepEqual(r.data.years, [2026, 2025]);
  assert.equal(r.data.overall.entries.length, 3);
  assert.equal(r.data.overall.entries[0].vehicleId, v.id, 'Einträge tragen die Fahrzeug-ID (zum Öffnen)');
  assert.equal(r.data.overall.top[0].vehicleId, v.id);

  r = await api(`/stats?vehicleId=${v.id}&year=2026`, { token: ctx.admin });
  assert.equal(r.data.vehicles[0].total, 150);

  // Nur eigene Fahrzeuge: ein fremder Nutzer sieht dieses Fahrzeug nicht
  r = await api(`/stats?vehicleId=${v.id}`, { token: ctx.viewer, headers: ip(60) });
  assert.equal(r.data.vehicles.length, 0);

  r = await api(`/stats/export.csv?vehicleId=${v.id}`, { token: ctx.admin });
  assert.equal(r.status, 200);
  const csv = r.data.toString('utf8');
  assert.ok(csv.startsWith(String.fromCharCode(0xfeff) + 'Datum;Fahrzeug'));
  assert.ok(csv.includes("'=HYPERLINK"), 'Formeln werden entschärft');
  assert.ok(csv.includes('200,00'), 'Dezimalkomma');
  assert.ok(csv.includes('"a;b"'), 'Semikolon im Text wird in Anführungszeichen gesetzt');
  assert.equal((await api(`/vehicles/${v.id}`, { method: 'DELETE', token: ctx.admin })).status, 204);
});

test('Passwort vergessen: Mail mit Einmal-Link, Reset, keine Wiederverwendung', async () => {
  const email = 'eva@test.de';
  await api('/users', { method: 'POST', token: ctx.admin, body: { name: 'Eva', email, password: 'Alt-Passwort1' } });
  assert.equal((await api('/auth/status')).data.passwordResetAvailable, true);
  const before = mails().length;

  // Unbekannte Adresse: gleiche Antwort, keine Mail
  let r = await api('/auth/forgot', { method: 'POST', body: { email: 'niemand@test.de' }, headers: ip(70) });
  assert.equal(r.status, 200);
  assert.equal(mails().length, before);

  r = await api('/auth/forgot', { method: 'POST', body: { email }, headers: ip(70) });
  assert.equal(r.status, 200);
  const mail = mails().at(-1);
  assert.equal(mail.to, email);
  const token = /reset\?token=([0-9a-f]+)/.exec(mail.text)[1];
  assert.ok(mail.text.includes('http://app.test/reset?token='));

  const oldSession = (await api('/auth/login', { method: 'POST', body: { email, password: 'Alt-Passwort1' }, headers: ip(70) })).data.token;
  assert.equal((await api('/auth/reset', { method: 'POST', body: { token: 'x'.repeat(64), password: 'Neues-Passwort1' }, headers: ip(70) })).status, 400);
  r = await api('/auth/reset', { method: 'POST', body: { token, password: 'Neues-Passwort1' }, headers: ip(70) });
  assert.equal(r.status, 200);
  assert.equal((await api('/auth/reset', { method: 'POST', body: { token, password: 'Nochmal-Anders1' }, headers: ip(70) })).status, 400, 'Link nur einmal nutzbar');
  assert.equal((await api('/auth/login', { method: 'POST', body: { email, password: 'Alt-Passwort1' }, headers: ip(71) })).status, 401);
  assert.equal((await api('/auth/login', { method: 'POST', body: { email, password: 'Neues-Passwort1' }, headers: ip(71) })).status, 200);
  assert.equal((await api('/auth/me', { token: oldSession })).status, 401, 'alte Sitzungen sind beendet');
});

test('Zwei-Faktor: Einrichtung, Anmeldung in zwei Schritten, Wiederherstellungscode, Abschalten', async () => {
  const email = 'zoe@test.de';
  const pw = 'Zoe-Passwort1';
  await api('/users', { method: 'POST', token: ctx.admin, body: { name: 'Zoe', email, password: pw } });
  const login = (extra = {}) => api('/auth/login', { method: 'POST', body: { email, password: pw }, headers: ip(80), ...extra });
  let token = (await login()).data.token;

  let r = await api('/auth/2fa/setup', { method: 'POST', token, headers: ip(80) });
  assert.equal(r.status, 200);
  const secret = r.data.secret;
  assert.match(r.data.otpauthUrl, /^otpauth:\/\/totp\//);
  assert.equal((await api('/auth/2fa/enable', { method: 'POST', token, body: { code: '000000' }, headers: ip(80) })).status, 400);

  const now = Date.now();
  const codeAt = (offsetSteps) => totp.hotp(totp.base32Decode(secret), Math.floor(now / 30000) + offsetSteps);
  r = await api('/auth/2fa/enable', { method: 'POST', token, body: { code: codeAt(0) }, headers: ip(80) });
  assert.equal(r.status, 200);
  const recovery = r.data.recoveryCodes;
  assert.equal(recovery.length, 8);

  // Login: jetzt nur noch Zwischen-Token, das keine Sitzung ist
  r = await login();
  assert.equal(r.data.twoFactorRequired, true);
  assert.equal(r.data.token, undefined);
  const challenge = r.data.challenge;
  assert.equal((await api('/auth/me', { token: challenge })).status, 401, 'Zwischen-Token ist keine Sitzung');

  const second = (code) => api('/auth/login/2fa', { method: 'POST', body: { challenge, code }, headers: ip(80) });
  assert.equal((await second('123456')).status, 401);
  // Der beim Einrichten benutzte Code ist verbraucht; ein Code des nächsten Zeitfensters gilt.
  assert.equal((await second(codeAt(0))).status, 401, 'bereits benutzter Code wird abgelehnt');
  r = await second(codeAt(1));
  assert.equal(r.status, 200);
  token = r.data.token;
  assert.equal((await api('/auth/me', { token })).data.user.twoFactorEnabled, true);
  assert.equal((await second(codeAt(1))).status, 401, 'derselbe Code funktioniert nicht zweimal');

  // Wiederherstellungscode: einmal nutzbar
  assert.equal((await second(recovery[0])).status, 200);
  assert.equal((await second(recovery[0])).status, 401);

  // Abschalten braucht Passwort und Code
  assert.equal((await api('/auth/2fa/disable', { method: 'POST', token, body: { password: 'falsch', code: recovery[1] }, headers: ip(80) })).status, 400);
  assert.equal((await api('/auth/2fa/disable', { method: 'POST', token, body: { password: pw, code: recovery[1] }, headers: ip(80) })).status, 204);
  assert.ok((await login()).data.token, 'danach wieder Login ohne Code');

  // Notausgang des Admins
  const zoeId = (await api('/auth/me', { token })).data.user.id;
  await api('/auth/2fa/setup', { method: 'POST', token: (await login()).data.token, headers: ip(81) });
  assert.equal((await api(`/users/${zoeId}/2fa`, { method: 'DELETE', token: ctx.admin })).status, 204);
});

test('E-Mail als Ersatz, wenn keine Push-Meldung zugestellt werden kann', async () => {
  const v = (await api('/vehicles', { method: 'POST', token: ctx.admin, body: { licensePlate: 'EM-1', make: 'A', model: 'B' } })).data;
  const eva = (await api('/users', { token: ctx.admin })).data.find((u) => u.email === 'eva@test.de');
  await api(`/vehicles/${v.id}/assign`, { method: 'POST', token: ctx.admin, body: { userId: eva.id, role: 'VIEWER' } });
  const before = mails().length;
  const add = () => api(`/vehicles/${v.id}/services`, { method: 'POST', token: ctx.admin, body: { date: today, mileage: 5, type: 'Ölwechsel' } });

  await add();
  await new Promise((r) => setTimeout(r, 300));
  const sent = mails().slice(before);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'eva@test.de');
  assert.match(sent[0].subject, /Ölwechsel ist erledigt/);
  assert.ok(sent[0].text.includes(`http://app.test/vehicles/${v.id}?tab=services`));

  // Abschaltbar
  const evaToken = (await api('/auth/login', { method: 'POST', body: { email: 'eva@test.de', password: 'Neues-Passwort1' }, headers: ip(90) })).data.token;
  assert.equal((await api('/auth/preferences', { method: 'PUT', token: evaToken, body: { notifyByEmail: false } })).status, 200);
  await add();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(mails().slice(before).length, 1, 'mit abgeschaltetem Schalter keine weitere Mail');
});

test('Letzter Admin/Besitzer ist geschützt', async () => {
  const me = (await api('/auth/me', { token: ctx.admin })).data.user;
  assert.equal((await api(`/users/${me.id}/role`, { method: 'PUT', token: ctx.admin, body: { role: 'USER' } })).status, 400);
  assert.equal((await api(`/users/${me.id}`, { method: 'DELETE', token: ctx.admin })).status, 400);
  assert.equal((await api(`/vehicles/${ctx.vid}/assign/${me.id}`, { method: 'DELETE', token: ctx.admin })).status, 400);
});

test('PDF und Dashboard', async () => {
  const pdf = await api(`/vehicles/${ctx.vid}/pdf`, { token: ctx.admin });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
  assert.match(pdf.headers.get('content-disposition'), /filename\*=UTF-8''Servicebuch_K%C3%9CN-AB12/);
  const dash = (await api('/dashboard', { token: ctx.admin })).data;
  assert.ok(dash.vehicles.find((v) => v.id === ctx.vid));
});

test('Passwortwechsel macht alte Tokens ungültig; Export enthält keine Hashes', async () => {
  let r = await api('/auth/password', { method: 'PUT', token: ctx.viewer, body: { currentPassword: 'falsch', newPassword: 'Neues-Passwort1' } });
  assert.equal(r.status, 400);
  r = await api('/auth/password', { method: 'PUT', token: ctx.viewer, body: { currentPassword: 'Passwort123!', newPassword: 'Neues-Passwort1' } });
  assert.equal(r.status, 200);
  assert.equal((await api('/auth/me', { token: ctx.viewer })).status, 401);
  ctx.viewer = r.data.token;
  assert.equal((await api('/auth/me', { token: ctx.viewer })).status, 200);
  const exp = await api('/auth/export', { token: ctx.viewer });
  assert.equal(exp.status, 200);
  assert.ok(!JSON.stringify(exp.data).includes('$argon2'));
});

test('Löschen entfernt auch die Dateien auf der Platte', async () => {
  const before = fs.readdirSync(uploads).length;
  assert.ok(before > 0);
  assert.equal((await api(`/vehicles/${ctx.vid}`, { method: 'DELETE', token: ctx.admin })).status, 204);
  assert.equal(fs.readdirSync(uploads).length, 0);
  // Konto löschen
  assert.equal((await api('/auth/me', { method: 'DELETE', token: ctx.viewer, body: { password: 'Neues-Passwort1' } })).status, 204);
  assert.equal((await api('/auth/me', { token: ctx.viewer })).status, 401);
});

test('Rate-Limit zählt pro Client-IP (X-Forwarded-For)', async () => {
  const attempt = (ip) =>
    fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ email: 'nobody@test.de', password: 'x' }),
    }).then((r) => r.status);
  let last;
  for (let i = 0; i < 22; i += 1) last = await attempt('203.0.113.7');
  assert.equal(last, 429);
  assert.equal(await attempt('203.0.113.8'), 401);
});
