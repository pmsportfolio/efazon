import { listSitemapUrls } from '../lib/blog-repo.js';
import { resolveSiteOrigin } from '../lib/config.js';
import { sendXml } from '../lib/http.js';
import { buildSitemapXml } from '../lib/seo.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendXml(res, 405, '<error>Method Not Allowed</error>');
  }
  try {
    const origin = resolveSiteOrigin(req);
    const { blogs } = await listSitemapUrls();
    const xml = buildSitemapXml({ origin, blogs });
    return sendXml(res, 200, xml, {
      'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=15, stale-while-revalidate=60',
    });
  } catch (err) {
    console.error('[api/sitemap]', err);
    return sendXml(res, 500, '<error>Unable to generate sitemap</error>');
  }
}
