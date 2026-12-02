'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useAuth } from './AuthProvider';
import { apiFetch } from '../lib/api';

// Zwei-Faktor-Anmeldung einrichten/abschalten und E-Mail-Benachrichtigung.
export default function SecurityBox() {
  const { user, reload } = useAuth();
  const [step, setStep] = useState('idle'); // idle | setup | codes | disable
  const [setup, setSetup] = useState(null); // { secret, qr }
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mailEnabled, setMailEnabled] = useState(false);

  useEffect(() => {
    apiFetch('/auth/status')
      .then((s) => setMailEnabled(!!s.mailEnabled))
      .catch(() => {});
  }, []);

  const enabled = !!user?.twoFactorEnabled;

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      const r = await apiFetch('/auth/2fa/setup', { method: 'POST' });
      setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUrl, { width: 320, margin: 1 }) });
      setCode('');
      setStep('setup');
    });

  const enable = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await apiFetch('/auth/2fa/enable', { method: 'POST', body: { code } });
      setCodes(r.recoveryCodes);
      setStep('codes');
      await reload();
    });
  };

  const disable = (e) => {
    e.preventDefault();
    run(async () => {
      await apiFetch('/auth/2fa/disable', { method: 'POST', body: { password, code } });
      setStep('idle');
      setPassword('');
      setCode('');
      await reload();
    });
  };

  const toggleMail = (value) =>
    run(async () => {
      await apiFetch('/auth/preferences', { method: 'PUT', body: { notifyByEmail: value } });
      await reload();
    });

  const downloadCodes = () => {
    const blob = new Blob([`Servicebuch - Wiederherstellungscodes (je einmal nutzbar)\n\n${codes.join('\n')}\n`], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'servicebuch-wiederherstellungscodes.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  return (
    <div className="card space-y-4">
      <h2 className="font-semibold">Sicherheit &amp; Benachrichtigung</h2>

      <section className="space-y-2">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          Zwei-Faktor-Anmeldung
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${enabled ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
            {enabled ? 'Aktiv' : 'Aus'}
          </span>
        </p>

        {step === 'idle' && !enabled && (
          <>
            <p className="text-sm text-gray-600">
              Zusätzlich zum Passwort wird bei der Anmeldung ein Code aus einer Authenticator-App (z. B. Google
              Authenticator, Microsoft Authenticator, Aegis) abgefragt. Das schützt dein Konto auch dann, wenn jemand
              dein Passwort kennt.
            </p>
            <button onClick={start} disabled={busy} className="btn-secondary">
              Einrichten
            </button>
          </>
        )}

        {step === 'setup' && setup && (
          <form onSubmit={enable} className="space-y-3">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
              <li>Authenticator-App öffnen und einen neuen Eintrag hinzufügen.</li>
              <li>Diesen QR-Code scannen (oder den Schlüssel unten eintippen).</li>
              <li>Den angezeigten 6-stelligen Code hier eingeben.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR-Code für die Authenticator-App" className="mx-auto w-48 rounded-lg bg-white" />
            <p className="break-all text-center font-mono text-xs text-gray-500">{setup.secret}</p>
            <input
              aria-label="Code aus der App"
              className="input text-center text-xl tracking-[0.3em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={7}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="btn-primary">
                Aktivieren
              </button>
              <button type="button" onClick={() => setStep('idle')} className="btn-secondary">
                Abbrechen
              </button>
            </div>
          </form>
        )}

        {step === 'codes' && (
          <div className="space-y-3 rounded-xl bg-amber-50 p-3">
            <p className="text-sm font-semibold text-amber-900">Zwei-Faktor ist aktiv. Speichere jetzt diese Wiederherstellungscodes!</p>
            <p className="text-xs text-amber-900">
              Falls du dein Handy verlierst, kommst du nur damit noch hinein. Jeder Code gilt einmal. Sie werden nur
              jetzt angezeigt.
            </p>
            <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
              {codes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="flex gap-2">
              <button onClick={downloadCodes} className="btn-secondary">
                Als Datei speichern
              </button>
              <button onClick={() => { setStep('idle'); setCodes([]); }} className="btn-primary">
                Habe ich gesichert
              </button>
            </div>
          </div>
        )}

        {step === 'idle' && enabled && (
          <button onClick={() => { setStep('disable'); setError(''); }} className="btn-secondary text-red-600">
            Abschalten…
          </button>
        )}

        {step === 'disable' && (
          <form onSubmit={disable} className="space-y-3">
            <input aria-label="Passwort" type="password" required autoComplete="current-password" placeholder="Passwort" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
            <input aria-label="Code oder Wiederherstellungscode" required placeholder="Code aus der App oder Wiederherstellungscode" className="input" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="btn-primary bg-red-600 hover:bg-red-700">
                Zwei-Faktor abschalten
              </button>
              <button type="button" onClick={() => setStep('idle')} className="btn-secondary">
                Abbrechen
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="space-y-1 border-t border-gray-100 pt-3">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={user?.notifyByEmail !== false}
            disabled={busy || !mailEnabled}
            onChange={(e) => toggleMail(e.target.checked)}
          />
          <span>
            <span className="font-medium">E-Mail, wenn keine Push-Meldung ankommt</span>
            <span className="block text-xs text-gray-500">
              {mailEnabled
                ? 'Mitteilungen (z. B. „Service erledigt“, Fälligkeiten) kommen sonst per E-Mail an deine Adresse.'
                : 'Auf dieser Instanz ist der E-Mail-Versand nicht eingerichtet (Betreiber: SMTP in der Compose-Datei).'}
            </span>
          </span>
        </label>
      </section>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
