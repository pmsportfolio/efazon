import { resolveSiteOrigin } from '../lib/config.js';
import { sendText } from '../lib/http.js';
import { buildRobotsTxt } from '../lib/seo.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendText(res, 405, 'Method Not Allowed');
  }
  const origin = resolveSiteOrigin(req);
  return sendText(res, 200, buildRobotsTxt(origin), {
    'Cache-Control': 'public, max-age=0, s-maxage=3600',
  });
}
