'use client';

import { useState } from 'react';
import QRCode from 'qrcode';

// QR-Code mit der Adresse dieser Fahrzeugseite - als Aufkleber fürs Auto.
// Wer ihn scannt, muss sich wie gewohnt anmelden und Zugriff haben.
export default function QrBox({ vehicle }) {
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');

  const create = async () => {
    try {
      const url = `${window.location.origin}/vehicles/${vehicle.id}`;
      setQr(await QRCode.toDataURL(url, { width: 600, margin: 2, errorCorrectionLevel: 'M' }));
    } catch {
      setError('QR-Code konnte nicht erzeugt werden.');
    }
  };

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return setError('Bitte Pop-ups erlauben, um zu drucken.');
    const doc = w.document;
    doc.title = `QR ${vehicle.licensePlate}`;
    doc.body.style.cssText = 'font-family:sans-serif;text-align:center;margin:24px';
    const img = doc.createElement('img');
    img.src = qr;
    img.style.width = '6cm';
    const text = doc.createElement('p');
    text.textContent = `${vehicle.licensePlate} – Servicebuch`;
    img.onload = () => w.print();
    doc.body.append(img, text);
    return undefined;
  };

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">QR-Code fürs Auto</h2>
      <p className="text-sm text-gray-500">Als Aufkleber z. B. an die Türsäule: scannen öffnet direkt dieses Fahrzeug.</p>
      {!qr ? (
        <button onClick={create} className="btn-secondary w-full">
          QR-Code erzeugen
        </button>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR-Code für ${vehicle.licensePlate}`} className="mx-auto w-44 rounded-lg bg-white" />
          <div className="flex gap-2">
            <button onClick={print} className="btn-primary flex-1">
              Drucken
            </button>
            <a href={qr} download={`qr-${vehicle.licensePlate}.png`} className="btn-secondary flex-1 text-center">
              Speichern
            </a>
          </div>
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
