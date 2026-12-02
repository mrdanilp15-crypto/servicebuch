// E-Mail-Versand (SMTP). Ohne SMTP_HOST ist E-Mail ganz aus: die App läuft
// weiter, nur "Passwort vergessen" und der E-Mail-Ersatz für Push fehlen dann.
const fs = require('fs');
const nodemailer = require('nodemailer');

// MAIL_DUMP_FILE: schreibt Mails stattdessen als JSON-Zeilen in eine Datei
// (nur für automatische Tests).
const isMailConfigured = () => !!(process.env.MAIL_DUMP_FILE || process.env.SMTP_HOST);

// Öffentliche Adresse der App (für Links in Mails), z.B. https://servicebuch.example.com
const appUrl = () => (process.env.APP_URL || '').replace(/\/+$/, '');

let transport;
function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

// Gibt true zurück, wenn die Mail angenommen wurde. Wirft nie.
async function sendMail({ to, subject, text }) {
  if (process.env.MAIL_DUMP_FILE) {
    fs.appendFileSync(process.env.MAIL_DUMP_FILE, `${JSON.stringify({ to, subject, text })}\n`);
    return true;
  }
  if (!process.env.SMTP_HOST) return false;
  try {
    await getTransport().sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER || 'servicebuch@localhost',
      to,
      subject,
      text,
    });
    return true;
  } catch (err) {
    console.error('[mail] Versand fehlgeschlagen:', err.message);
    return false;
  }
}

module.exports = { isMailConfigured, sendMail, appUrl };
