// Komplett-Backup für Admins: konsistente Kopie der Datenbank, alle
// (verschlüsselten) Uploads und die Schlüssel - ohne die Schlüssel wären die
// Uploads wertlos. Weil damit alles offen liegt, wird das Passwort erneut geprüft.
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const argon2 = require('argon2');
const archiver = require('archiver');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { UPLOAD_DIR } = require('../services/storage.service');

const RESTORE_HINT = `Wiederherstellung (App vorher stoppen):
1. dev.db        -> in das Daten-Volume als /app/data/dev.db (alte dev.db-wal / dev.db-shm löschen)
2. secrets.json  -> in das Daten-Volume als /app/data/.secrets.json
3. uploads/      -> Inhalt in das Upload-Volume /app/uploads
4. App wieder starten.
Diese Datei enthält die Schlüssel zu allen Daten - sicher aufbewahren!
`;

async function downloadBackup(req, res, next) {
  let tmp;
  try {
    const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!(await argon2.verify(user.password, password))) {
      return res.status(400).json({ error: 'Das Passwort ist falsch.' });
    }

    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sb-backup-'));
    const dbCopy = path.join(tmp, 'dev.db');
    await prisma.$executeRawUnsafe(`VACUUM INTO '${dbCopy.replace(/'/g, "''")}'`);

    const secrets = {};
    for (const key of ['JWT_SECRET', 'UPLOAD_ENCRYPTION_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) {
      secrets[key] = process.env[key];
    }

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="servicebuch-backup-${date}.zip"`);
    res.setHeader('Cache-Control', 'no-store');

    const zip = archiver('zip', { zlib: { level: 6 } });
    const done = new Promise((resolve, reject) => {
      res.on('finish', resolve);
      res.on('close', resolve);
      zip.on('error', reject);
    });
    zip.pipe(res);
    zip.file(dbCopy, { name: 'dev.db' });
    zip.append(JSON.stringify(secrets, null, 2), { name: 'secrets.json' });
    zip.append(RESTORE_HINT, { name: 'LIESMICH.txt' });
    zip.directory(UPLOAD_DIR, 'uploads');
    await zip.finalize();
    await done;
  } catch (err) {
    next(err);
  } finally {
    if (tmp) await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { downloadBackup };
