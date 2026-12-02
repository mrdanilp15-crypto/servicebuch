'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PublicShell, { BrandHeader } from '../../components/PublicShell';
import { apiFetch } from '../../lib/api';

export default function ResetPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Der Token steht im Link (?token=...) und wird nur im Browser gelesen.
  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '');
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== repeat) return setError('Die Passwörter stimmen nicht überein.');
    setLoading(true);
    try {
      await apiFetch('/auth/reset', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
    return undefined;
  };

  if (done) {
    return (
      <PublicShell>
        <BrandHeader title="Passwort geändert" />
        <div className="card space-y-3 text-sm text-gray-700 sm:p-6">
          <p role="status">Dein neues Passwort ist aktiv. Alle bisherigen Anmeldungen wurden beendet.</p>
          <Link href="/login" className="btn-primary block text-center">
            Zur Anmeldung
          </Link>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      <BrandHeader title="Neues Passwort" subtitle="Lege dein neues Passwort fest." />
      <form onSubmit={onSubmit} className="card space-y-4 sm:p-6">
        {!token && (
          <p role="alert" className="text-sm text-red-600">
            Dieser Link ist unvollständig. Bitte den Link aus der E-Mail verwenden oder einen neuen anfordern.
          </p>
        )}
        <div>
          <label className="label" htmlFor="pw">
            Neues Passwort
          </label>
          <input id="pw" className="input" type="password" required minLength={8} maxLength={128} autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="mt-1 text-xs text-gray-400">Mindestens 8 Zeichen.</p>
        </div>
        <div>
          <label className="label" htmlFor="pw2">
            Wiederholen
          </label>
          <input id="pw2" className="input" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}{' '}
            {/abgelaufen|ungültig/i.test(error) && (
              <Link href="/forgot" className="underline">
                Neuen Link anfordern
              </Link>
            )}
          </p>
        )}
        <button type="submit" disabled={loading || !token} className="btn-primary w-full">
          {loading ? 'Speichern…' : 'Passwort speichern'}
        </button>
      </form>
    </PublicShell>
  );
}
