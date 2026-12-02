'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '../../components/Header';
import LineChart from '../../components/LineChart';
import PushManager from '../../components/PushManager';
import AuthImage from '../../components/AuthImage';
import Icon from '../../components/Icon';
import CountUp from '../../components/CountUp';
import { apiFetch } from '../../lib/api';
import { fmtDate, fmtKm, fmtMoney, fmtMoneyRound } from '../../lib/format';

function Stat({ label, hint, children, dark = false, alert = false, delay = 0 }) {
  return (
    <div className={`card lg:p-5 ${dark ? 'card-dark' : ''}`} style={{ animationDelay: `${delay}ms` }}>
      <p className="cap">{label}</p>
      <p className={`text-3xl font-extrabold tracking-tight lg:text-4xl ${alert ? 'text-red-600' : ''}`}>{children}</p>
      <p className={`text-xs ${dark ? 'text-white/60' : 'text-gray-500'}`}>{hint}</p>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [costFilter, setCostFilter] = useState('all');

  const load = async () => {
    try {
      const d = await apiFetch('/dashboard');
      setData(d);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="p-4 text-red-600">{error}</p>;
  if (!data) return <p className="p-4 text-gray-500">Lade Dashboard…</p>;

  const selectedCost =
    costFilter === 'all'
      ? { costPerYear: data.costPerYear, currentYearCost: data.currentYearCost }
      : data.costPerYearByVehicle?.[costFilter] || { costPerYear: [], currentYearCost: 0 };

  const costPoints = selectedCost.costPerYear.map((c) => ({ x: c.year, y: c.cost, label: String(c.year) }));

  return (
    <div>
      <Header title="Werkstatt" />
      <div className="p-4 md:p-6 lg:p-8 space-y-4 lg:space-y-6">
        <PushManager />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:gap-4">
          <Stat dark label="Kosten dieses Jahr" hint={costFilter !== 'all' ? 'gefiltert' : 'alle Fahrzeuge'}>
            <CountUp value={Math.round(selectedCost.currentYearCost)} format={fmtMoneyRound} />
          </Stat>
          <Stat label="Fahrzeuge" hint="in deiner Werkstatt" delay={60}>
            <CountUp value={data.totalVehicles} />
          </Stat>
          <Stat label="Bald fällig" hint="30 Tage / 1.000 km" delay={120}>
            <CountUp value={data.dueServices.length} />
          </Stat>
          <Stat label="Überfällig" hint={data.warnings.length ? 'bitte prüfen' : 'alles im grünen Bereich'} delay={180} alert={data.warnings.length > 0}>
            <CountUp value={data.warnings.length} />
          </Stat>
        </div>

        <Link href="/stats" className="card flex items-center justify-between gap-3 hover:border-brand-500">
          <span>
            <span className="font-semibold">Auswertung &amp; Kosten</span>
            <span className="block text-xs text-gray-500">Kosten nach Art, pro Jahr und pro 100 km · CSV-Export</span>
          </span>
          <span className="text-brand-600">→</span>
        </Link>

        {(data.openTasks.length > 0 || data.openAmount > 0) && (
          <div className="card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Offene Arbeiten ({data.openTasks.length})</h2>
              {data.openAmount > 0 && (
                <p className="text-sm">
                  Noch nicht bezahlt: <strong className="text-brand-700">{fmtMoney(data.openAmount)}</strong>
                </p>
              )}
            </div>
            <ul className="mt-2 divide-y">
              {data.openTasks.slice(0, 8).map((t) => (
                <li key={t.id} className="flex justify-between gap-3 py-2 text-sm">
                  <Link href={`/vehicles/${t.vehicleId}`} className="min-w-0 hover:text-brand-600">
                    <span className="font-semibold">{t.title}</span>
                    <span className="block truncate text-xs text-gray-500">{t.vehicleLabel}</span>
                  </Link>
                  <span className="shrink-0 text-xs font-semibold text-gray-500">
                    {t.source === 'REPORT' ? 'Gemeldet · ' : ''}
                    {t.status === 'IN_PROGRESS' ? 'In Arbeit' : 'Offen'}
                  </span>
                </li>
              ))}
              {data.openTasks.length === 0 && <li className="py-2 text-sm text-gray-400">Keine offenen Arbeiten.</li>}
            </ul>
          </div>
        )}

        {data.warnings.length > 0 && (
          <div className="card border-red-200 bg-red-50">
            <h2 className="mb-2 flex items-center gap-2 font-semibold text-red-700">
              <Icon name="warning" className="h-5 w-5" />
              Überfällige Warnungen
            </h2>
            <p className="text-xs text-red-600/80 mb-2">
              Diese Termine sind bereits überschritten (Datum oder Kilometerstand liegt in der Vergangenheit).
            </p>
            <ul className="space-y-1">
              {data.warnings.map((w) => (
                <li key={w.ruleId} className="text-sm text-red-700">
                  <Link href={`/vehicles/${w.vehicleId}`} className="underline">
                    {w.vehicleLabel}
                  </Link>
                  : {w.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="md:grid md:grid-cols-2 md:gap-6 md:items-start space-y-4 md:space-y-0">
          <div className="card">
            <h2 className="font-semibold mb-1">Fällige Services</h2>
            <p className="text-xs text-gray-400 mb-2">Erinnerungen, die in den nächsten 30 Tagen bzw. 1.000 km fällig werden.</p>
            {data.dueServices.length === 0 && <p className="flex items-center gap-2 text-sm text-gray-400">
                <Icon name="check" className="h-4 w-4 text-green-600" />
                Nichts fällig – alles im grünen Bereich.
              </p>}
            <ul className="space-y-2">
              {data.dueServices.map((s) => (
                <li key={s.ruleId} className="flex justify-between text-sm border-b last:border-0 pb-2 last:pb-0">
                  <div>
                    <Link href={`/vehicles/${s.vehicleId}`} className="font-medium text-gray-800 hover:text-brand-600">
                      {s.vehicleLabel}
                    </Link>
                    <p className="text-gray-500">{s.label}</p>
                  </div>
                  <div className="text-right text-gray-500 shrink-0 pl-3">
                    {s.dueDate && <p>{fmtDate(s.dueDate)}</p>}
                    {s.dueMileage != null && <p>{fmtKm(s.dueMileage)}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <div className="flex items-center justify-between mb-2 gap-2">
              <h2 className="font-semibold">Kosten pro Jahr</h2>
              <select
                className="text-sm border border-gray-200 rounded-lg px-2 py-1 max-w-[55%]"
                value={costFilter}
                onChange={(e) => setCostFilter(e.target.value)}
              >
                <option value="all">Alle Fahrzeuge</option>
                {data.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.make} {v.model} ({v.licensePlate})
                  </option>
                ))}
              </select>
            </div>
            <LineChart points={costPoints} formatY={(y) => fmtMoneyRound(y)} />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold">Fahrzeuge</h2>
            <Link href="/vehicles" className="text-sm text-brand-600 font-medium">
              Alle ansehen
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.vehicles.map((v) => (
              <Link
                key={v.id}
                href={`/vehicles/${v.id}`}
                className="flex items-center gap-3 rounded-xl border border-gray-100 px-3 py-2.5 hover:border-brand-200 hover:bg-brand-50/40 transition"
              >
                <AuthImage attachmentId={v.headerImage} className="w-11 h-11 rounded-lg object-cover shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium leading-snug">
                    {v.make} {v.model}
                  </p>
                  <p className="flex flex-wrap justify-between gap-x-3 text-xs text-gray-500">
                    <span className="whitespace-nowrap">{v.licensePlate}</span>
                    <span className="whitespace-nowrap">{fmtKm(v.currentMileage)}</span>
                  </p>
                </div>
              </Link>
            ))}
          </div>
          {data.vehicles.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-6">
              Noch keine Fahrzeuge.{' '}
              <Link href="/vehicles/new" className="text-brand-600 font-medium">
                Erstes Fahrzeug anlegen
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
