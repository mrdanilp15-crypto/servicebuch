const multer = require('multer');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { previewImport, MAX_ROWS } = require('../services/import.service');

// Nur Tabellen (Excel/CSV), klein gehalten - getrennt vom Foto-/PDF-Upload.
const uploadSheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/\.(xlsx|csv|txt)$/i.test(file.originalname)) return cb(null, true);
    const err = new Error('Bitte eine Excel-Datei (.xlsx) oder CSV hochladen.');
    err.status = 400;
    cb(err);
  },
}).single('file');

// Schritt 1: Datei lesen und eine Vorschau liefern - es wird noch nichts gespeichert.
async function preview(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen.' });
    const filename = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const existing = await prisma.serviceEntry.findMany({
      where: { vehicleId: req.params.vehicleId },
      select: { date: true, type: true, cost: true },
    });
    res.json(await previewImport(req.file.buffer, filename, existing));
  } catch (err) {
    if (err.status) return next(err);
    // Beschädigte/ungültige Datei
    err.status = 400;
    err.message = 'Die Datei konnte nicht gelesen werden. Ist es eine gültige .xlsx- oder .csv-Datei?';
    next(err);
  }
}

const commitSchema = z.object({
  // Kilometerstand der importierten Einträge. Leer/0 = unbekannt.
  mileage: z.coerce.number().int().min(0).max(9_999_999).optional().default(0),
  rows: z
    .array(
      z.object({
        type: z.string().trim().min(1).max(100),
        date: z.coerce.date(),
        cost: z.coerce.number().min(0).max(10_000_000),
        mileage: z.coerce.number().int().min(0).max(9_999_999).optional().nullable(),
        workshop: z.string().trim().max(150).optional().nullable(),
        notes: z.string().max(5000).optional().nullable(),
      })
    )
    .min(1, 'Keine Zeilen zum Importieren ausgewählt.')
    .max(MAX_ROWS),
});

// Schritt 2: ausgewählte (und ggf. in der Vorschau korrigierte) Zeilen als
// Service-Einträge anlegen. Importierte Einträge verändern den aktuellen
// Kilometerstand des Fahrzeugs nicht und lösen keine Benachrichtigung aus.
async function commit(req, res, next) {
  try {
    const { mileage, rows } = commitSchema.parse(req.body);
    const vehicleId = req.params.vehicleId;
    const created = await prisma.$transaction(
      rows.map((r) =>
        prisma.serviceEntry.create({
          data: {
            vehicleId,
            date: r.date,
            mileage: r.mileage ?? mileage,
            type: r.type,
            cost: r.cost,
            workshop: r.workshop || null,
            notes: r.notes || null,
          },
        })
      )
    );
    res.status(201).json({ imported: created.length });
  } catch (err) {
    next(err);
  }
}

module.exports = { uploadSheet, preview, commit };
