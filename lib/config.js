import fs from 'node:fs';
import path from 'node:path';

let envLoaded = false;

export function loadLocalEnvOnce() {
  if (envLoaded) return;
  envLoaded = true;
  if (process.env.VERCEL === '1') return;
  try {
    const envPath = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (process.env[k] === undefined) process.env[k] = v;
    }
  } catch (_) {
    // Ignore .env parse errors
  }
}

export function getConfig() {
  loadLocalEnvOnce();
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const supabaseServiceRoleKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  const storageBucket = (process.env.SUPABASE_STORAGE_BUCKET || 'blog-media').trim();
  const isVercel = process.env.VERCEL === '1';

  const adminUsername = (process.env.ADMIN_USERNAME || 'SHEMEER').trim();
  const adminPassword = process.env.ADMIN_PASSWORD || 'SHEMEER@2026';
  const rawAdminAuthSecret = (process.env.ADMIN_AUTH_SECRET || '').trim();
  const authSecret =
    rawAdminAuthSecret ||
    `${adminUsername}:${supabaseServiceRoleKey || 'efazone-local-dev-hmac-key'}`;

  const missingEnvVars = [];
  if (!supabaseUrl) missingEnvVars.push('SUPABASE_URL');
  if (!supabaseServiceRoleKey) missingEnvVars.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!rawAdminAuthSecret) missingEnvVars.push('ADMIN_AUTH_SECRET');

  return {
    supabaseUrl,
    supabaseServiceRoleKey,
    storageBucket,
    hasSupabaseUrl: Boolean(supabaseUrl),
    hasServiceRoleKey: Boolean(supabaseServiceRoleKey),
    hasAdminAuthSecret: Boolean(rawAdminAuthSecret),
    hasSupabase: Boolean(supabaseUrl && supabaseServiceRoleKey),
    missingEnvVars,
    isVercel,
    adminUsername,
    adminPassword,
    authSecret,
    siteUrl: (process.env.SITE_URL || '').trim().replace(/\/+$/, ''),
  };
}

export function resolveActiveRequestOrigin(req) {
  const hostHeader = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || '').split(',')[0].trim();
  if (!host) return '';
  const protoHeader = req?.headers?.['x-forwarded-proto'];
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : (protoHeader || (isLocal ? 'http' : 'https')).split(',')[0].trim();
  return `${proto}://${host}`;
}

export function resolveSiteOrigin(req) {
  const activeOrigin = resolveActiveRequestOrigin(req);
  if (activeOrigin) return activeOrigin;
  const cfg = getConfig();
  return cfg.siteUrl || '';
}
