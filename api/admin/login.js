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
      return sendJson(res, 401, { authenticated: false });
    }
    return sendJson(res, 200, { authenticated: true, username: session.sub });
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
    const username = String(body.username || '').trim();
    const password = String(body.password || '');

    if (!verifyCredentials(username, password)) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const { token, maxAge } = issueAdminSession(username);
    return sendJson(
      res,
      200,
      { authenticated: true, username, token },
      { 'Set-Cookie': makeSessionCookieHeader(req, token, maxAge) }
    );
  } catch (err) {
    return sendJson(res, err.statusCode || 400, { error: err.message || 'Login failed' });
  }
}
