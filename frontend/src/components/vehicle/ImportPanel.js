'use client';

import { useMemo, useRef, useState } from 'react';
import Icon from '../Icon';
import { apiFetch } from '../../lib/api';
import { fmtMoney } from '../../lib/format';

const COLUMN_LABEL = { type: 'Bezeichnung', cost: 'Betrag', date: 'Datum', mileage: 'Kilometer', workshop: 'Werkstatt', notes: 'Notiz' };

// Import einer Ausgaben-/Serviceliste aus Excel (.xlsx) oder CSV:
// 1) Datei wählen -> Vorschau (nichts wird gespeichert)
// 2) Zeilen prüfen/ergänzen (z.B. fehlendes Datum), Häkchen setzen
// 3) importieren -> werden als Service-Einträge angelegt
export default function ImportPanel({ vehicle, onDone, onClose }) {
  const fileRef = useRef(null);
  const [rows, setRows] = useState(null);
  const [info, setInfo] = useState(null);
  const [mileage, setMileage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const valid = (r) => !!r.date && r.cost != null && r.cost !== '' && Number(r.cost) >= 0 && r.type.trim();

  const upload = async (file) => {
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch(`/vehicles/${vehicle.id}/import/preview`, { method: 'POST', body: fd, isForm: true });
      setInfo(res);
      setRows(
        res.rows.map((r, i) => ({
          ...r,
          id: i,
          // Vollständige, noch nicht vorhandene Zeilen sind vorausgewählt.
          selected: !r.issues.length,
        }))
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const update = (id, patch) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const chosen = useMemo(() => (rows || []).filter((r) => r.selected && valid(r)), [rows]);
  const total = chosen.reduce((sum, r) => sum + Number(r.cost), 0);
  const incomplete = (rows || []).filter((r) => r.selected && !valid(r)).length;

  const commit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch(`/vehicles/${vehicle.id}/import/commit`, {
        method: 'POST',
        body: {
          mileage: mileage === '' ? 0 : Number(mileage),
          rows: chosen.map((r) => ({
            type: r.type.trim(),
            date: r.date,
            cost: Number(r.cost),
            mileage: r.mileage ?? undefined,
            workshop: r.workshop || undefined,
            notes: r.notes || undefined,
          })),
        },
      });
      onDone(res.imported);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const setAll = (selected) => setRows((prev) => prev.map((r) => ({ ...r, selected: selected && valid(r) && !r.duplicate })));

  return (
    <div className="card space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Ausgaben aus Excel/CSV importieren</h2>
          <p className="mt-1 text-sm text-gray-500">
            Die Tabelle braucht eine Kopfzeile, z. B. <em>Was gekauft? · Wie viel bezahlt? · Datum</em>. Die Spalten
            werden automatisch erkannt, andere Spalten daneben werden ignoriert.
          </p>
        </div>
        <button onClick={onClose} className="text-sm text-gray-500" aria-label="Schließen">
          ✕
        </button>
      </div>

      {!rows && (
        <div>
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn-primary inline-flex items-center gap-2">
            <Icon name="download" className="h-5 w-5 rotate-180" />
            {busy ? 'Wird gelesen…' : 'Datei auswählen (.xlsx / .csv)'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv,.txt"
            hidden
            onChange={(e) => e.target.files[0] && upload(e.target.files[0])}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {rows && (
        <>
          <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">
            {rows.length} Zeilen gelesen. Erkannte Spalten:{' '}
            {Object.entries(info.columns)
              .map(([k, idx]) => `${info.headers[idx]} → ${COLUMN_LABEL[k]}`)
              .join(' · ')}
            . Zeilen mit Hinweis sind nicht vorausgewählt – ergänze Datum/Betrag oder lass sie weg.
          </p>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button onClick={() => setAll(true)} className="text-brand-600">
              Alle gültigen auswählen
            </button>
            <button onClick={() => setAll(false)} className="text-gray-500">
              Alle abwählen
            </button>
          </div>

          <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-xl border border-gray-100">
            {rows.map((r) => (
              <li key={r.id} className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 p-3 md:grid-cols-[auto_1fr_9rem_7rem] ${r.selected ? '' : 'bg-gray-50/60'}`}>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  aria-label={`${r.type} importieren`}
                  checked={r.selected}
                  disabled={!valid(r)}
                  onChange={(e) => update(r.id, { selected: e.target.checked })}
                />
                <div className="min-w-0">
                  <input
                    className="input !py-1.5"
                    aria-label="Bezeichnung"
                    value={r.type}
                    maxLength={100}
                    onChange={(e) => update(r.id, { type: e.target.value })}
                  />
                  {r.issues.length > 0 && (
                    <p className="mt-1 text-xs text-amber-700">
                      Zeile {r.row}: {r.issues.join(' · ')}
                    </p>
                  )}
                </div>
                <div className="col-start-2 grid grid-cols-2 gap-2 md:col-start-auto md:contents">
                  <input
                    type="date"
                    className={`input !py-1.5 ${r.date ? '' : 'border-amber-400'}`}
                    aria-label="Datum"
                    value={r.date || ''}
                    onChange={(e) =>
                      update(r.id, { date: e.target.value || null, selected: r.selected || (!!e.target.value && r.cost != null) })
                    }
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    className={`input !py-1.5 ${r.cost == null || r.cost === '' ? 'border-amber-400' : ''}`}
                    aria-label="Betrag in Euro"
                    value={r.cost ?? ''}
                    onChange={(e) => update(r.id, { cost: e.target.value === '' ? null : e.target.value })}
                  />
                </div>
              </li>
            ))}
          </ul>

          <div className="grid gap-3 md:grid-cols-2 md:items-end">
            <div>
              <label className="label" htmlFor="import-km">
                Kilometerstand der Einträge (optional)
              </label>
              <input
                id="import-km"
                className="input"
                type="number"
                min="0"
                inputMode="numeric"
                autoComplete="off"
                placeholder="unbekannt"
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
              />
              <p className="mt-1 text-xs text-gray-400">
                Wird nur an den Einträgen vermerkt. Der aktuelle Kilometerstand des Fahrzeugs ändert sich durch den
                Import nicht, und es werden keine Benachrichtigungen verschickt.
              </p>
            </div>
            <div className="text-sm text-gray-600 md:text-right">
              <p>
                <strong>{chosen.length}</strong> Einträge ausgewählt · Summe <strong>{fmtMoney(total)}</strong>
              </p>
              {incomplete > 0 && <p className="text-xs text-amber-700">{incomplete} ausgewählte Zeile(n) unvollständig – bitte ergänzen.</p>}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={commit} disabled={busy || chosen.length === 0 || incomplete > 0} className="btn-primary">
              {busy ? 'Importiere…' : `${chosen.length} Einträge importieren`}
            </button>
            <button
              onClick={() => {
                setRows(null);
                setInfo(null);
              }}
              disabled={busy}
              className="btn-secondary"
            >
              Andere Datei
            </button>
          </div>
        </>
      )}
    </div>
  );
}
