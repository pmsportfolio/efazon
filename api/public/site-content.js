import { getSiteCmsContent } from '../../lib/blog-repo.js';
import { sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const record = await getSiteCmsContent();
    if (!record || !record.content) {
      return sendJson(res, 200, { exists: false, content: null });
    }
    return sendJson(
      res,
      200,
      { exists: true, content: record.content, updatedAt: record.updatedAt || null },
      { 'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=15, stale-while-revalidate=60' }
    );
  } catch (_) {
    return sendJson(res, 200, { exists: false, content: null });
  }
}
