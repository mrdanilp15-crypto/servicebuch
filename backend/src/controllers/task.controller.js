const { z } = require('zod');
const prisma = require('../lib/prisma');
const { storeUpload, removeFiles } = require('../services/attachment.service');
const { notifyVehicleUsers } = require('../services/notify.service');
const { createServiceEntry, serviceSchema } = require('./service.controller');

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Titel fehlt.').max(150),
  description: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'DONE']).optional(),
});

async function listTasks(req, res, next) {
  try {
    res.json(await prisma.task.findMany({ where: { vehicleId: req.params.vehicleId }, orderBy: { createdAt: 'desc' } }));
  } catch (err) {
    next(err);
  }
}

async function createTask(req, res, next) {
  try {
    const data = taskSchema.parse(req.body);
    const task = await prisma.task.create({
      data: { ...data, vehicleId: req.params.vehicleId, createdByName: req.user.name },
    });
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
}

// Mangel melden: darf jeder mit Zugriff aufs Fahrzeug (auch Betrachter, z.B.
// der Besitzer), optional mit Foto. Werkstatt/Zugeordnete und Admins werden
// benachrichtigt.
async function reportDefect(req, res, next) {
  try {
    const data = taskSchema.pick({ title: true, description: true }).parse(req.body);
    const vehicleId = req.params.vehicleId;
    if (req.file && !req.file.mimetype.startsWith('image/')) {
      return res.status(400).json({ error: 'Bitte nur Fotos anhängen.' });
    }
    const photo = req.file ? await storeUpload(req.file, { vehicleId, type: 'TASK' }) : null;
    const task = await prisma.task.create({
      data: { ...data, vehicleId, source: 'REPORT', createdByName: req.user.name, attachmentId: photo?.id ?? null },
    });
    await notifyVehicleUsers({
      vehicleId,
      actor: req.user,
      includeAdmins: true,
      type: 'DEFECT',
      tab: 'tasks',
      title: `Mangel gemeldet: ${task.title}`,
      body: (_v, label) => `${label}: ${req.user.name} meldet „${task.title}“.${task.description ? ` ${task.description}` : ''}`,
    });
    res.status(201).json(task);
  } catch (err) {
    next(err);
  }
}

async function updateTask(req, res, next) {
  try {
    const data = taskSchema.partial().parse(req.body);
    const task = await prisma.task.update({ where: { id: req.params.id, vehicleId: req.params.vehicleId }, data });
    res.json(task);
  } catch (err) {
    next(err);
  }
}

// "Erledigt": legt den Service-Eintrag an (inkl. Benachrichtigung) und
// verknüpft ihn mit der Aufgabe.
async function completeTask(req, res, next) {
  try {
    const { vehicleId, id } = req.params;
    const task = await prisma.task.findFirst({ where: { id, vehicleId } });
    if (!task) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
    if (task.serviceEntryId) return res.status(400).json({ error: 'Diese Arbeit wurde bereits eingetragen.' });

    const input = serviceSchema.parse({ type: task.title.slice(0, 100), notes: task.description, ...req.body });
    const service = await createServiceEntry(vehicleId, input, req.user);
    const updated = await prisma.task.update({ where: { id }, data: { status: 'DONE', serviceEntryId: service.id } });
    res.status(201).json({ task: updated, service });
  } catch (err) {
    next(err);
  }
}

async function deleteTask(req, res, next) {
  try {
    const task = await prisma.task.findFirst({ where: { id: req.params.id, vehicleId: req.params.vehicleId } });
    if (!task) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
    await prisma.task.delete({ where: { id: task.id } });
    if (task.attachmentId) {
      const photo = await prisma.attachment.findUnique({ where: { id: task.attachmentId } });
      if (photo) {
        await prisma.attachment.delete({ where: { id: photo.id } });
        await removeFiles([photo]);
      }
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

module.exports = { listTasks, createTask, reportDefect, updateTask, completeTask, deleteTask };
