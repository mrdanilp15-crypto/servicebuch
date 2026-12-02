// TOTP (RFC 6238, SHA-1, 6 Stellen, 30 s) ohne Zusatzpaket - kompatibel mit
// Google Authenticator, Microsoft Authenticator, Aegis, 2FAS u.a.
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of str.replace(/=+$/, '').replace(/\s/g, '').toUpperCase()) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Ungültiges Base32-Zeichen.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hash = crypto.createHmac('sha1', secret).update(buf).digest();
  const offset = hash[hash.length - 1] & 15;
  const code = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
  return String(code % 1_000_000).padStart(6, '0');
}

function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

// Prüft den Code (+/- ein Zeitfenster Toleranz für leichte Uhr-Abweichungen).
// Gibt den passenden Zeitschritt zurück (null = falsch). Mit lastStep wird ein
// bereits benutzter Code abgelehnt (kein Wiederverwenden desselben Codes).
function verifyTotp(secretB32, code, { now = Date.now(), lastStep = null } = {}) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!/^[0-9]{6}$/.test(clean)) return null;
  const secret = base32Decode(secretB32);
  const step = Math.floor(now / 30000);
  for (let w = -1; w <= 1; w += 1) {
    const s = step + w;
    if (lastStep != null && s <= lastStep) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(secret, s)), Buffer.from(clean))) return s;
  }
  return null;
}

function otpauthUrl(secret, email) {
  const label = encodeURIComponent(`Servicebuch:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Servicebuch&algorithm=SHA1&digits=6&period=30`;
}

// Das Geheimnis liegt verschlüsselt in der Datenbank (gleicher Schlüssel wie
// die Uploads) - ein reiner Datenbank-Dump verrät es nicht.
function sealSecret(plain) {
  const key = Buffer.from(process.env.UPLOAD_ENCRYPTION_KEY, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), enc.toString('hex')].join(':');
}

function openSecret(sealed) {
  const [iv, tag, enc] = sealed.split(':');
  const key = Buffer.from(process.env.UPLOAD_ENCRYPTION_KEY, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(enc, 'hex')), decipher.final()]).toString('utf8');
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function newRecoveryCodes(n = 8) {
  return Array.from({ length: n }, () => {
    const hex = crypto.randomBytes(5).toString('hex');
    return `${hex.slice(0, 5)}-${hex.slice(5)}`;
  });
}

module.exports = {
  base32Encode,
  base32Decode,
  hotp,
  generateSecret,
  verifyTotp,
  otpauthUrl,
  sealSecret,
  openSecret,
  sha256,
  newRecoveryCodes,
};
