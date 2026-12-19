import { authenticateAdminRequest } from '../../lib/auth.js';
import { getBrandLinkSettings, updateBrandLinkSettings } from '../../lib/blog-repo.js';
import { readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  try {
    if (req.method === 'GET') {
      const brandAutoLink = await getBrandLinkSettings();
      return sendJson(res, 200, { brandAutoLink });
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const brandAutoLink = await updateBrandLinkSettings(body);
      return sendJson(res, 200, { brandAutoLink });
    }
    res.setHeader('Allow', 'GET, PUT, PATCH');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Server error', code: err.code });
  }
}
