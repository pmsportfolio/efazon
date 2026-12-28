import crypto from 'node:crypto';
import { getConfig } from './config.js';
import { parseCookies, serializeCookie } from './http.js';

export const SESSION_COOKIE_NAME = 'efazon_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
export const REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 365; // 365 days
const PREVIEW_TTL_SECONDS = 60 * 60 * 2; // 2 hours

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getCredentialVersion(cfg) {
  return crypto
    .createHash('sha256')
    .update(`${cfg.adminUsername}:${cfg.adminPassword}`)
    .digest('base64url')
    .slice(0, 12);
}

function signPayload(payloadObj, secret) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp * 1000) {
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

export function verifyCredentials(username, password) {
  const cfg = getConfig();
  return safeEqual(String(username || '').trim(), cfg.adminUsername) && safeEqual(String(password || ''), cfg.adminPassword);
}

export function issueAdminSession(username, options = {}) {
  const cfg = getConfig();
  const remember = Boolean(options && options.remember);
  const ttl = remember ? REMEMBER_TTL_SECONDS : SESSION_TTL_SECONDS;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const token = signPayload(
    {
      sub: username,
      role: 'admin',
      type: 'session',
      remember,
      ver: getCredentialVersion(cfg),
      exp,
    },
    cfg.authSecret
  );
  return { token, exp, maxAge: remember ? REMEMBER_TTL_SECONDS : null, ttl, remember };
}

export function makeSessionCookieHeader(req, token, maxAge) {
  const proto = req?.headers?.['x-forwarded-proto'] || '';
  const isHttps = String(proto).includes('https') || process.env.VERCEL === '1';
  const opts = {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttps,
  };
  if (typeof maxAge === 'number') {
    opts.maxAge = maxAge;
  }
  return serializeCookie(SESSION_COOKIE_NAME, token, opts);
}

export function clearSessionCookieHeader(req) {
  const proto = req?.headers?.['x-forwarded-proto'] || '';
  const isHttps = String(proto).includes('https') || process.env.VERCEL === '1';
  return serializeCookie(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 0,
    secure: isHttps,
  });
}

function isValidSessionPayload(payload, cfg) {
  if (!payload || payload.type !== 'session' || payload.role !== 'admin') return false;
  const expectedVer = getCredentialVersion(cfg);
  return Boolean(payload.ver && safeEqual(payload.ver, expectedVer));
}

export function authenticateAdminRequest(req) {
  const cfg = getConfig();
  const cookies = parseCookies(req.headers?.cookie || '');
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const payload = verifySignedToken(cookieToken, cfg.authSecret);
    if (isValidSessionPayload(payload, cfg)) {
      return payload;
    }
  }
  const authHeader = req.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    const payload = verifySignedToken(bearer, cfg.authSecret);
    if (isValidSessionPayload(payload, cfg)) {
      return payload;
    }
  }
  return null;
}

export function issuePreviewToken(blogIdOrSlug) {
  const cfg = getConfig();
  const exp = Math.floor(Date.now() / 1000) + PREVIEW_TTL_SECONDS;
  return signPayload({ target: String(blogIdOrSlug), type: 'preview', exp }, cfg.authSecret);
}

export function verifyPreviewToken(token, slugOrId) {
  const cfg = getConfig();
  const payload = verifySignedToken(token, cfg.authSecret);
  if (!payload || payload.type !== 'preview') return false;
  if (!slugOrId) return true;
  return safeEqual(payload.target, String(slugOrId));
}
