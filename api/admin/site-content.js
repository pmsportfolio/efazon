import { authenticateAdminRequest } from '../../lib/auth.js';
import { getSiteCmsContent, saveSiteCmsContent } from '../../lib/blog-repo.js';
import { readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  try {
    if (req.method === 'GET') {
      const record = await getSiteCmsContent();
      return sendJson(res, 200, {
        exists: Boolean(record && record.content),
        content: record ? record.content : null,
        updatedAt: record ? record.updatedAt : null,
      });
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readJsonBody(req, 8 * 1024 * 1024);
      const saved = await saveSiteCmsContent(body);
      return sendJson(res, 200, {
        ok: true,
        content: saved.content,
        updatedAt: saved.updatedAt,
      });
    }

    res.setHeader('Allow', 'GET, PUT, POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, {
      error: err.message || 'Unable to save site CMS content',
      code: err.code || undefined,
    });
  }
}
