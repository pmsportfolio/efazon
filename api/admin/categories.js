import { authenticateAdminRequest } from '../../lib/auth.js';
import { createCategory, deleteCategory, listAdminCategories, updateCategory } from '../../lib/blog-repo.js';
import { getQueryParams, readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const query = getQueryParams(req);

  try {
    if (req.method === 'GET') {
      const categories = await listAdminCategories();
      return sendJson(res, 200, { categories });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const category = await createCategory(body);
      return sendJson(res, 201, { category });
    }
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = String(query.id || body.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Category id is required' });
      const category = await updateCategory(id, body);
      if (!category) return sendJson(res, 404, { error: 'Category not found' });
      return sendJson(res, 200, { category });
    }
    if (req.method === 'DELETE') {
      const id = String(query.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Category id is required' });
      await deleteCategory(id);
      return sendJson(res, 200, { ok: true });
    }
    res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Server error', code: err.code });
  }
}
