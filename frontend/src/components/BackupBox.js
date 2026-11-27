'use client';

import { useState } from 'react';
import { downloadFile } from '../lib/api';

// Komplett-Backup (nur Admin): Datenbank, Uploads und Schlüssel als ZIP.
export default function BackupBox() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ ok: true, text: '' });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage({ ok: true, text: '' });
    try {
      await downloadFile('/admin/backup', 'servicebuch-backup.zip', { method: 'POST', body: { password } });
      setPassword('');
      setMessage({ ok: true, text: 'Backup heruntergeladen. Sicher aufbewahren – es enthält alle Daten und Schlüssel.' });
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-semibold">Backup</h2>
      <p className="text-sm text-gray-600">
        Lädt Datenbank, Fotos/Rechnungen und die Schlüssel als eine ZIP-Datei herunter. Die Datei enthält alles – bewahre
        sie sicher auf (nicht in einer offenen Cloud). Die Anleitung zum Zurückspielen liegt in der ZIP.
      </p>
      <div>
        <label className="label" htmlFor="backup-pw">
          Zur Bestätigung dein Passwort
        </label>
        <input id="backup-pw" type="password" required autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {message.text && <p className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn-primary">
        {busy ? 'Wird erstellt…' : 'Backup herunterladen'}
      </button>
    </form>
  );
}
