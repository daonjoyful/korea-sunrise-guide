export const SESSION_COOKIE = 'sunrise_admin_session';
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;

export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomHex(byteLen = 16) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPassword(password, expectedHashHex, saltHex) {
  if (!password || !expectedHashHex || !saltHex) return false;
  const actual = await hashPassword(password, saltHex);
  if (actual.length !== expectedHashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expectedHashHex.charCodeAt(i);
  }
  return diff === 0;
}

export function parseCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

export function makeSessionCookie(token, maxAge = SESSION_TTL_SEC) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function createSession(db, username) {
  const token = randomHex(32);
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + SESSION_TTL_SEC;
  await db.prepare('DELETE FROM sunrise_admin_sessions WHERE expires_at < ?').bind(nowSec).run();
  await db
    .prepare('INSERT INTO sunrise_admin_sessions (token, username, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(token, username, expiresAt, new Date().toISOString())
    .run();
  return token;
}

export async function getAdminSession(request, db) {
  if (!db) return null;
  const token = parseCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare('SELECT token, username, expires_at FROM sunrise_admin_sessions WHERE token = ? AND expires_at > ?')
    .bind(token, nowSec)
    .first();
  return row || null;
}

export const DEFAULT_SETTINGS = {
  ga4MeasurementId: '',
  ga4PropertyId: '',
  ga4ServiceAccountJson: '',
  notice: {
    enabled: false,
    tone: 'gold',
    text: '',
    link: ''
  },
  customLiveStreams: {},
  naverReport: {
    updatedAt: '',
    rawText: '',
    rows: []
  }
};

export async function getSiteSettings(db) {
  if (!db) return structuredClone(DEFAULT_SETTINGS);
  try {
    const row = await db.prepare("SELECT value FROM sunrise_site_settings WHERE key = 'main'").first();
    if (!row?.value) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(row.value);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      notice: { ...DEFAULT_SETTINGS.notice, ...(parsed.notice || {}) },
      customLiveStreams: { ...(parsed.customLiveStreams || {}) },
      naverReport: { ...DEFAULT_SETTINGS.naverReport, ...(parsed.naverReport || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export async function saveSiteSettings(db, next) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO sunrise_site_settings (key, value, updated_at) VALUES ('main', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .bind(JSON.stringify(next), now)
    .run();
}
