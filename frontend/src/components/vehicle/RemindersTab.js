'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { fmtDate, fmtKm } from '../../lib/format';

const TYPE_LABELS = {
  TUEV: 'TÜV / HU',
  OEL: 'Ölwechsel',
  SERVICE_INTERVAL: 'Inspektion / Service',
  KM_INTERVAL: 'Kilometerstand-Intervall',
  REIFEN: 'Reifenwechsel',
  BREMSEN: 'Bremsen',
  ZAHNRIEMEN: 'Zahnriemen',
  KLIMAANLAGE: 'Klimaanlage-Service',
  BATTERIE: 'Batterie',
  LUFTFILTER: 'Luftfilter',
  KUPPLUNG: 'Kupplung',
  CUSTOM: 'Sonstige Erinnerung',
};

const emptyForm = {
  type: 'OEL',
  label: '',
  mode: 'interval', // 'interval' = ab jetzt berechnen, 'fixed' = festes Datum/km
  intervalMonths: '',
  intervalKm: '',
  dueDate: '',
  dueMileage: '',
};

// Zeigt, wie weit die Fälligkeit noch entfernt (oder überschritten) ist - bezogen
// auf den aktuellen Kilometerstand des Fahrzeugs.
function ReminderStatus({ rule, currentMileage }) {
  const parts = [];
  let overdue = false;
  if (rule.dueMileage != null) {
    const left = rule.dueMileage - currentMileage;
    if (left <= 0) {
      overdue = true;
      parts.push(`${fmtKm(-left)} überschritten`);
    } else {
      parts.push(`noch ${fmtKm(left)}`);
    }
  }
  if (rule.dueDate) {
    const days = Math.ceil((new Date(rule.dueDate).getTime() - Date.now()) / 86400000);
    if (days < 0) {
      overdue = true;
      parts.push(`${-days} Tage überfällig`);
    } else {
      parts.push(days === 0 ? 'heute fällig' : `noch ${days} Tage`);
    }
  }
  if (!parts.length) return null;

  // Wie viel des Intervalls ist schon verbraucht? Nur bei Intervall-Erinnerungen.
  let used = null;
  if (rule.dueMileage != null && rule.intervalKm) used = 1 - (rule.dueMileage - currentMileage) / rule.intervalKm;
  if (rule.dueDate && rule.intervalMonths) {
    const byDate = 1 - (new Date(rule.dueDate).getTime() - Date.now()) / (rule.intervalMonths * 30.44 * 86400000);
    used = used == null ? byDate : Math.max(used, byDate);
  }
  const pct = used == null ? null : Math.round(Math.min(1, Math.max(0.03, used)) * 100);

  return (
    <>
      <p className={`text-xs font-medium ${overdue ? 'text-red-600' : 'text-green-700'}`}>{parts.join(' · ')}</p>
      {pct != null && (
        <div className="my-1.5 h-2 w-full overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`${pct} % des Intervalls verbraucht`}>
          <div className={`fill-bar h-full rounded-full ${overdue ? 'bg-red-600' : 'bg-brand-500'}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </>
  );
}

export default function RemindersTab({ vehicle, canEdit = true, onVehicleChange }) {
  const [rules, setRules] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');

  const load = () =>
    apiFetch(`/vehicles/${vehicle.id}/reminders`)
      .then(setRules)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    onVehicleChange?.(); // aktuellen Kilometerstand frisch holen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');

    const intervalMonths = form.intervalMonths ? Number(form.intervalMonths) : null;
    const intervalKm = form.intervalKm ? Number(form.intervalKm) : null;
    const interval = form.mode === 'interval';

    if (interval ? !intervalMonths && !intervalKm : !form.dueDate && !form.dueMileage) {
      setError('Bitte mindestens ein Fälligkeitskriterium angeben (Intervall oder festes Datum/km).');
      return;
    }

    try {
      await apiFetch(`/vehicles/${vehicle.id}/reminders`, {
        method: 'POST',
        body: {
          type: form.type,
          label: form.label || TYPE_LABELS[form.type],
          // Intervall: Der Server rechnet ab heute bzw. ab dem AKTUELLEN
          // Kilometerstand (nicht ab einem evtl. veralteten Wert dieser Seite).
          ...(interval
            ? { fromNow: true, intervalMonths, intervalKm }
            : { dueDate: form.dueDate || null, dueMileage: form.dueMileage ? Number(form.dueMileage) : null }),
        },
      });
      setForm(emptyForm);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (id) => {
    if (!confirm('Erinnerung löschen?')) return;
    try {
      await apiFetch(`/vehicles/${vehicle.id}/reminders/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleActive = async (rule) => {
    try {
      await apiFetch(`/vehicles/${vehicle.id}/reminders/${rule.id}`, {
        method: 'PUT',
        body: { active: !rule.active },
      });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <button onClick={() => setShowForm((s) => !s)} className="btn-primary w-full md:w-auto md:max-w-2xl">
          {showForm ? 'Abbrechen' : '+ Erinnerung hinzufügen'}
        </button>
      )}
      {!showForm && error && <p className="text-sm text-red-600">{error}</p>}

      {showForm && (
        <form onSubmit={submit} className="card space-y-3 md:max-w-2xl">
          <div>
            <label className="label">Wofür?</label>
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Beschreibung (optional)</label>
            <input
              className="input"
              placeholder={TYPE_LABELS[form.type]}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </div>

          <div>
            <label className="label">Fälligkeit</label>
            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, mode: 'interval' })}
                className={`flex-1 rounded-xl py-2 text-sm font-medium ${
                  form.mode === 'interval' ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'
                }`}
              >
                Intervall ab jetzt
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, mode: 'fixed' })}
                className={`flex-1 rounded-xl py-2 text-sm font-medium ${
                  form.mode === 'fixed' ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600'
                }`}
              >
                Festes Datum / km
              </button>
            </div>

            {form.mode === 'interval' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Alle X Monate</label>
                  <input
                    className="input"
                    type="number"
                    autoComplete="off"
                    placeholder="z. B. 12"
                    value={form.intervalMonths}
                    onChange={(e) => setForm({ ...form, intervalMonths: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Alle X km</label>
                  <input
                    className="input"
                    type="number"
                    autoComplete="off"
                    placeholder="z. B. 15000"
                    value={form.intervalKm}
                    onChange={(e) => setForm({ ...form, intervalKm: e.target.value })}
                  />
                </div>
                <p className="col-span-2 text-xs text-gray-400">
                  Wird ab heute bzw. ab dem aktuellen Kilometerstand ({fmtKm(vehicle.currentMileage)})
                  berechnet.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Fälliges Datum</label>
                  <input
                    className="input"
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Fälliger km-Stand</label>
                  <input
                    className="input"
                    type="number"
                    autoComplete="off"
                    value={form.dueMileage}
                    onChange={(e) => setForm({ ...form, dueMileage: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" className="btn-primary w-full">
            Speichern
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {rules.map((r) => (
          <div key={r.id} className={`card flex flex-wrap items-center justify-between gap-2 ${!r.active ? 'opacity-50' : ''}`}>
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">{r.label}</p>
              <p className="text-xs text-gray-500">
                {TYPE_LABELS[r.type] || r.type}
                {r.dueDate ? ` · fällig ${fmtDate(r.dueDate)}` : ''}
                {r.dueMileage ? ` · ${fmtKm(r.dueMileage)}` : ''}
              </p>
              {r.active && <ReminderStatus rule={r} currentMileage={vehicle.currentMileage} />}
              {(r.intervalMonths || r.intervalKm) && (
                <p className="text-xs text-gray-400">
                  Intervall: {r.intervalMonths ? `alle ${r.intervalMonths} Monate` : ''}
                  {r.intervalMonths && r.intervalKm ? ' / ' : ''}
                  {r.intervalKm ? `alle ${fmtKm(r.intervalKm)}` : ''}
                </p>
              )}
            </div>
            {canEdit && (
              <div className="flex gap-3 text-xs shrink-0">
                <button onClick={() => toggleActive(r)} className="text-brand-600">
                  {r.active ? 'Pausieren' : 'Aktivieren'}
                </button>
                <button onClick={() => remove(r.id)} className="text-red-600">
                  Löschen
                </button>
              </div>
            )}
          </div>
        ))}
        {rules.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-6 md:col-span-2">Keine Erinnerungen angelegt.</p>
        )}
      </div>
    </div>
  );
}
