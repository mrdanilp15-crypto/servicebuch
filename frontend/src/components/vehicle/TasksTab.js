'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '../Icon';
import { ImageThumb } from '../AttachmentViewer';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/format';

const STATUS = {
  OPEN: { label: 'Offen', badge: 'bg-brand-50 text-brand-700' },
  IN_PROGRESS: { label: 'In Arbeit', badge: 'bg-amber-100 text-amber-900' },
  DONE: { label: 'Erledigt', badge: 'bg-green-100 text-green-800' },
};

const today = () => new Date().toISOString().slice(0, 10);

// Offene Arbeiten am Fahrzeug. "Mangel melden" dürfen alle mit Zugriff (auch
// der Besitzer als Betrachter); Status ändern und erledigen nur Bearbeiter.
export default function TasksTab({ vehicle, canEdit, onVehicleChange }) {
  const [tasks, setTasks] = useState([]);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(null); // 'task' | 'report'
  const [form, setForm] = useState({ title: '', description: '' });
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { id, date, mileage, cost, notify }
  const [showDone, setShowDone] = useState(false);
  const [message, setMessage] = useState('');
  const fileRef = useRef(null);
  const base = `/vehicles/${vehicle.id}`;

  const load = () =>
    apiFetch(`${base}/tasks`)
      .then(setTasks)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const run = async (fn, okText = '') => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      await load();
      setMessage(okText);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const open = (next) => {
    setMode(mode === next ? null : next);
    setForm({ title: '', description: '' });
    setPhoto(null);
    setError('');
  };

  const submit = (e) => {
    e.preventDefault();
    const report = mode === 'report';
    run(async () => {
      if (report) {
        const fd = new FormData();
        fd.append('title', form.title);
        if (form.description) fd.append('description', form.description);
        if (photo) fd.append('photo', photo);
        await apiFetch(`${base}/report`, { method: 'POST', body: fd, isForm: true });
      } else {
        await apiFetch(`${base}/tasks`, { method: 'POST', body: form });
      }
      setMode(null);
    }, report ? 'Mangel gemeldet – die Werkstatt wurde benachrichtigt.' : '');
  };

  const complete = (e) => {
    e.preventDefault();
    run(async () => {
      await apiFetch(`${base}/tasks/${done.id}/complete`, {
        method: 'POST',
        body: {
          date: done.date,
          mileage: done.mileage === '' ? 0 : Number(done.mileage),
          cost: done.cost === '' ? 0 : Number(done.cost),
          notify: done.notify,
        },
      });
      setDone(null);
      onVehicleChange?.();
    }, 'Erledigt und als Service-Eintrag gespeichert.');
  };

  const visible = tasks.filter((t) => showDone || t.status !== 'DONE');
  const doneCount = tasks.filter((t) => t.status === 'DONE').length;

  return (
    <div className="space-y-4 lg:max-w-4xl">
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <button onClick={() => open('task')} className="btn-primary flex-1 whitespace-nowrap md:flex-none">
            + Arbeit
          </button>
        )}
        <button onClick={() => open('report')} className={`${canEdit ? 'btn-secondary' : 'btn-primary'} flex-1 md:flex-none`}>
          Mangel melden
        </button>
      </div>

      {mode && (
        <form onSubmit={submit} className="card space-y-3">
          <h2 className="font-semibold">{mode === 'report' ? 'Mangel melden' : 'Neue offene Arbeit'}</h2>
          <div>
            <label className="label" htmlFor="task-title">
              {mode === 'report' ? 'Was ist los?' : 'Was ist zu tun?'}
            </label>
            <input
              id="task-title"
              className="input"
              required
              maxLength={150}
              autoFocus
              placeholder={mode === 'report' ? 'z. B. Geräusch vorne links' : 'z. B. Bremsschlauch tauschen'}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="task-desc">
              Details (optional)
            </label>
            <textarea
              id="task-desc"
              className="input"
              rows={2}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          {mode === 'report' && (
            <div>
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary inline-flex items-center gap-2">
                <Icon name="camera" className="h-5 w-5" />
                {photo ? photo.name : 'Foto hinzufügen'}
              </button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => setPhoto(e.target.files[0] || null)} />
            </div>
          )}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? 'Speichern…' : mode === 'report' ? 'Melden' : 'Speichern'}
          </button>
        </form>
      )}

      {message && (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <ul className="space-y-3">
        {visible.map((t) => (
          <li key={t.id} className="card">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {t.title}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[t.status].badge}`}>
                    {STATUS[t.status].label}
                  </span>
                  {t.source === 'REPORT' && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">Gemeldet</span>
                  )}
                </p>
                {t.description && <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{t.description}</p>}
                <p className="mt-1 text-xs text-gray-400">
                  {fmtDate(t.createdAt)}
                  {t.createdByName ? ` · von ${t.createdByName}` : ''}
                </p>
              </div>
              {t.attachmentId && <ImageThumb attachmentId={t.attachmentId} name={t.title} className="h-16 w-16" />}
            </div>

            {canEdit && (
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                {t.status === 'OPEN' && (
                  <button onClick={() => run(() => apiFetch(`${base}/tasks/${t.id}`, { method: 'PUT', body: { status: 'IN_PROGRESS' } }))} className="text-brand-600">
                    In Arbeit nehmen
                  </button>
                )}
                {t.status !== 'DONE' && (
                  <button
                    onClick={() => setDone({ id: t.id, date: today(), mileage: String(vehicle.currentMileage || ''), cost: '', notify: true })}
                    className="font-semibold text-green-700"
                  >
                    Erledigt…
                  </button>
                )}
                <button
                  onClick={() => confirm('Diese Arbeit löschen?') && run(() => apiFetch(`${base}/tasks/${t.id}`, { method: 'DELETE' }))}
                  className="text-red-600"
                >
                  Löschen
                </button>
              </div>
            )}

            {done?.id === t.id && (
              <form onSubmit={complete} className="mt-3 space-y-3 rounded-xl bg-brand-50 p-3">
                <p className="text-sm font-semibold">Als Service-Eintrag speichern</p>
                <div className="grid grid-cols-3 gap-2">
                  <input aria-label="Datum" type="date" required className="input !px-2" value={done.date} onChange={(e) => setDone({ ...done, date: e.target.value })} />
                  <input aria-label="Kilometerstand" type="number" min="0" placeholder="km" className="input !px-2" value={done.mileage} onChange={(e) => setDone({ ...done, mileage: e.target.value })} />
                  <input aria-label="Kosten in Euro" type="number" min="0" step="0.01" placeholder="€" className="input !px-2" value={done.cost} onChange={(e) => setDone({ ...done, cost: e.target.value })} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={done.notify} onChange={(e) => setDone({ ...done, notify: e.target.checked })} />
                  Andere Zugeordnete benachrichtigen
                </label>
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className="btn-primary !py-2 text-sm">
                    Fertig
                  </button>
                  <button type="button" onClick={() => setDone(null)} className="btn-secondary !py-2 text-sm">
                    Abbrechen
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
        {visible.length === 0 && <li className="py-6 text-center text-sm text-gray-400">Keine offenen Arbeiten.</li>}
      </ul>

      {doneCount > 0 && (
        <button onClick={() => setShowDone((v) => !v)} className="text-sm text-gray-500">
          {showDone ? 'Erledigte ausblenden' : `${doneCount} erledigte anzeigen`}
        </button>
      )}
    </div>
  );
}
