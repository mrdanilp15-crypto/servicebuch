// Benachrichtigt die einem Fahrzeug zugeordneten Nutzer (In-App-Meldung + Push).
const prisma = require('../lib/prisma');
const { deliverToUser } = require('./delivery.service');

function fmtDate(d) {
  const x = new Date(d);
  return `${String(x.getUTCDate()).padStart(2, '0')}.${String(x.getUTCMonth() + 1).padStart(2, '0')}.${x.getUTCFullYear()}`;
}

const vehicleLabel = (v) => `${v.make} ${v.model} (${v.licensePlate})`;

// Sendet eine Meldung an alle ANDEREN Zugeordneten (nicht an den Auslöser);
// mit includeAdmins zusätzlich an alle Admins. body bekommt das Fahrzeug und
// liefert den Text. Fehler beim Senden dürfen die auslösende Aktion nie
// verhindern. Gibt die Anzahl der Empfänger zurück.
async function notifyVehicleUsers({ vehicleId, actor, title, body, type, tab = '', includeAdmins = false }) {
  try {
    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { assignments: true } });
    if (!vehicle) return 0;
    const ids = new Set(vehicle.assignments.map((a) => a.userId));
    if (includeAdmins) {
      const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
      admins.forEach((a) => ids.add(a.id));
    }
    ids.delete(actor.id);

    const text = body(vehicle, vehicleLabel(vehicle));
    for (const userId of ids) {
      await prisma.notification.create({ data: { userId, vehicleId, title, body: text, type } });
      deliverToUser(userId, { title, body: text, url: `/vehicles/${vehicleId}${tab ? `?tab=${tab}` : ''}` }).catch(() => {});
    }
    return ids.size;
  } catch (err) {
    console.error('[notify] Benachrichtigung fehlgeschlagen:', err.message);
    return 0;
  }
}

// "Hurra, ... ist erledigt!" - z.B. wenn der Mechaniker den Eintrag anlegt und
// der Fahrzeugbesitzer informiert werden soll.
function notifyServiceDone({ vehicleId, service, actor, message = '' }) {
  const km = service.mileage > 0 ? ` bei ${Number(service.mileage).toLocaleString('de-DE')} km` : '';
  return notifyVehicleUsers({
    vehicleId,
    actor,
    type: 'SERVICE_DONE',
    tab: 'services',
    title: `Hurra, ${service.type} ist erledigt!`,
    body: (_v, label) =>
      `${label}: ${service.type} am ${fmtDate(service.date)}${km} eingetragen von ${actor.name}.` +
      (message ? `\n${actor.name}: ${message}` : ''),
  });
}

module.exports = { notifyServiceDone, notifyVehicleUsers };
