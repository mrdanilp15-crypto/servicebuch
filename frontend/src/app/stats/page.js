'use client';

import { useEffect, useState } from 'react';
import Header from '../../components/Header';
import CountUp from '../../components/CountUp';
import { apiFetch, downloadFile } from '../../lib/api';
import { fmtMoney, fmtMoneyRound } from '../../lib/format';

function Kpi({ label, children, hint, dark = false, delay = 0 }) {
  return (
    <div className={`card ${dark ? 'card-dark' : ''}`} style={{ animationDelay: `${delay}ms` }}>
      <p className="cap">{label}</p>
      <p className="text-3xl font-extrabold tracking-tight">{children}</p>
      <p className={`text-xs ${dark ? 'text-white/60' : 'text-gray-500'}`}>{hint}</p>
    </div>
  );
}

// Waagerechte Balken: Länge relativ zum größten Wert.
function Bars({ rows, labelOf, valueOf }) {
  const max = Math.max(...rows.map(valueOf), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={labelOf(r)}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words font-medium">{labelOf(r)}</span>
            <span className="shrink-0 font-semibold">{fmtMoney(valueOf(r))}</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-gray-200">
            <div className="fill-bar h-full rounded-full bg-brand-500" style={{ width: `${Math.max(2, (valueOf(r) / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function StatsPage() {
  const [vehicleId, setVehicleId] = useState('');
  const [year, setYear] = useState('');
  const [data, setData] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/vehicles')
      .then(setVehicles)
      .catch(() => {});
  }, []);

  const query = new URLSearchParams({ ...(vehicleId && { vehicleId }), ...(year && { year }) }).toString();

  useEffect(() => {
    setData(null);
    apiFetch(`/stats${query ? `?${query}` : ''}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [query]);

  const exportCsv = async () => {
    setBusy(true);
    setError('');
    try {
      await downloadFile(`/stats/export.csv${query ? `?${query}` : ''}`, 'Servicebuch-Kosten.csv');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const o = data?.overall;
  const partShare = o && o.total > 0 ? Math.round((o.partsCost / o.total) * 100) : 0;

  return (
    <div>
      <Header title="Auswertung" />
      <div className="space-y-4 p-4 md:p-6 lg:p-8">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[10rem] flex-1 md:max-w-xs">
            <label className="label" htmlFor="st-vehicle">
              Fahrzeug
            </label>
            <select id="st-vehicle" className="input" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">Alle Fahrzeuge</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.make} {v.model} ({v.licensePlate})
                </option>
              ))}
            </select>
          </div>
          <div className="w-32">
            <label className="label" htmlFor="st-year">
              Jahr
            </label>
            <select id="st-year" className="input" value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">Alle</option>
              {(data?.years || []).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <button onClick={exportCsv} disabled={busy} className="btn-secondary">
            {busy ? 'Wird erstellt…' : 'Als CSV exportieren'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {!data && !error && <p className="text-gray-500">Lade Auswertung…</p>}

        {o && o.count === 0 && <p className="card text-center text-gray-500">Für diese Auswahl gibt es noch keine Einträge.</p>}

        {o && o.count > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:gap-4">
              <Kpi dark label="Gesamtkosten" hint={`${o.count} Einträge`}>
                <CountUp value={Math.round(o.total)} format={fmtMoneyRound} />
              </Kpi>
              <Kpi label="Pro Monat" hint="im Schnitt" delay={60}>
                <CountUp value={Math.round(o.perMonth)} format={fmtMoneyRound} />
              </Kpi>
              <Kpi label="Pro 100 km" hint={o.per100km == null ? 'zu wenig Kilometerdaten' : `${o.kmSpan.toLocaleString('de-DE')} km belegt`} delay={120}>
                {o.per100km == null ? '–' : fmtMoney(o.per100km)}
              </Kpi>
              <Kpi label="Teileanteil" hint={`Teile ${fmtMoneyRound(o.partsCost)} · Rest ${fmtMoneyRound(o.otherCost)}`} delay={180}>
                {o.partsCost > 0 ? `${partShare} %` : '–'}
              </Kpi>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card">
                <h2 className="mb-3 font-semibold">Kosten nach Art</h2>
                <Bars rows={o.byCategory} labelOf={(r) => r.name} valueOf={(r) => r.cost} />
                <p className="mt-3 text-xs text-gray-400">Die Zuordnung ergibt sich aus der Bezeichnung des Eintrags (z. B. „Bremsen“, „Ölwechsel“).</p>
              </div>
              <div className="card">
                <h2 className="mb-3 font-semibold">Kosten pro Jahr</h2>
                <Bars rows={o.byYear} labelOf={(r) => String(r.year)} valueOf={(r) => r.cost} />
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card">
                <h2 className="mb-3 font-semibold">Die 5 teuersten Einträge</h2>
                <ul className="divide-y">
                  {o.top.map((t) => (
                    <li key={t.id} className="flex justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 break-words">
                        <span className="font-semibold">{t.type}</span>
                        <span className="block text-xs text-gray-500">{new Date(t.date).toLocaleDateString('de-DE', { timeZone: 'UTC' })}</span>
                      </span>
                      <span className="shrink-0 font-semibold">{fmtMoney(t.cost)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {data.vehicles.length > 1 && (
                <div className="card">
                  <h2 className="mb-3 font-semibold">Fahrzeuge im Vergleich</h2>
                  <ul className="divide-y">
                    {data.vehicles
                      .filter((v) => v.count > 0)
                      .sort((a, b) => b.total - a.total)
                      .map((v) => (
                        <li key={v.id} className="py-2 text-sm">
                          <div className="flex justify-between gap-3">
                            <span className="min-w-0 break-words font-semibold">
                              {v.label} <span className="font-normal text-gray-500">({v.plate})</span>
                            </span>
                            <span className="shrink-0 font-semibold">{fmtMoney(v.total)}</span>
                          </div>
                          <p className="text-xs text-gray-500">
                            {v.count} Einträge · {fmtMoneyRound(v.perMonth)}/Monat
                            {v.per100km != null ? ` · ${fmtMoney(v.per100km)} pro 100 km` : ''}
                          </p>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
