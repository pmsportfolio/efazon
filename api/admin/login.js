import {
  authenticateAdminRequest,
  clearSessionCookieHeader,
  issueAdminSession,
  makeSessionCookieHeader,
  verifyCredentials,
} from '../../lib/auth.js';
import { readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const session = authenticateAdminRequest(req);
    if (!session) {
      const hasCookie = Boolean(req.headers?.cookie && req.headers.cookie.includes('efazon_admin_session='));
      return sendJson(
        res,
        401,
        { authenticated: false },
        hasCookie ? { 'Set-Cookie': clearSessionCookieHeader(req) } : {}
      );
    }
    if (session.remember) {
      const renewed = issueAdminSession(session.sub, { remember: true });
      return sendJson(
        res,
        200,
        {
          authenticated: true,
          username: session.sub,
          remembered: true,
          token: renewed.token,
        },
        { 'Set-Cookie': makeSessionCookieHeader(req, renewed.token, renewed.maxAge) }
      );
    }
    return sendJson(res, 200, { authenticated: true, username: session.sub, remembered: false });
  }

  if (req.method === 'DELETE') {
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookieHeader(req) });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const body = await readJsonBody(req);
    if (body.action === 'remember' || body.action === 'forget') {
      const session = authenticateAdminRequest(req);
      if (!session) {
        return sendJson(res, 401, { error: 'Not authenticated' });
      }
      const remember = body.action === 'remember';
      const updated = issueAdminSession(session.sub, { remember });
      return sendJson(
        res,
        200,
        {
          authenticated: true,
          username: session.sub,
          remembered: remember,
          token: updated.token,
        },
        { 'Set-Cookie': makeSessionCookieHeader(req, updated.token, updated.maxAge) }
      );
    }

    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const remember = Boolean(body.remember);

    if (!verifyCredentials(username, password)) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const { token, maxAge } = issueAdminSession(username, { remember });
    return sendJson(
      res,
      200,
      { authenticated: true, username, remembered: remember, token },
      { 'Set-Cookie': makeSessionCookieHeader(req, token, maxAge) }
    );
  } catch (err) {
    return sendJson(res, err.statusCode || 400, { error: err.message || 'Login failed' });
  }
}
