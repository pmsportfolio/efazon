import { resolveSiteOrigin } from '../lib/config.js';
import { listPublicBlogs } from '../lib/blog-repo.js';
import { getQueryParams, sendHtml } from '../lib/http.js';
import { renderBlogListPage } from '../lib/templates.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendHtml(res, 405, '<h1>Method Not Allowed</h1>');
  }

  try {
    const query = getQueryParams(req);
    const q = String(query.q || '').trim();
    const category = String(query.category || '').trim().toLowerCase();
    const tag = String(query.tag || '').trim().toLowerCase();
    const page = Math.max(1, parseInt(query.page || '1', 10) || 1);

    const data = await listPublicBlogs({ q, category, tag, page, limit: 9 });
    const origin = resolveSiteOrigin(req);
    const html = renderBlogListPage({ data, origin, q, categorySlug: category, tagSlug: tag });

    return sendHtml(res, 200, html, {
      'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=15, stale-while-revalidate=60',
    });
  } catch (err) {
    console.error('[api/blog-list]', err);
    return sendHtml(res, 500, '<h1>Unable to load blog right now.</h1>');
  }
}
