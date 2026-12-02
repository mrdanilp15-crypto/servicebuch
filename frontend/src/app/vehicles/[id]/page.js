'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Header from '../../../components/Header';
import AuthImage from '../../../components/AuthImage';
import CountUp from '../../../components/CountUp';
import OverviewTab from '../../../components/vehicle/OverviewTab';
import ServicesTab from '../../../components/vehicle/ServicesTab';
import MileageTab from '../../../components/vehicle/MileageTab';
import GalleryTab from '../../../components/vehicle/GalleryTab';
import RemindersTab from '../../../components/vehicle/RemindersTab';
import TasksTab from '../../../components/vehicle/TasksTab';
import DocumentsTab from '../../../components/vehicle/DocumentsTab';
import { useAuth } from '../../../components/AuthProvider';
import { apiFetch } from '../../../lib/api';
import { fmtKm } from '../../../lib/format';

const TABS = [
  { key: 'overview', label: 'Übersicht' },
  { key: 'services', label: 'Service' },
  { key: 'tasks', label: 'Arbeiten' },
  { key: 'mileage', label: 'Kilometer' },
  { key: 'documents', label: 'Dokumente' },
  { key: 'gallery', label: 'Galerie' },
  { key: 'reminders', label: 'Erinnerungen' },
];

export default function VehicleDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [vehicle, setVehicle] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');

  // Direktlink auf einen Reiter, z.B. aus einer Mitteilung: /vehicles/<id>?tab=tasks
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some((t) => t.key === wanted)) setTab(wanted);
  }, [id]);

  useEffect(() => {
    apiFetch(`/vehicles/${id}`)
      .then(setVehicle)
      .catch((e) => setError(e.message));
  }, [id]);

  // Lädt das Fahrzeug neu - nötig, sobald sich der Kilometerstand geändert hat
  // (Eintrag, Service, Korrektur), damit alle Tabs den aktuellen Wert kennen.
  const refreshVehicle = useCallback(
    () =>
      apiFetch(`/vehicles/${id}`)
        .then(setVehicle)
        .catch(() => {}),
    [id]
  );

  const deleteVehicle = async () => {
    if (!confirm('Dieses Fahrzeug inkl. aller Einträge, Fotos und Rechnungen unwiderruflich löschen?')) return;
    try {
      await apiFetch(`/vehicles/${id}`, { method: 'DELETE' });
      router.replace('/vehicles');
    } catch (err) {
      setError(err.message);
    }
  };

  if (error && !vehicle) return <p className="p-4 text-red-600">{error}</p>;
  if (!vehicle) return <p className="p-4 text-gray-500">Lade Fahrzeug…</p>;

  // Eigene Rolle an diesem Fahrzeug: Admins dürfen alles, sonst zählt die
  // Zuweisung. Das Backend prüft jede Aktion ohnehin selbst - hier werden nur
  // Bedienelemente ausgeblendet, die ohne Berechtigung ins Leere liefen.
  const myRole =
    user?.role === 'ADMIN' ? 'OWNER' : vehicle.assignments?.find((a) => a.userId === user?.id)?.role || 'VIEWER';
  const isOwner = myRole === 'OWNER';
  const canEdit = isOwner || myRole === 'EDITOR';

  return (
    <div>
      <Header title={`${vehicle.make} ${vehicle.model}`} back hideOnDesktop />

      <section className="bg-ink px-4 pb-5 pt-2 text-white md:px-6 lg:mx-8 lg:mt-6 lg:rounded-3xl lg:px-8 lg:py-6">
        {/* Zwei Ebenen: Foto/Kennzeichen, darunter (bzw. rechts, wenn Platz ist) der
            Kilometerstand - nichts darf sich bei großer Systemschrift überlappen. */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 max-w-full items-center gap-3 md:gap-6">
            {vehicle.headerImage && tab !== 'overview' && (
              <AuthImage attachmentId={vehicle.headerImage} className="h-16 w-24 shrink-0 rounded-xl object-cover md:h-24 md:w-40" />
            )}
            <div className="min-w-0">
              <span className="plate max-w-full truncate whitespace-nowrap align-top">{vehicle.licensePlate}</span>
              <p className="mt-1 hidden truncate text-3xl font-extrabold tracking-tight lg:block">
                {vehicle.make} {vehicle.model}
              </p>
              <p className="text-sm text-white/60">
                {vehicle.year ? `Baujahr ${vehicle.year}` : `${vehicle.make} ${vehicle.model}`}
              </p>
            </div>
          </div>
          <div className="ml-auto text-right">
            <p className="cap">Kilometerstand</p>
            <p className="whitespace-nowrap text-3xl font-extrabold tracking-tight md:text-4xl">
              <CountUp value={vehicle.currentMileage} format={fmtKm} />
            </p>
          </div>
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Fahrzeugbereiche"
        className="no-scrollbar sticky top-[57px] z-20 flex gap-1 overflow-x-auto border-b border-gray-200 bg-paper px-4 pt-2 short:static md:px-6 lg:top-16 lg:gap-3 lg:px-8"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={(e) => {
              setTab(t.key);
              e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' });
            }}
            className={`shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-bold transition lg:text-base ${
              tab === t.key ? 'border-brand-500 text-ink' : 'border-transparent text-gray-400 hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div key={tab} className="p-4 md:p-6 lg:p-8">
        {!canEdit && (
          <p className="mb-4 rounded-xl bg-brand-50 px-4 py-2.5 text-sm text-brand-700">
            Du hast hier Leserechte (Betrachter): ansehen, PDF exportieren und unter „Arbeiten“ einen Mangel melden.
          </p>
        )}

        {tab === 'overview' && <OverviewTab vehicle={vehicle} onChange={setVehicle} canEdit={canEdit} isOwner={isOwner} />}
        {tab === 'services' && <ServicesTab vehicle={vehicle} canEdit={canEdit} onVehicleChange={refreshVehicle} />}
        {tab === 'tasks' && <TasksTab vehicle={vehicle} canEdit={canEdit} onVehicleChange={refreshVehicle} />}
        {tab === 'documents' && <DocumentsTab vehicle={vehicle} canEdit={canEdit} />}
        {tab === 'mileage' && <MileageTab vehicle={vehicle} canEdit={canEdit} onVehicleChange={refreshVehicle} />}
        {tab === 'gallery' && <GalleryTab vehicle={vehicle} canEdit={canEdit} />}
        {tab === 'reminders' && <RemindersTab vehicle={vehicle} canEdit={canEdit} onVehicleChange={refreshVehicle} />}

        {tab === 'overview' && isOwner && (
          <>
            {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
            <button onClick={deleteVehicle} className="w-full mt-4 text-sm text-red-600 py-2 md:max-w-2xl md:block">
              Fahrzeug löschen
            </button>
          </>
        )}
      </div>
    </div>
  );
}
