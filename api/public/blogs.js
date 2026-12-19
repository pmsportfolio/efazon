import { listPublicBlogs } from '../../lib/blog-repo.js';
import { getQueryParams, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const query = getQueryParams(req);
    const data = await listPublicBlogs({
      q: String(query.q || '').trim(),
      category: String(query.category || '').trim().toLowerCase(),
      tag: String(query.tag || '').trim().toLowerCase(),
      page: Math.max(1, parseInt(query.page || '1', 10) || 1),
      limit: Math.min(30, Math.max(1, parseInt(query.limit || '9', 10) || 9)),
    });
    return sendJson(res, 200, data);
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to fetch blogs' });
  }
}
