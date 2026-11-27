'use client';

import { useEffect, useState } from 'react';
import Icon from '../Icon';
import { openAttachmentFile } from '../AttachmentViewer';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/format';

const CATEGORIES = {
  FAHRZEUGSCHEIN: 'Fahrzeugschein',
  VERSICHERUNG: 'Versicherung',
  PRUEFBERICHT: 'Prüfbericht (TÜV, Gas …)',
  RECHNUNG: 'Rechnung',
  SONSTIGES: 'Sonstiges',
};
const empty = { title: '', category: 'SONSTIGES', expiresAt: '' };

function Expiry({ date }) {
  if (!date) return null;
  const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
  const tone = days < 0 ? 'bg-red-100 text-red-700' : days <= 30 ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800';
  const text = days < 0 ? `abgelaufen am ${fmtDate(date)}` : `gültig bis ${fmtDate(date)}`;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tone}`}>{text}</span>;
}

export default function DocumentsTab({ vehicle, canEdit }) {
  const [docs, setDocs] = useState([]);
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/vehicles/${vehicle.id}/documents`;

  const load = () =>
    apiFetch(base)
      .then(setDocs)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('category', form.category);
      fd.append('expiresAt', form.expiresAt);
      fd.append('file', file);
      await apiFetch(base, { method: 'POST', body: fd, isForm: true });
      setForm(empty);
      setFile(null);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (doc) => {
    if (!confirm(`„${doc.title}“ löschen?`)) return;
    try {
      await apiFetch(`${base}/${doc.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-4 lg:max-w-4xl">
      {canEdit && (
        <button onClick={() => setShowForm((v) => !v)} className="btn-primary w-full md:w-auto">
          {showForm ? 'Abbrechen' : '+ Dokument'}
        </button>
      )}

      {showForm && (
        <form onSubmit={submit} className="card space-y-3">
          <div>
            <label className="label" htmlFor="doc-title">
              Titel
            </label>
            <input id="doc-title" className="input" required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="doc-cat">
                Art
              </label>
              <select id="doc-cat" className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {Object.entries(CATEGORIES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="doc-exp">
                Läuft ab am (optional)
              </label>
              <input id="doc-exp" type="date" className="input" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
              <p className="mt-1 text-xs text-gray-400">30 Tage vorher gibt es eine Erinnerung.</p>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="doc-file">
              Datei (Foto oder PDF)
            </label>
            <input id="doc-file" type="file" required accept="image/*,application/pdf" className="input" onChange={(e) => setFile(e.target.files[0] || null)} />
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? 'Lädt hoch…' : 'Speichern'}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <ul className="grid gap-3 md:grid-cols-2">
        {docs.map((d) => (
          <li key={d.id} className="card flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ink text-white">
              <Icon name="document" className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{d.title}</p>
              <p className="text-xs text-gray-500">{CATEGORIES[d.category] || d.category}</p>
              <div className="mt-1">
                <Expiry date={d.expiresAt} />
              </div>
              <div className="mt-2 flex gap-4 text-sm">
                <button onClick={() => openAttachmentFile(d.attachmentId)} className="text-brand-600">
                  Öffnen
                </button>
                {canEdit && (
                  <button onClick={() => remove(d)} className="text-red-600">
                    Löschen
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
        {docs.length === 0 && <li className="py-6 text-center text-sm text-gray-400 md:col-span-2">Noch keine Dokumente.</li>}
      </ul>
    </div>
  );
}
