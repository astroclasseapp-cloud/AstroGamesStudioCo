'use strict';

// Authentification à deux facteurs (TOTP, RFC 6238 : SHA-1, 6 chiffres, pas de 30 s) compatible avec
// Google Authenticator, Authy, 2FAS, Aegis, Microsoft Authenticator, etc. Aucune dépendance externe.

const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i]; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0; let value = 0; const out = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = ALPHABET.indexOf(clean[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

function generateSecret() { return base32Encode(crypto.randomBytes(20)); }

function hotp(key, counter, digits) {
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 4294967296), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const h = crypto.createHmac('sha1', key).update(buf).digest();
  const off = h[h.length - 1] & 15;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % Math.pow(10, digits || 6)).padStart(digits || 6, '0');
}

function codeAt(secret, timeMs, digits) {
  const key = base32Decode(secret);
  if (!key || !key.length) return null;
  return hotp(key, Math.floor((timeMs === undefined ? Date.now() : timeMs) / 1000 / STEP), digits);
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Renvoie le numéro de pas validé (fenêtre ±1 pas pour la dérive d'horloge) ou -1.
// `lastStep` empêche de réutiliser un code déjà accepté.
function verify(secret, code, lastStep, timeMs) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return -1;
  const key = base32Decode(secret);
  if (!key || !key.length) return -1;
  const now = Math.floor((timeMs === undefined ? Date.now() : timeMs) / 1000 / STEP);
  for (let d = -1; d <= 1; d++) {
    const step = now + d;
    if (step <= (Number(lastStep) || 0)) continue;
    if (safeEqual(hotp(key, step, 6), c)) return step;
  }
  return -1;
}

function otpauthUri(label, issuer, secret) {
  return 'otpauth://totp/' + encodeURIComponent(issuer + ':' + label) + '?secret=' + secret + '&issuer=' + encodeURIComponent(issuer) + '&algorithm=SHA1&digits=6&period=30';
}

// Codes de secours : 10 codes à usage unique, stockés hachés.
function normCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function hashRecovery(c) { return crypto.createHash('sha256').update('ag-recovery|' + normCode(c)).digest('hex'); }
function generateRecoveryCodes(n) {
  const out = [];
  for (let i = 0; i < (n || 10); i++) {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10);
    out.push(raw.slice(0, 5) + '-' + raw.slice(5));
  }
  return out;
}
function recoveryList(codes) { return codes.map(function (c) { return { h: hashRecovery(c), used: false }; }); }
// Consomme un code de secours s'il existe ; renvoie true si accepté.
function useRecovery(list, code) {
  const h = hashRecovery(code);
  if (normCode(code).length < 10) return false;
  const hit = (list || []).find(function (r) { return !r.used && safeEqual(r.h, h); });
  if (!hit) return false;
  hit.used = true;
  return true;
}

module.exports = { base32Encode, base32Decode, generateSecret, codeAt, verify, otpauthUri, generateRecoveryCodes, recoveryList, useRecovery, STEP };
