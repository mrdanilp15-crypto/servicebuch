'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../components/AuthProvider';
import PublicShell, { BrandHeader } from '../../components/PublicShell';
import { apiFetch } from '../../lib/api';

export default function LoginPage() {
  const { login, login2fa } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(null); // gesetzt = zweiter Schritt (Code)
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState({ registrationOpen: false, passwordResetAvailable: false });

  // Registrieren-/"Passwort vergessen"-Link nur zeigen, wenn die Funktion wirklich verfügbar ist.
  useEffect(() => {
    apiFetch('/auth/status')
      .then(setStatus)
      .catch(() => {});
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (challenge) {
        await login2fa(challenge, code);
      } else {
        const result = await login(email, password);
        if (result?.challenge) setChallenge(result.challenge);
      }
      // Die Weiterleitung übernimmt der AuthProvider (ggf. zum gescannten Fahrzeug).
    } catch (err) {
      setError(err.message);
      // Abgelaufene Zwischenanmeldung: zurück zum Passwort-Schritt.
      if (challenge && err.message.startsWith('Die Anmeldung ist abgelaufen')) {
        setChallenge(null);
        setCode('');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <BrandHeader
        title="Digitales Servicebuch"
        subtitle={challenge ? 'Zweiter Schritt: Bestätigungscode' : 'Melde dich an, um fortzufahren.'}
      />

      <form onSubmit={onSubmit} className="card space-y-4 sm:p-6">
        {!challenge ? (
          <>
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            <div>
              <label className="label" htmlFor="password">
                Passwort
              </label>
              <input
                id="password"
                className="input"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              {status.passwordResetAvailable && (
                <p className="mt-2 text-right text-sm">
                  <Link href="/forgot" className="text-brand-600">
                    Passwort vergessen?
                  </Link>
                </p>
              )}
            </div>
          </>
        ) : (
          <div>
            <label className="label" htmlFor="code">
              Code aus deiner Authenticator-App
            </label>
            <input
              id="code"
              className="input text-center text-2xl tracking-[0.3em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={11}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <p className="mt-2 text-xs text-gray-500">
              Handy verloren? Gib stattdessen einen deiner Wiederherstellungscodes ein (Format <code>abcde-12345</code>).
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? 'Bitte warten…' : challenge ? 'Bestätigen' : 'Anmelden'}
        </button>
        {challenge && (
          <button
            type="button"
            onClick={() => {
              setChallenge(null);
              setCode('');
              setError('');
            }}
            className="w-full text-sm text-gray-500"
          >
            Zurück
          </button>
        )}
      </form>

      {!challenge &&
        (status.registrationOpen ? (
          <p className="mt-6 text-center text-sm text-gray-500">
            Noch kein Konto?{' '}
            <Link href="/register" className="text-brand-600 font-medium">
              Registrieren
            </Link>
          </p>
        ) : (
          <p className="mt-6 text-center text-xs text-gray-400">
            Kein Konto? Neue Zugänge legt der Administrator dieser Instanz an.
          </p>
        ))}
    </PublicShell>
  );
}
