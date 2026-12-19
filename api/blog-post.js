import { authenticateAdminRequest, verifyPreviewToken } from '../lib/auth.js';
import { getPublicBlogBySlug } from '../lib/blog-repo.js';
import { resolveActiveRequestOrigin, resolveSiteOrigin } from '../lib/config.js';
import { getQueryParams, sendHtml } from '../lib/http.js';
import { renderArticlePage, renderBlogNotFoundPage } from '../lib/templates.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendHtml(res, 405, '<h1>Method Not Allowed</h1>');
  }

  const activeOrigin = resolveActiveRequestOrigin(req);
  const origin = activeOrigin || resolveSiteOrigin(req);
  try {
    const query = getQueryParams(req);
    const slug = String(query.slug || '').trim().toLowerCase();
    const previewToken = String(query.preview || '').trim();

    if (!slug) {
      return sendHtml(res, 404, renderBlogNotFoundPage({ origin }), { 'Cache-Control': 'no-store' });
    }

    const adminSession = authenticateAdminRequest(req);
    const hasValidPreview = Boolean(adminSession) || (previewToken ? verifyPreviewToken(previewToken, slug) : false);

    const result = await getPublicBlogBySlug(slug, { allowPreview: hasValidPreview });
    if (!result) {
      return sendHtml(res, 404, renderBlogNotFoundPage({ origin }), {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      });
    }

    const html = renderArticlePage({
      blog: result.blog,
      relatedBlogs: result.relatedBlogs,
      origin,
      activeOrigin,
      brandSettings: result.brandSettings,
      isPreview: result.isPreview,
    });

    const headers = result.isPreview || result.blog.no_index
      ? { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
      : { 'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=15, stale-while-revalidate=60' };

    return sendHtml(res, 200, html, headers);
  } catch (err) {
    console.error('[api/blog-post]', err);
    return sendHtml(res, 500, '<h1>Unable to load article right now.</h1>');
  }
}
