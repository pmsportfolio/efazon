import { authenticateAdminRequest } from '../../lib/auth.js';
import { createTag, deleteTag, listAdminTags } from '../../lib/blog-repo.js';
import { getQueryParams, readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const query = getQueryParams(req);

  try {
    if (req.method === 'GET') {
      const tags = await listAdminTags();
      return sendJson(res, 200, { tags });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const tag = await createTag(body);
      return sendJson(res, 201, { tag });
    }
    if (req.method === 'DELETE') {
      const id = String(query.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Tag id is required' });
      await deleteTag(id);
      return sendJson(res, 200, { ok: true });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Server error', code: err.code });
  }
}
