'use client';

import { useState } from 'react';
import { apiFetch } from '../../lib/api';
import { fmtDate, fmtMoney } from '../../lib/format';

const today = () => new Date().toISOString().slice(0, 10);
const emptyPart = { name: '', partNumber: '', manufacturer: '', quantity: '1', price: '' };

export const partsTotal = (parts) => parts.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.price) || 0), 0);

// Teileliste im Formular eines Service-Eintrags.
export function PartsEditor({ parts, onChange, onUseTotal }) {
  const set = (i, patch) => onChange(parts.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const total = partsTotal(parts);
  const field = (i, key, label, extra = {}) => (
    <input
      aria-label={`${label} (Teil ${i + 1})`}
      placeholder={label}
      className="input !px-2 !py-1.5 text-sm"
      value={parts[i][key] ?? ''}
      onChange={(e) => set(i, { [key]: e.target.value })}
      {...extra}
    />
  );

  return (
    <div>
      <p className="label">Verbaute Teile (optional)</p>
      <div className="space-y-2">
        {parts.map((p, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-gray-200 p-2">
            <div className="flex gap-2">
              <div className="flex-1">{field(i, 'name', 'Bezeichnung', { required: true, maxLength: 150 })}</div>
              <button type="button" onClick={() => onChange(parts.filter((_, j) => j !== i))} className="px-2 text-red-600" aria-label="Teil entfernen">
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {field(i, 'manufacturer', 'Hersteller', { maxLength: 80 })}
              {field(i, 'partNumber', 'Teilenummer', { maxLength: 80 })}
              {field(i, 'quantity', 'Anzahl', { type: 'number', min: '0.01', step: 'any' })}
              {field(i, 'price', 'Einzelpreis €', { type: 'number', min: '0', step: '0.01' })}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
        <button type="button" onClick={() => onChange([...parts, { ...emptyPart }])} className="text-brand-600">
          + Teil hinzufügen
        </button>
        {total > 0 && (
          <button type="button" onClick={() => onUseTotal(Math.round(total * 100) / 100)} className="text-gray-500">
            Teilesumme {fmtMoney(total)} als Kosten übernehmen
          </button>
        )}
      </div>
    </div>
  );
}

// Teile und Arbeitszeit auf der Karte eines Eintrags.
export function PartsSummary({ service }) {
  if (!service.parts?.length && !service.laborHours) return null;
  return (
    <div className="mt-2 text-xs text-gray-600">
      {service.laborHours ? <p>Arbeitszeit: {String(service.laborHours).replace('.', ',')} Std.</p> : null}
      {service.parts?.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">{service.parts.length} Teil(e)</summary>
          <ul className="mt-1 space-y-0.5">
            {service.parts.map((p) => (
              <li key={p.id}>
                {p.quantity !== 1 ? `${p.quantity}× ` : ''}
                {p.name}
                {p.manufacturer ? ` · ${p.manufacturer}` : ''}
                {p.partNumber ? ` · Nr. ${p.partNumber}` : ''}
                {p.price != null ? ` · ${fmtMoney(p.price)}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export const paidSum = (s) => (s.payments || []).reduce((sum, p) => sum + p.amount, 0);

// Abrechnungsstatus, Zahlungen/Raten ansehen und erfassen.
export function PaymentBox({ vehicleId, service, canEdit, onChanged }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ amount: '', date: today(), note: '' });
  const [error, setError] = useState('');
  if (!service.billed) return null;

  const paid = paidSum(service);
  const rest = Math.max(0, Math.round(((service.cost || 0) - paid) * 100) / 100);
  const status = !service.cost
    ? { text: 'Abrechnung: Betrag fehlt', tone: 'bg-gray-100 text-gray-700' }
    : rest === 0
      ? { text: 'Bezahlt', tone: 'bg-green-100 text-green-800' }
      : paid > 0
        ? { text: `Teilweise bezahlt – offen ${fmtMoney(rest)}`, tone: 'bg-amber-100 text-amber-900' }
        : { text: `Offen: ${fmtMoney(rest)}`, tone: 'bg-red-50 text-red-700' };
  const base = `/vehicles/${vehicleId}/services/${service.id}/payments`;

  const run = async (fn) => {
    setError('');
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const add = (e) => {
    e.preventDefault();
    run(async () => {
      await apiFetch(base, { method: 'POST', body: { amount: Number(form.amount), date: form.date, note: form.note } });
      setForm({ amount: '', date: today(), note: '' });
    });
  };

  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((v) => !v)} className={`rounded-full px-3 py-1 text-xs font-bold ${status.tone}`}>
        {status.text} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl bg-gray-50 p-3 text-sm">
          {(service.payments || []).map((p) => (
            <div key={p.id} className="flex justify-between gap-2">
              <span>
                {fmtDate(p.date)} · {fmtMoney(p.amount)}
                {p.note ? ` · ${p.note}` : ''}
              </span>
              {canEdit && (
                <button onClick={() => confirm('Zahlung entfernen?') && run(() => apiFetch(`${base}/${p.id}`, { method: 'DELETE' }))} className="text-xs text-red-600">
                  Entfernen
                </button>
              )}
            </div>
          ))}
          {canEdit && rest > 0 && (
            <form onSubmit={add} className="grid grid-cols-2 gap-2">
              <input aria-label="Betrag" type="number" min="0.01" step="0.01" required placeholder={`Betrag (offen ${rest})`} className="input !px-2 !py-1.5" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              <input aria-label="Zahlungsdatum" type="date" required className="input !px-2 !py-1.5" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <input aria-label="Notiz" placeholder="Notiz, z. B. Rate 2 bar" maxLength={200} className="input !px-2 !py-1.5" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              <button type="submit" className="btn-primary !py-1.5">
                Zahlung erfassen
              </button>
            </form>
          )}
          {error && <p className="text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
