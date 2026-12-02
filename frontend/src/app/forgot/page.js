'use client';

import { useState } from 'react';
import Link from 'next/link';
import PublicShell, { BrandHeader } from '../../components/PublicShell';
import { apiFetch } from '../../lib/api';

export default function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/auth/forgot', { method: 'POST', body: { email } });
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <BrandHeader title="Passwort vergessen" subtitle="Wir schicken dir einen Link zum Zurücksetzen." />
      {sent ? (
        <div className="card space-y-3 text-sm text-gray-700 sm:p-6">
          <p role="status">
            Wenn zu dieser Adresse ein Konto existiert, ist eine E-Mail mit einem Link unterwegs (gültig 60 Minuten).
            Schau auch im Spam-Ordner nach.
          </p>
          <Link href="/login" className="btn-primary block text-center">
            Zur Anmeldung
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="card space-y-4 sm:p-6">
          <div>
            <label className="label" htmlFor="email">
              E-Mail
            </label>
            <input
              id="email"
              className="input"
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Wird gesendet…' : 'Link senden'}
          </button>
          <p className="text-center text-sm">
            <Link href="/login" className="text-gray-500">
              Zurück zur Anmeldung
            </Link>
          </p>
        </form>
      )}
    </PublicShell>
  );
}
