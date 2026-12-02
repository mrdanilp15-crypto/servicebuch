// Stellt eine Mitteilung zu: zuerst per Push; konnte sie an kein Gerät
// zugestellt werden (kein Push aktiviert, Abo abgelaufen, Dienst nicht
// erreichbar), geht - wenn E-Mail eingerichtet ist und der Nutzer es nicht
// abgeschaltet hat - stattdessen eine E-Mail raus.
const prisma = require('../lib/prisma');
const { sendPushToUser } = require('./push.service');
const { isMailConfigured, sendMail, appUrl } = require('./mail.service');

async function deliverToUser(userId, { title, body, url }) {
  let delivered = 0;
  try {
    delivered = await sendPushToUser(userId, { title, body, url });
  } catch (err) {
    console.error('[delivery] Push fehlgeschlagen:', err.message);
  }
  if (delivered > 0 || !isMailConfigured()) return { push: delivered, email: false };

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, notifyByEmail: true } });
  if (!user || !user.notifyByEmail) return { push: 0, email: false };

  const base = appUrl();
  const sent = await sendMail({
    to: user.email,
    subject: title,
    text:
      `Hallo ${user.name},\n\n${body}\n\n` +
      (base ? `Öffnen: ${base}${url}\n\n` : '') +
      '-- Digitales Servicebuch\n' +
      '(Du bekommst diese E-Mail, weil an dein Gerät keine Push-Meldung zugestellt werden konnte. ' +
      'Abschalten: Mein Konto -> E-Mail-Benachrichtigung.)\n',
  });
  return { push: 0, email: sent };
}

module.exports = { deliverToUser };
