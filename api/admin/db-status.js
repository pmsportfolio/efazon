import { authenticateAdminRequest } from '../../lib/auth.js';
import { getDatabaseStatusReport } from '../../lib/blog-repo.js';
import { sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const report = await getDatabaseStatusReport();
    return sendJson(res, 200, report);
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to inspect database status' });
  }
}
