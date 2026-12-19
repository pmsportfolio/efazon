import { authenticateAdminRequest, issuePreviewToken } from '../../lib/auth.js';
import {
  createBlog,
  duplicateBlog,
  getAdminBlogById,
  getAdminBlogDashboard,
  permanentDeleteBlog,
  restoreBlog,
  softDeleteBlog,
  updateBlog,
} from '../../lib/blog-repo.js';
import { getQueryParams, readJsonBody, sendJson } from '../../lib/http.js';

function handleError(res, err) {
  return sendJson(res, err.statusCode || 500, {
    error: err.message || 'Server error',
    code: err.code || undefined,
  });
}

export default async function handler(req, res) {
  const session = authenticateAdminRequest(req);
  if (!session) {
    return sendJson(res, 401, { error: 'Unauthorized. Please log in to Admin Portal.' });
  }

  const query = getQueryParams(req);

  try {
    if (req.method === 'GET') {
      if (query.id) {
        const blog = await getAdminBlogById(query.id);
        if (!blog) return sendJson(res, 404, { error: 'Blog not found' });
        const previewToken = issuePreviewToken(blog.slug);
        return sendJson(res, 200, {
          blog,
          previewUrl: `/blog/${encodeURIComponent(blog.slug)}?preview=${encodeURIComponent(previewToken)}`,
        });
      }
      const data = await getAdminBlogDashboard({
        q: String(query.q || '').trim(),
        status: String(query.status || 'all').trim(),
        categoryId: String(query.categoryId || '').trim(),
      });
      return sendJson(res, 200, data);
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      if (body.action === 'duplicate' && body.id) {
        const copy = await duplicateBlog(body.id);
        return sendJson(res, 201, { blog: copy });
      }
      const created = await createBlog(body);
      const previewToken = issuePreviewToken(created.slug);
      return sendJson(res, 201, {
        blog: created,
        previewUrl: `/blog/${encodeURIComponent(created.slug)}?preview=${encodeURIComponent(previewToken)}`,
      });
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = String(query.id || body.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Blog id is required' });

      if (body.action === 'restore') {
        const restored = await restoreBlog(id);
        return sendJson(res, 200, { blog: restored });
      }

      const updated = await updateBlog(id, body);
      const previewToken = issuePreviewToken(updated.slug);
      return sendJson(res, 200, {
        blog: updated,
        previewUrl: `/blog/${encodeURIComponent(updated.slug)}?preview=${encodeURIComponent(previewToken)}`,
      });
    }

    if (req.method === 'DELETE') {
      const id = String(query.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Blog id is required' });
      const permanent = query.permanent === '1' || query.permanent === 'true';
      if (permanent) {
        await permanentDeleteBlog(id);
        return sendJson(res, 200, { ok: true, permanent: true });
      }
      const deleted = await softDeleteBlog(id);
      return sendJson(res, 200, { ok: true, blog: deleted });
    }

    res.setHeader('Allow', 'GET, POST, PUT, PATCH, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    return handleError(res, err);
  }
}
