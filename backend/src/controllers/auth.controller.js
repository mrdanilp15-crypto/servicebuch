const argon2 = require('argon2');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { signToken, verifyToken } = require('../utils/jwt');
const crypto = require('crypto');
const { exportUserData, deleteUserAndData, countAdmins } = require('../services/account.service');
const { isMailConfigured, sendMail, appUrl } = require('../services/mail.service');
const totp = require('../utils/totp');

const emailField = z.string().trim().toLowerCase().email('Bitte eine gültige E-Mail-Adresse angeben.').max(200);
// Obergrenze schützt vor absichtlich riesigen Passwörtern (Argon2 wäre dann
// ein einfacher Hebel, den Server auszulasten).
const passwordField = z
  .string()
  .min(8, 'Passwort muss mindestens 8 Zeichen haben.')
  .max(128, 'Passwort darf höchstens 128 Zeichen haben.');

const registerSchema = z.object({
  email: emailField,
  password: passwordField,
  name: z.string().trim().min(1, 'Name fehlt.').max(100),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});

function toPublicUser(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

function issueToken(user) {
  return signToken({ sub: user.id, role: user.role, v: user.tokenVersion });
}

// Registrierung ist nur offen, solange noch kein Konto existiert (der erste
// Nutzer wird Admin) - danach legt der Admin weitere Konten an. Wer die
// offene Selbstregistrierung bewusst will, setzt REGISTRATION_OPEN=true.
// Hintergrund: Die App ist oft per Domain im Internet erreichbar; ohne diese
// Sperre könnte sich jeder, der die Adresse kennt, ein Konto anlegen.
async function isRegistrationOpen() {
  if (process.env.REGISTRATION_OPEN === 'true') return true;
  return (await prisma.user.count()) === 0;
}

async function status(req, res, next) {
  try {
    // passwordResetAvailable: nur wenn E-Mail UND die öffentliche Adresse eingerichtet sind.
    res.json({ registrationOpen: await isRegistrationOpen(), mailEnabled: isMailConfigured(), passwordResetAvailable: isMailConfigured() && !!appUrl() });
  } catch (err) {
    next(err);
  }
}

async function register(req, res, next) {
  try {
    if (!(await isRegistrationOpen())) {
      return res.status(403).json({
        error: 'Die Registrierung ist geschlossen. Neue Konten legt ein Administrator an.',
      });
    }
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ error: 'E-Mail bereits registriert.' });

    // Erster Benutzer im System wird automatisch Admin.
    const userCount = await prisma.user.count();
    const role = userCount === 0 ? 'ADMIN' : 'USER';

    const hash = await argon2.hash(data.password, { type: argon2.argon2id });
    const user = await prisma.user.create({
      data: { email: data.email, password: hash, name: data.name, role },
    });

    res.status(201).json({ token: issueToken(user), user: toPublicUser(user) });
  } catch (err) {
    next(err);
  }
}

// Wird für unbekannte E-Mail-Adressen verifiziert, damit Login-Antworten
// gleich lange dauern und man so nicht herausfinden kann, welche Adressen
// registriert sind.
let dummyHashPromise;
function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = argon2.hash('timing-equalizer', { type: argon2.argon2id });
  return dummyHashPromise;
}

async function login(req, res, next) {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });

    const valid = await argon2.verify(user ? user.password : await dummyHash(), data.password).catch(() => false);
    if (!user || !valid) return res.status(401).json({ error: 'E-Mail oder Passwort falsch.' });

    // Zwei-Faktor aktiv: noch keine Sitzung, nur ein kurzlebiges Zwischen-Token.
    if (user.totpEnabled) {
      return res.json({ twoFactorRequired: true, challenge: signToken({ sub: user.id, purpose: '2fa' }, { expiresIn: '5m' }) });
    }
    res.json({ token: issueToken(user), user: toPublicUser(user) });
  } catch (err) {
    next(err);
  }
}

async function me(req, res) {
  res.json({ user: req.user });
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordField,
});

// Passwort ändern: alle bisherigen Logins (auch auf anderen Geräten) werden
// ungültig, das aktuelle Gerät erhält direkt ein neues Token.
async function changePassword(req, res, next) {
  try {
    const data = changePasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await argon2.verify(user.password, data.currentPassword))) {
      return res.status(400).json({ error: 'Das aktuelle Passwort ist falsch.' });
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        password: await argon2.hash(data.newPassword, { type: argon2.argon2id }),
        tokenVersion: { increment: 1 },
      },
    });
    res.json({ token: issueToken(updated), user: toPublicUser(updated) });
  } catch (err) {
    next(err);
  }
}

// Auskunft / Datenübertragbarkeit (Art. 15, 20 DSGVO).
async function exportMe(req, res, next) {
  try {
    const data = await exportUserData(req.user.id);
    res.setHeader('Content-Disposition', 'attachment; filename="servicebuch-datenexport.json"');
    res.json(data);
  } catch (err) {
    next(err);
  }
}

// Löschung (Art. 17 DSGVO). Zur Sicherheit muss das Passwort erneut bestätigt
// werden. Der einzige Admin kann sich nicht selbst löschen, sonst wäre die
// Instanz danach nicht mehr verwaltbar.
async function deleteMe(req, res, next) {
  try {
    const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await argon2.verify(user.password, password))) {
      return res.status(400).json({ error: 'Das Passwort ist falsch.' });
    }
    if (user.role === 'ADMIN' && (await countAdmins()) <= 1) {
      return res.status(400).json({
        error: 'Du bist der einzige Administrator. Ernenne zuerst einen anderen Nutzer zum Admin.',
      });
    }
    await deleteUserAndData(user.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}


// ---- Zweiter Schritt der Anmeldung: Code aus der Authenticator-App oder Wiederherstellungscode ----
async function checkSecondFactor(user, rawCode) {
  const code = String(rawCode || '').trim();
  const recovery = /^[0-9a-f]{5}-?[0-9a-f]{5}$/i.test(code);
  if (recovery) {
    const normalized = `${code.replace('-', '').slice(0, 5)}-${code.replace('-', '').slice(5)}`.toLowerCase();
    const hashes = JSON.parse(user.recoveryCodes || '[]');
    const hash = totp.sha256(normalized);
    if (!hashes.includes(hash)) return false;
    // Wiederherstellungscodes gelten nur einmal.
    await prisma.user.update({ where: { id: user.id }, data: { recoveryCodes: JSON.stringify(hashes.filter((h) => h !== hash)) } });
    return true;
  }
  const step = totp.verifyTotp(totp.openSecret(user.totpSecret), code, { lastStep: user.totpLastStep });
  if (step == null) return false;
  await prisma.user.update({ where: { id: user.id }, data: { totpLastStep: step } });
  return true;
}

async function login2fa(req, res, next) {
  try {
    const { challenge, code } = z.object({ challenge: z.string().min(10), code: z.string().min(6).max(20) }).parse(req.body);
    let payload;
    try {
      payload = verifyToken(challenge);
    } catch {
      return res.status(401).json({ error: 'Die Anmeldung ist abgelaufen. Bitte erneut mit Passwort beginnen.' });
    }
    if (payload.purpose !== '2fa') return res.status(401).json({ error: 'Ungültige Anmeldung.' });
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.totpEnabled || !(await checkSecondFactor(user, code))) {
      return res.status(401).json({ error: 'Der Code ist falsch. Bitte erneut versuchen.' });
    }
    res.json({ token: issueToken(user), user: toPublicUser(user) });
  } catch (err) {
    next(err);
  }
}

// ---- Zwei-Faktor einrichten / abschalten ----
async function twoFactorSetup(req, res, next) {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (user.totpEnabled) return res.status(400).json({ error: 'Zwei-Faktor ist bereits aktiv.' });
    const secret = totp.generateSecret();
    await prisma.user.update({ where: { id: user.id }, data: { totpSecret: totp.sealSecret(secret) } });
    res.json({ secret, otpauthUrl: totp.otpauthUrl(secret, user.email) });
  } catch (err) {
    next(err);
  }
}

async function twoFactorEnable(req, res, next) {
  try {
    const { code } = z.object({ code: z.string().min(6).max(10) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (user.totpEnabled || !user.totpSecret) return res.status(400).json({ error: 'Bitte die Einrichtung neu starten.' });
    const step = totp.verifyTotp(totp.openSecret(user.totpSecret), code);
    if (step == null) return res.status(400).json({ error: 'Der Code stimmt nicht. Ist die Uhrzeit deines Handys korrekt?' });
    const codes = totp.newRecoveryCodes();
    await prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: true, totpLastStep: step, recoveryCodes: JSON.stringify(codes.map((c) => totp.sha256(c))) },
    });
    res.json({ recoveryCodes: codes });
  } catch (err) {
    next(err);
  }
}

async function twoFactorDisable(req, res, next) {
  try {
    const { password, code } = z.object({ password: z.string().min(1), code: z.string().min(6).max(20) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await argon2.verify(user.password, password))) return res.status(400).json({ error: 'Das Passwort ist falsch.' });
    if (!user.totpEnabled || !(await checkSecondFactor(user, code))) return res.status(400).json({ error: 'Der Code ist falsch.' });
    await prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: false, totpSecret: null, totpLastStep: null, recoveryCodes: null },
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ---- Passwort vergessen (nur mit eingerichteter E-Mail + APP_URL) ----
const RESET_MINUTES = 60;

async function forgotPassword(req, res, next) {
  try {
    const { email } = z.object({ email: emailField }).parse(req.body);
    // Immer dieselbe Antwort - es soll nicht verraten werden, welche Adressen registriert sind.
    const reply = () => res.json({ ok: true });
    if (!isMailConfigured() || !appUrl()) return reply();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return reply();

    const token = crypto.randomBytes(32).toString('hex');
    await prisma.passwordReset.deleteMany({ where: { userId: user.id } });
    await prisma.passwordReset.create({
      data: { userId: user.id, tokenHash: totp.sha256(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60000) },
    });
    await sendMail({
      to: user.email,
      subject: 'Passwort zurücksetzen - Digitales Servicebuch',
      text:
        `Hallo ${user.name},\n\nüber diesen Link kannst du ein neues Passwort festlegen (gültig ${RESET_MINUTES} Minuten, nur einmal nutzbar):\n\n` +
        `${appUrl()}/reset?token=${token}\n\n` +
        'Wenn du das nicht angefordert hast, ignoriere diese E-Mail - dein Passwort bleibt unverändert.\n',
    });
    reply();
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { token, password } = z.object({ token: z.string().min(20).max(200), password: passwordField }).parse(req.body);
    const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: totp.sha256(token) } });
    if (!reset || reset.usedAt || reset.expiresAt < new Date()) {
      return res.status(400).json({ error: 'Der Link ist ungültig oder abgelaufen. Bitte einen neuen anfordern.' });
    }
    await prisma.$transaction([
      prisma.user.update({
        where: { id: reset.userId },
        data: { password: await argon2.hash(password, { type: argon2.argon2id }), tokenVersion: { increment: 1 } },
      }),
      prisma.passwordReset.deleteMany({ where: { userId: reset.userId } }),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// ---- Einstellungen ----
async function updatePreferences(req, res, next) {
  try {
    const { notifyByEmail } = z.object({ notifyByEmail: z.boolean() }).parse(req.body);
    await prisma.user.update({ where: { id: req.user.id }, data: { notifyByEmail } });
    res.json({ notifyByEmail });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  login2fa,
  me,
  status,
  changePassword,
  exportMe,
  deleteMe,
  twoFactorSetup,
  twoFactorEnable,
  twoFactorDisable,
  forgotPassword,
  resetPassword,
  updatePreferences,
  passwordField,
  emailField,
};
