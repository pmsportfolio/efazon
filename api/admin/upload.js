import { authenticateAdminRequest } from '../../lib/auth.js';
import { uploadBlogMedia } from '../../lib/blog-repo.js';
import { readJsonBody, sendJson } from '../../lib/http.js';

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const body = await readJsonBody(req, 8 * 1024 * 1024);
    const result = await uploadBlogMedia({
      dataUrl: body.dataUrl,
      filename: body.filename || 'blog-image',
    });
    return sendJson(res, 201, result);
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Upload failed', code: err.code });
  }
}
