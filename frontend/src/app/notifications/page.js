'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '../../components/Header';
import { apiFetch } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { notificationHref } from '../../lib/notificationLink';

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const load = () =>
    apiFetch('/notifications')
      .then(setItems)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'POST' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const runCheck = async () => {
    setChecking(true);
    setError('');
    try {
      await apiFetch('/notifications/check', { method: 'POST' });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div>
      <Header title="Benachrichtigungen" />
      <div className="p-4 md:p-6 lg:p-8 space-y-3">
        <div className="flex gap-2 md:max-w-md">
          <button onClick={markAllRead} className="btn-secondary flex-1 text-sm">
            Alle gelesen
          </button>
          <button onClick={runCheck} disabled={checking} className="btn-secondary flex-1 text-sm">
            {checking ? 'Prüfe…' : 'Jetzt prüfen'}
          </button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((n) => (
          <div key={n.id} className={`card relative ${!n.read ? 'border-brand-500 bg-brand-50' : ''}`}>
            {/* Die ganze Karte führt zur passenden Stelle (Fahrzeug + Reiter) und markiert als gelesen. */}
            <Link
              href={notificationHref(n)}
              onClick={() => !n.read && markRead(n.id)}
              className="block after:absolute after:inset-0 after:content-['']"
            >
              <p className="text-sm font-semibold">{n.title}</p>
              <p className="whitespace-pre-line text-sm text-gray-600">{n.body}</p>
              <p className="mt-1 text-xs text-gray-400">
                {fmtDateTime(n.createdAt)}
                {n.vehicle ? ' · Öffnen →' : ''}
              </p>
            </Link>
            {!n.read && (
              <button onClick={() => markRead(n.id)} className="relative z-10 mt-2 text-xs text-brand-600">
                Als gelesen markieren
              </button>
            )}
          </div>
        ))}
        </div>

        {items.length === 0 && !error && (
          <p className="text-sm text-gray-400 text-center py-12">Keine Benachrichtigungen.</p>
        )}
      </div>
    </div>
  );
}
