const { z } = require('zod');
const prisma = require('../lib/prisma');
const { summarize, toCsv } = require('../services/stats.service');
const { contentDisposition } = require('../utils/http');

const querySchema = z.object({
  vehicleId: z.string().uuid().optional(),
  year: z.coerce.number().int().min(1990).max(2100).optional(),
});

// Fahrzeuge, die der Nutzer sehen darf (Admin: alle), optional auf eines eingeschränkt.
async function loadScope(req) {
  const q = querySchema.parse(req.query);
  const where = {
    ...(req.user.role === 'ADMIN' ? {} : { assignments: { some: { userId: req.user.id } } }),
    ...(q.vehicleId && { id: q.vehicleId }),
  };
  const vehicles = await prisma.vehicle.findMany({
    where,
    select: {
      id: true,
      make: true,
      model: true,
      licensePlate: true,
      serviceEntries: { include: { parts: true }, orderBy: { date: 'asc' } },
      mileageEntries: { select: { date: true, mileage: true, source: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
  const inYear = (e) => !q.year || new Date(e.date).getUTCFullYear() === q.year;
  return { vehicles, q, inYear };
}

async function getStats(req, res, next) {
  try {
    const { vehicles, q, inYear } = await loadScope(req);
    const years = [...new Set(vehicles.flatMap((v) => v.serviceEntries.map((e) => new Date(e.date).getUTCFullYear())))].sort((a, b) => b - a);

    // Kilometer des Zeitraums: bei Jahresfilter nur Einträge dieses Jahres.
    const kmFor = (v) => v.mileageEntries.filter((m) => !q.year || new Date(m.date).getUTCFullYear() === q.year);
    const per = vehicles.map((v) => ({
      id: v.id,
      label: `${v.make} ${v.model}`,
      plate: v.licensePlate,
      ...summarize(v.serviceEntries.filter(inYear), kmFor(v)),
    }));
    const all = summarize(
      vehicles.flatMap((v) => v.serviceEntries.filter(inYear)),
      []
    );
    // Gesamt-km und -Kosten pro 100 km über alle Fahrzeuge mit belegter Strecke.
    const kmTotal = per.reduce((s, v) => s + v.kmSpan, 0);
    const costWithKm = per.filter((v) => v.kmSpan >= 100).reduce((s, v) => s + v.total, 0);
    all.kmSpan = kmTotal;
    all.per100km = kmTotal >= 100 ? Math.round((costWithKm / kmTotal) * 10000) / 100 : null;

    // Kosten je Jahr über ALLE Jahre (unabhängig vom Jahresfilter), damit man im
    // Diagramm ein anderes Jahr antippen kann.
    const yearTotals = summarize(
      vehicles.flatMap((v) => v.serviceEntries),
      []
    ).byYear;

    res.json({ years, year: q.year || null, overall: all, yearTotals, vehicles: per });
  } catch (err) {
    next(err);
  }
}

async function exportCsv(req, res, next) {
  try {
    const { vehicles, q, inYear } = await loadScope(req);
    const rows = vehicles
      .flatMap((v) => v.serviceEntries.filter(inYear).map((e) => ({ ...e, vehicle: `${v.make} ${v.model}`, plate: v.licensePlate })))
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', contentDisposition('attachment', `Servicebuch-Kosten${q.year ? `-${q.year}` : ''}.csv`));
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(toCsv(rows));
  } catch (err) {
    next(err);
  }
}

module.exports = { getStats, exportCsv };
