import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnvOnce } from '../lib/config.js';
import blogListHandler from '../legacy-api/blog-list.js';
import blogPostHandler from '../legacy-api/blog-post.js';
import sitemapHandler from '../api/sitemap.js';
import robotsHandler from '../api/robots.js';
import mediaHandler from '../api/media.js';
import publicBlogsHandler from '../legacy-api/public/blogs.js';
import publicSiteContentHandler from '../api/public/site-content.js';
import adminLoginHandler from '../api/admin/login.js';
import adminBlogsHandler from '../legacy-api/admin/blogs.js';
import adminCategoriesHandler from '../legacy-api/admin/categories.js';
import adminTagsHandler from '../legacy-api/admin/tags.js';
import adminUploadHandler from '../api/admin/upload.js';
import adminBlogSettingsHandler from '../legacy-api/admin/blog-settings.js';
import adminDbStatusHandler from '../legacy-api/admin/db-status.js';
import adminSiteContentHandler from '../api/admin/site-content.js';

loadLocalEnvOnce();

const ROOT = process.cwd();
const PORT = parseInt(process.env.PORT || '4173', 10) || 4173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = parsed.pathname.replace(/\/+$/, '') || '/';

      // Query object compatible with Vercel
      req.query = Object.fromEntries(parsed.searchParams.entries());

      if (process.env.EFAZONE_DYNAMIC_BLOG_TESTS === '1') {
        if (pathname === '/blog') return await blogListHandler(req, res);
        if (pathname.startsWith('/blog/')) {
          const slug = decodeURIComponent(pathname.slice('/blog/'.length)).split('/')[0];
          req.query.slug = slug;
          return await blogPostHandler(req, res);
        }
      }
      if (pathname === '/sitemap.xml') return await sitemapHandler(req, res);
      if (pathname === '/robots.txt') return await robotsHandler(req, res);
      if (pathname === '/api/media') return await mediaHandler(req, res);
      if (pathname === '/api/public/blogs') return await publicBlogsHandler(req, res);
      if (pathname === '/api/public/site-content') return await publicSiteContentHandler(req, res);
      if (pathname === '/api/admin/login') return await adminLoginHandler(req, res);
      if (pathname === '/api/admin/blogs') return await adminBlogsHandler(req, res);
      if (pathname === '/api/admin/categories') return await adminCategoriesHandler(req, res);
      if (pathname === '/api/admin/tags') return await adminTagsHandler(req, res);
      if (pathname === '/api/admin/upload') return await adminUploadHandler(req, res);
      if (pathname === '/api/admin/blog-settings') return await adminBlogSettingsHandler(req, res);
      if (pathname === '/api/admin/db-status') return await adminDbStatusHandler(req, res);
      if (pathname === '/api/admin/site-content') return await adminSiteContentHandler(req, res);

      // Static & cleanUrls handling matching vercel.json
      let targetPath = pathname === '/' ? '/index.html' : pathname;
      let abs = path.resolve(ROOT, '.' + targetPath);
      if (!abs.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        if (!path.extname(abs) && fs.existsSync(abs + '.html')) {
          abs = abs + '.html';
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Not Found');
        }
      }

      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(abs).pipe(res);
    } catch (err) {
      console.error('[dev-server]', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename || '')) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`EFAZONE full-stack server running at http://localhost:${PORT}`);
  });
}
