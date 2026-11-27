const { z } = require('zod');
const prisma = require('../lib/prisma');
const { storeUpload, removeFiles } = require('../services/attachment.service');

const WARN_DAYS = 30;

const docSchema = z.object({
  title: z.string().trim().min(1, 'Titel fehlt.').max(150),
  category: z.enum(['FAHRZEUGSCHEIN', 'VERSICHERUNG', 'PRUEFBERICHT', 'RECHNUNG', 'SONSTIGES']).default('SONSTIGES'),
  expiresAt: z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.date().nullable()),
});

async function listDocuments(req, res, next) {
  try {
    const docs = await prisma.document.findMany({ where: { vehicleId: req.params.vehicleId }, orderBy: { createdAt: 'desc' } });
    const files = await prisma.attachment.findMany({
      where: { id: { in: docs.map((d) => d.attachmentId) } },
      select: { id: true, originalName: true, mimeType: true },
    });
    const byId = new Map(files.map((f) => [f.id, f]));
    res.json(docs.map((d) => ({ ...d, file: byId.get(d.attachmentId) || null })));
  } catch (err) {
    next(err);
  }
}

// Läuft ein Dokument ab, wird eine Erinnerung WARN_DAYS Tage vorher angelegt.
async function createDocument(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Bitte eine Datei auswählen.' });
    const data = docSchema.parse(req.body);
    const vehicleId = req.params.vehicleId;
    const file = await storeUpload(req.file, { vehicleId, type: 'DOCUMENT' });

    let reminderRuleId = null;
    if (data.expiresAt) {
      const d = data.expiresAt;
      const label = `${data.title} läuft am ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()} ab`;
      const rule = await prisma.reminderRule.create({
        data: { vehicleId, type: 'CUSTOM', label, dueDate: new Date(d.getTime() - WARN_DAYS * 86400000) },
      });
      reminderRuleId = rule.id;
    }
    const doc = await prisma.document.create({ data: { ...data, vehicleId, attachmentId: file.id, reminderRuleId } });
    res.status(201).json(doc);
  } catch (err) {
    next(err);
  }
}

async function deleteDocument(req, res, next) {
  try {
    const doc = await prisma.document.findFirst({ where: { id: req.params.id, vehicleId: req.params.vehicleId } });
    if (!doc) return res.status(404).json({ error: 'Dokument nicht gefunden.' });
    await prisma.document.delete({ where: { id: doc.id } });
    if (doc.reminderRuleId) await prisma.reminderRule.deleteMany({ where: { id: doc.reminderRuleId } });
    const file = await prisma.attachment.findUnique({ where: { id: doc.attachmentId } });
    if (file) {
      await prisma.attachment.delete({ where: { id: file.id } });
      await removeFiles([file]);
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

module.exports = { listDocuments, createDocument, deleteDocument };
