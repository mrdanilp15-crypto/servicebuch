'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '../../components/Header';
import CountUp from '../../components/CountUp';
import { apiFetch, downloadFile } from '../../lib/api';
import { fmtDate, fmtMoney, fmtMoneyRound } from '../../lib/format';

function Kpi({ label, children, hint, dark = false, delay = 0 }) {
  return (
    <div className={`card ${dark ? 'card-dark' : ''}`} style={{ animationDelay: `${delay}ms` }}>
      <p className="cap">{label}</p>
      <p className="text-3xl font-extrabold tracking-tight">{children}</p>
      <p className={`text-xs ${dark ? 'text-white/60' : 'text-gray-500'}`}>{hint}</p>
    </div>
  );
}

// Antippbarer Balken: Länge relativ zum größten Wert. "active" hebt die gewählte
// Zeile hervor, "open" zeigt den Pfeil nach unten (aufgeklappt).
function BarRow({ label, value, max, active = false, open = null, onClick, children }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={open === null ? active : undefined}
        aria-expanded={open === null ? undefined : open}
        className={`!m-0 block w-full rounded-xl px-2 py-1.5 text-left transition hover:bg-gray-100 ${active || open ? 'bg-brand-50 ring-1 ring-brand-500' : ''}`}
      >
        <span className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 break-words font-medium">{label}</span>
          <span className="flex shrink-0 items-baseline gap-2 font-semibold">
            {fmtMoney(value)}
            <span aria-hidden="true" className={`text-xs text-gray-400 transition ${open ? 'rotate-90' : ''}`}>
              ›
            </span>
          </span>
        </span>
        <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-gray-200">
          <span className="fill-bar block h-full rounded-full bg-brand-500" style={{ width: `${Math.max(2, (value / max) * 100)}%` }} />
        </span>
      </button>
      {children}
    </li>
  );
}

function Chip({ children, onClear }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-white">
      {children}
      <button type="button" onClick={onClear} aria-label="Filter entfernen" className="!m-0 !min-h-0 !p-0 pl-1 text-white/70 hover:text-white">
        ✕
      </button>
    </span>
  );
}

export default function StatsPage() {
  const [vehicleId, setVehicleId] = useState('');
  const [year, setYear] = useState('');
  const [openCategory, setOpenCategory] = useState('');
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
    setOpenCategory('');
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

  const toggleYear = (y) => setYear((cur) => (cur === String(y) ? '' : String(y)));
  const toggleVehicle = (id) => setVehicleId((cur) => (cur === id ? '' : id));

  const o = data?.overall;
  const partShare = o && o.total > 0 ? Math.round((o.partsCost / o.total) * 100) : 0;
  const vehicleLabel = (id) => {
    const v = data?.vehicles.find((x) => x.id === id);
    return v ? `${v.label} (${v.plate})` : '';
  };
  const picked = vehicles.find((v) => v.id === vehicleId);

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

        {(picked || year) && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">Filter:</span>
            {picked && <Chip onClear={() => setVehicleId('')}>{picked.make} {picked.model}</Chip>}
            {year && <Chip onClear={() => setYear('')}>{year}</Chip>}
          </div>
        )}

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

            <p className="text-xs text-gray-500">Tipp: Tippe auf eine Zeile – Kategorien klappen auf, Jahre und Fahrzeuge filtern die Seite.</p>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card">
                <h2 className="mb-2 font-semibold">Kosten nach Art</h2>
                <ul className="space-y-1">
                  {o.byCategory.map((c) => {
                    const isOpen = openCategory === c.name;
                    const rows = o.entries.filter((e) => e.category === c.name);
                    return (
                      <BarRow
                        key={c.name}
                        label={c.name}
                        value={c.cost}
                        max={o.byCategory[0].cost}
                        open={isOpen}
                        onClick={() => setOpenCategory(isOpen ? '' : c.name)}
                      >
                        {isOpen && (
                          <ul className="mx-2 mt-1 divide-y rounded-xl border border-gray-200 bg-surface">
                            {rows.map((e) => (
                              <li key={e.id}>
                                <Link href={`/vehicles/${e.vehicleId}?tab=services`} className="flex items-start justify-between gap-3 px-3 py-2 text-sm hover:bg-gray-100">
                                  <span className="min-w-0 break-words">
                                    <span className="font-semibold">{e.type}</span>
                                    <span className="block text-xs text-gray-500">
                                      {fmtDate(e.date)}
                                      {data.vehicles.length > 1 ? ` · ${vehicleLabel(e.vehicleId)}` : ''}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-semibold">{fmtMoney(e.cost)} ›</span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </BarRow>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-gray-400">Die Zuordnung ergibt sich aus der Bezeichnung des Eintrags (z. B. „Bremsen“, „Ölwechsel“).</p>
              </div>

              <div className="card">
                <h2 className="mb-2 font-semibold">Kosten pro Jahr</h2>
                <ul className="space-y-1">
                  {data.yearTotals.map((y) => (
                    <BarRow
                      key={y.year}
                      label={String(y.year)}
                      value={y.cost}
                      max={Math.max(...data.yearTotals.map((t) => t.cost), 1)}
                      active={year === String(y.year)}
                      onClick={() => toggleYear(y.year)}
                    />
                  ))}
                </ul>
                <p className="mt-3 text-xs text-gray-400">Antippen zeigt nur dieses Jahr, nochmal antippen hebt den Filter auf.</p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card">
                <h2 className="mb-2 font-semibold">Die 5 teuersten Einträge</h2>
                <ul className="divide-y">
                  {o.top.map((t) => (
                    <li key={t.id}>
                      <Link href={`/vehicles/${t.vehicleId}?tab=services`} className="flex justify-between gap-3 rounded-lg px-1 py-2 text-sm hover:bg-gray-100">
                        <span className="min-w-0 break-words">
                          <span className="font-semibold">{t.type}</span>
                          <span className="block text-xs text-gray-500">
                            {fmtDate(t.date)}
                            {data.vehicles.length > 1 ? ` · ${vehicleLabel(t.vehicleId)}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold">{fmtMoney(t.cost)} ›</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              {data.vehicles.length > 1 && (
                <div className="card">
                  <h2 className="mb-2 font-semibold">Fahrzeuge im Vergleich</h2>
                  <ul className="space-y-1">
                    {data.vehicles
                      .filter((v) => v.count > 0)
                      .sort((a, b) => b.total - a.total)
                      .map((v) => (
                        <li key={v.id} className={`rounded-xl px-2 py-1.5 ${vehicleId === v.id ? 'bg-brand-50 ring-1 ring-brand-500' : ''}`}>
                          <button type="button" onClick={() => toggleVehicle(v.id)} aria-pressed={vehicleId === v.id} className="!m-0 block w-full text-left">
                            <span className="flex justify-between gap-3 text-sm">
                              <span className="min-w-0 break-words font-semibold">
                                {v.label} <span className="font-normal text-gray-500">({v.plate})</span>
                              </span>
                              <span className="shrink-0 font-semibold">{fmtMoney(v.total)}</span>
                            </span>
                            <span className="block text-xs text-gray-500">
                              {v.count} Einträge · {fmtMoneyRound(v.perMonth)}/Monat
                              {v.per100km != null ? ` · ${fmtMoney(v.per100km)} pro 100 km` : ''}
                            </span>
                          </button>
                          <Link href={`/vehicles/${v.id}`} className="mt-1 inline-block text-xs text-brand-600">
                            Fahrzeug öffnen →
                          </Link>
                        </li>
                      ))}
                  </ul>
                  <p className="mt-2 text-xs text-gray-400">Antippen zeigt nur dieses Fahrzeug.</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
