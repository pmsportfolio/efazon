import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efazone-blog-test-'));
process.env.LOCAL_DEV_DIR = tempDir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.VERCEL;
process.env.EFAZONE_DISABLE_AUTO_SEED = '1';
process.env.EFAZONE_DYNAMIC_BLOG_TESTS = '1';

const { createAppServer } = await import('../scripts/dev-server.mjs');
const { closeLocalSqliteDbs } = await import('../lib/sqlite-adapter.js');

let server;
let baseUrl;
let adminCookie = '';

async function req(urlPath, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.auth !== false && adminCookie) {
    headers.Cookie = adminCookie;
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { ...options, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {}
  return { status: res.status, headers: res.headers, text, json };
}

before(async () => {
  server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  closeLocalSqliteDbs();
  if (server) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('1. Existing homepage & contact keep Blog ONLY in footer (not main nav)', async () => {
  for (const pagePath of ['/index.html', '/contact.html']) {
    const res = await req(pagePath, { auth: false });
    assert.equal(res.status, 200);
    const navMatch = res.text.match(/<nav aria-label="Primary"[\s\S]*?<\/nav>/);
    assert.ok(navMatch, `${pagePath} should have Primary nav`);
    assert.equal(/blog/i.test(navMatch[0]), false, `${pagePath} main nav must NOT contain Blog`);

    const footerMatch = res.text.match(/<footer[\s\S]*?<\/footer>/);
    assert.ok(footerMatch, `${pagePath} should have Footer`);
    assert.ok(footerMatch[0].includes('href="/blog"'), `${pagePath} footer must link to /blog`);
  }
});

test('2. Admin endpoints reject unauthenticated access and authenticate valid admin login', async () => {
  const unauth = await req('/api/admin/blogs', { auth: false });
  assert.equal(unauth.status, 401);

  const badLogin = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'SHEMEER', password: 'WRONG' }),
  });
  assert.equal(badLogin.status, 401);

  const oldLogin = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'SHEMEER', password: 'CPR99999' }),
  });
  assert.equal(oldLogin.status, 401);

  const okLogin = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'SHEMEER', password: 'SHEMEER@2026' }),
  });
  assert.equal(okLogin.status, 200);
  assert.equal(okLogin.json.authenticated, true);
  const setCookie = okLogin.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('efazon_admin_session='));
  assert.ok(/HttpOnly/i.test(setCookie));
  adminCookie = setCookie.split(';')[0];
});

test('3. Category CRUD + delete safeguard + Image upload validation', async () => {
  const catRes = await req('/api/admin/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Rural Economy', description: 'Local trade and rural markets' }),
  });
  assert.equal(catRes.status, 201);
  const cat = catRes.json.category;
  assert.equal(cat.slug, 'rural-economy');

  const emptyCatRes = await req('/api/admin/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Temporary Category' }),
  });
  assert.equal(emptyCatRes.status, 201);
  const delEmpty = await req(`/api/admin/categories?id=${emptyCatRes.json.category.id}`, { method: 'DELETE' });
  assert.equal(delEmpty.status, 200);

  // Invalid upload rejected
  const badUpload = await req('/api/admin/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl: 'data:text/html;base64,PHNjcmlwdD4=', filename: 'bad.html' }),
  });
  assert.equal(badUpload.status, 400);

  // Valid 1x1 PNG upload succeeds and serves
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const okUpload = await req('/api/admin/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl: png1x1, filename: 'featured-banner.png' }),
  });
  assert.equal(okUpload.status, 201);
  assert.ok(okUpload.json.url.startsWith('/api/media?file='));

  const imgFetch = await req(okUpload.json.url, { auth: false });
  assert.equal(imgFetch.status, 200);
});

test('4. Full blog lifecycle: Draft privacy -> Preview -> XSS sanitization -> Publish -> SEO/Schema -> Sitemap -> Duplicate -> Soft Delete & Restore', async () => {
  const catsRes = await req('/api/admin/categories');
  const category = catsRes.json.categories.find((c) => c.slug === 'rural-economy');

  // Create Draft with XSS payloads & inner H1 & Table & FAQs & Key Takeaways
  const createDraft = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'How Local Markets Empower Kerala Families',
      excerpt: 'Strengthening neighborhood commerce across Tirur and Malappuram.',
      category_id: category.id,
      status: 'draft',
      is_featured: true,
      featured_image_alt: 'EFAZONE local market collaboration',
      author_name: 'Shemeer',
      author_designation: 'Founder, EFAZONE India Pvt Ltd',
      tags: ['Local Trade', 'Malappuram'],
      key_takeaways: ['Local circulation keeps wealth within towns', 'Small businesses thrive together'],
      faqs: [
        { question: 'How does EFAZONE support rural traders?', answer: 'Through local sourcing and free home delivery.' },
      ],
      seo_title: 'Local Markets Empowering Kerala Families | EFAZONE',
      meta_description: 'Discover how local trade builds sustainable rural economies in Kerala.',
      focus_keyword: 'local markets kerala',
      content_html:
        '<h1>Inner Heading</h1>' +
        '<h2>Community Circulation</h2>' +
        '<p>Supporting <a href="javascript:alert(1)">bad</a> and <a href="https://efazon-e.vercel.app" target="_blank">good</a> shops.</p>' +
        '<script>window.__xss=1</script><img src="https://example.com/a.webp" onerror="alert(9)" alt="Market" />' +
        '<table><thead><tr><th>Sector</th><th>Focus</th></tr></thead><tbody><tr><td>Retail</td><td>Groceries</td></tr></tbody></table>',
    }),
  });
  assert.equal(createDraft.status, 201);
  const draft = createDraft.json.blog;
  assert.equal(draft.slug, 'how-local-markets-empower-kerala-families');

  // Draft must NOT appear publicly or in sitemap
  const listBefore = await req('/blog', { auth: false });
  assert.equal(listBefore.status, 200);
  assert.equal(listBefore.text.includes(draft.title), false);

  const draftDirect = await req(`/blog/${draft.slug}`, { auth: false });
  assert.equal(draftDirect.status, 404);
  assert.ok(draftDirect.text.includes('noindex,nofollow'));

  const sitemapDraft = await req('/sitemap.xml', { auth: false });
  assert.equal(sitemapDraft.text.includes(draft.slug), false);

  // Admin preview token works on draft
  const previewRes = await req(createDraft.json.previewUrl, { auth: false });
  assert.equal(previewRes.status, 200);
  assert.ok(previewRes.text.includes('ADMIN PREVIEW MODE'));

  // Future scheduled post also stays hidden (404 publicly)
  const futureDate = new Date(Date.now() + 86400000).toISOString();
  const schedRes = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Upcoming Future Venture Post',
      status: 'scheduled',
      published_at: futureDate,
      content_html: '<p>Future launch notes.</p>',
    }),
  });
  assert.equal(schedRes.status, 201);
  const futureDirect = await req(`/blog/${schedRes.json.blog.slug}`, { auth: false });
  assert.equal(futureDirect.status, 404);

  // Publish first article
  const pubRes = await req(`/api/admin/blogs?id=${draft.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'published' }),
  });
  assert.equal(pubRes.status, 200);

  // Blog listing shows article, category filter, search, and NO blog link in main nav
  const pubList = await req('/blog', { auth: false });
  assert.equal(pubList.status, 200);
  assert.ok(pubList.text.includes(draft.title));
  const navPart = pubList.text.match(/<nav aria-label="Primary"[\s\S]*?<\/nav>/)[0];
  assert.equal(/\/blog/i.test(navPart), false);

  // Individual article page checks
  const articleRes = await req(`/blog/${draft.slug}`, { auth: false });
  assert.equal(articleRes.status, 200);
  const html = articleRes.text;

  // Strictly single <h1> on article page
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  assert.equal(h1Count, 1, 'Article page must render strictly a single H1');

  // XSS stripped & sanitized
  assert.equal(html.includes('<script>window.__xss'), false);
  assert.equal(html.includes('onerror='), false);
  assert.equal(html.includes('javascript:alert'), false);

  // Semantic structures & SEO / Schemas
  assert.ok(html.includes('id="community-circulation"'), 'TOC heading ID injected');
  assert.ok(html.includes('<table><thead><tr><th>Sector</th>'), 'Table preserved');
  assert.ok(html.includes('Key Takeaways &amp; Quick Summary'));
  assert.ok(html.includes('Frequently Asked Questions'));
  assert.ok(html.includes('<title>Local Markets Empowering Kerala Families | EFAZONE</title>'));
  assert.ok(html.includes('property="og:type" content="article"'));
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(html.includes('"@type": "BlogPosting"'));
  assert.ok(html.includes('"@type": "BreadcrumbList"'));
  assert.ok(html.includes('"@type": "FAQPage"'));

  // Sitemap includes published indexable URL & robots.txt valid
  const sitemapPub = await req('/sitemap.xml', { auth: false });
  assert.equal(sitemapPub.status, 200);
  assert.ok(sitemapPub.text.includes(`/blog/${draft.slug}`));

  const robotsRes = await req('/robots.txt', { auth: false });
  assert.equal(robotsRes.status, 200);
  assert.ok(robotsRes.text.includes('Sitemap:'));
  assert.ok(robotsRes.text.includes('Disallow: /admin'));

  // Noindex excludes article from sitemap.xml
  await req(`/api/admin/blogs?id=${draft.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ no_index: true }),
  });
  const sitemapNoIndex = await req('/sitemap.xml', { auth: false });
  assert.equal(sitemapNoIndex.text.includes(`/blog/${draft.slug}`), false);

  // Restore indexability & test Duplicate
  await req(`/api/admin/blogs?id=${draft.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ no_index: false }),
  });
  const dupRes = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'duplicate', id: draft.id }),
  });
  assert.equal(dupRes.status, 201);
  assert.equal(dupRes.json.blog.status, 'draft');

  // Soft Delete -> public 404 + removed from sitemap
  const catBlocked = await req(`/api/admin/categories?id=${category.id}`, { method: 'DELETE' });
  assert.equal(catBlocked.status, 409, 'Category with assigned blog must block delete');

  const delRes = await req(`/api/admin/blogs?id=${draft.id}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  const afterDel = await req(`/blog/${draft.slug}`, { auth: false });
  assert.equal(afterDel.status, 404);
  const sitemapDel = await req('/sitemap.xml', { auth: false });
  assert.equal(sitemapDel.text.includes(`/blog/${draft.slug}`), false);

  // Restore -> public 200 again
  const restRes = await req(`/api/admin/blogs?id=${draft.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'restore' }),
  });
  assert.equal(restRes.status, 200);
  const afterRestore = await req(`/blog/${draft.slug}`, { auth: false });
  assert.equal(afterRestore.status, 200);
});

test('5. Dynamic Current-Domain Homepage Linking works across any host/TLD, skips nested/heading/duplicate links, and respects Admin toggle & keywords', async () => {
  const unauthSettings = await req('/api/admin/blog-settings', { auth: false });
  assert.equal(unauthSettings.status, 401);

  const created = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Dynamic Brand Domain Linking Test',
      status: 'published',
      content_html:
        '<h2>About EFAZONE Services</h2>' +
        '<p><img src="https://example.com/p.webp" alt="EFAZONE official" /> Contact <a href="/contact">EFAZONE Desk</a> anytime.</p>' +
        '<p>Today EFAZONE India Pvt Ltd connects communities while EFAZONE expands into new areas.</p>',
    }),
  });
  assert.equal(created.status, 201);
  const post = created.json.blog;

  // Stored DB content must remain completely untouched
  assert.equal(post.content_html.includes('data-brand-autolink'), false);

  // Test across multiple arbitrary domains & TLDs via X-Forwarded-Host / X-Forwarded-Proto
  for (const host of ['efazon-e.vercel.app', 'efazone.com', 'efazone.in', 'future-brand.ae', 'enterprise.co.uk']) {
    const res = await req(`/blog/${post.slug}`, {
      auth: false,
      headers: {
        'x-forwarded-host': host,
        'x-forwarded-proto': 'https',
      },
    });
    assert.equal(res.status, 200);
    const expectedHref = `href="https://${host}/"`;
    assert.ok(res.text.includes(`${expectedHref} data-brand-autolink="true">EFAZONE India Pvt Ltd</a>`), `Must link first body occurrence to ${expectedHref}`);

    // Strictly one autolink (no duplicate links, headings & existing <a> skipped cleanly)
    const matches = res.text.match(/data-brand-autolink="true"/g) || [];
    assert.equal(matches.length, 1, `Should inject strictly 1 brand autolink for ${host}`);
    assert.ok(res.text.includes('<a href="/contact">EFAZONE Desk</a>'), 'Existing anchor must remain non-nested');
  }

  // Disabling feature hides auto-links on next render
  const disableRes = await req('/api/admin/blog-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false, keywords: ['EFAZONE India Pvt Ltd', 'EFAZONE'] }),
  });
  assert.equal(disableRes.status, 200);

  const disabledPage = await req(`/blog/${post.slug}`, {
    auth: false,
    headers: { 'x-forwarded-host': 'customdomain.xyz', 'x-forwarded-proto': 'https' },
  });
  assert.equal(disabledPage.text.includes('data-brand-autolink="true"'), false);

  // Re-enable with a custom keyword "EFAZONE Care"
  await req('/api/admin/blog-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, keywords: ['EFAZONE Care'] }),
  });
  const customPost = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Custom Brand Keyword Test',
      status: 'published',
      content_html: '<p>Discover EFAZONE Care across every town.</p>',
    }),
  });
  const customPage = await req(`/blog/${customPost.json.blog.slug}`, {
    auth: false,
    headers: { 'x-forwarded-host': 'efazone.net', 'x-forwarded-proto': 'https' },
  });
  assert.ok(customPage.text.includes('href="https://efazone.net/" data-brand-autolink="true">EFAZONE Care</a>'));

  // Explicit homepage link already present -> must NOT add duplicate homepage link
  const manualHomePost = await req('/api/admin/blogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Already Linked Homepage Post',
      status: 'published',
      content_html: '<p>Visit <a href="/">EFAZONE Home</a> or learn about EFAZONE Care.</p>',
    }),
  });
  const manualHomePage = await req(`/blog/${manualHomePost.json.blog.slug}`, {
    auth: false,
    headers: { 'x-forwarded-host': 'efazone.in', 'x-forwarded-proto': 'https' },
  });
  assert.equal(manualHomePage.text.includes('data-brand-autolink="true"'), false);
});

test('6. Missing Vercel/Supabase env vars degrade cleanly with clear setup status, and Supabase PostgREST adapter verifies tables & auth headers', async () => {
  const unauthStatus = await req('/api/admin/db-status', { auth: false });
  assert.equal(unauthStatus.status, 401);

  const prevVercel = process.env.VERCEL;
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevSecret = process.env.ADMIN_AUTH_SECRET;

  // Simulate Vercel deployment BEFORE env vars are configured
  process.env.VERCEL = '1';
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.ADMIN_AUTH_SECRET;

  try {
    const statusRes = await req('/api/admin/db-status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.configured, false);
    assert.deepEqual(statusRes.json.envChecks, {
      SUPABASE_URL: false,
      SUPABASE_SERVICE_ROLE_KEY: false,
      ADMIN_AUTH_SECRET: false,
    });
    assert.ok(statusRes.json.missingEnvVars.includes('SUPABASE_URL'));
    assert.ok(statusRes.json.missingEnvVars.includes('SUPABASE_SERVICE_ROLE_KEY'));
    assert.ok(statusRes.json.missingEnvVars.includes('ADMIN_AUTH_SECRET'));

    const adminBlogsRes = await req('/api/admin/blogs');
    assert.equal(adminBlogsRes.status, 503);
    assert.equal(adminBlogsRes.json.code, 'DATABASE_NOT_CONFIGURED');

    // Public blog & sitemap stay healthy (HTTP 200) without crashing
    const publicBlogRes = await req('/blog', { auth: false });
    assert.equal(publicBlogRes.status, 200);
    const publicSitemapRes = await req('/sitemap.xml', { auth: false });
    assert.equal(publicSitemapRes.status, 200);

    // Mock Supabase HTTP endpoint: first missing tables (PGRST205), then healthy tables + bucket
    let simulateTablesReady = false;
    const seenAuthHeaders = [];
    const sbMock = http.createServer((sreq, sres) => {
      seenAuthHeaders.push({ apikey: sreq.headers.apikey, auth: sreq.headers.authorization });
      sres.setHeader('Content-Type', 'application/json');
      if (sreq.url.startsWith('/storage/v1/bucket/blog-media')) {
        sres.statusCode = simulateTablesReady ? 200 : 404;
        return sres.end(JSON.stringify(simulateTablesReady ? { id: 'blog-media', public: true } : { error: 'Not found' }));
      }
      if (!simulateTablesReady) {
        sres.statusCode = 404;
        return sres.end(JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.blogs' in the schema cache" }));
      }
      sres.statusCode = 200;
      return sres.end(JSON.stringify([]));
    });
    await new Promise((r) => sbMock.listen(0, '127.0.0.1', r));
    const sbAddr = sbMock.address();

    try {
      process.env.SUPABASE_URL = `http://127.0.0.1:${sbAddr.port}`;
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-only-service-role-key';
      process.env.ADMIN_AUTH_SECRET = 'test-server-only-admin-secret';

      // Issue fresh session under test secret
      const relogin = await req('/api/admin/login', {
        auth: false,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'SHEMEER', password: 'SHEMEER@2026' }),
      });
      const testCookie = relogin.headers.get('set-cookie').split(';')[0];

      // Before SQL migration: migrationsReady = false, public /blog still 200
      const beforeMig = await fetch(`${baseUrl}/api/admin/db-status`, { headers: { Cookie: testCookie } });
      const beforeJson = await beforeMig.json();
      assert.equal(beforeJson.connected, true);
      assert.equal(beforeJson.migrationsReady, false);
      assert.ok(beforeJson.missingTables.includes('blogs'));

      const pubDuringMig = await req('/blog', { auth: false });
      assert.equal(pubDuringMig.status, 200);

      // After SQL migration: connected = true, migrationsReady = true, bucketReady = true
      simulateTablesReady = true;
      const afterMig = await fetch(`${baseUrl}/api/admin/db-status`, { headers: { Cookie: testCookie } });
      const afterJson = await afterMig.json();
      assert.equal(afterJson.connected, true);
      assert.equal(afterJson.migrationsReady, true);
      assert.equal(afterJson.bucketReady, true);
      assert.deepEqual(afterJson.missingEnvVars, []);

      // Never leaks secret key in API response
      const rawText = JSON.stringify(afterJson);
      assert.equal(rawText.includes('test-server-only-service-role-key'), false);
      assert.equal(rawText.includes('test-server-only-admin-secret'), false);
      assert.ok(seenAuthHeaders.every((h) => h.apikey === 'test-server-only-service-role-key' && h.auth === 'Bearer test-server-only-service-role-key'));
    } finally {
      await new Promise((r) => sbMock.close(r));
    }
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.ADMIN_AUTH_SECRET;
    else process.env.ADMIN_AUTH_SECRET = prevSecret;
  }
});

test('7. Admin Custom Sections & Site CMS Content persist to database & serve publicly', async () => {
  // Unauthenticated access to admin site-content must be rejected
  const unauthGet = await req('/api/admin/site-content', { auth: false });
  assert.equal(unauthGet.status, 401);

  const unauthPut = await req('/api/admin/site-content', {
    auth: false,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ brand: { name: 'EFAZONE' }, customSections: [] }),
  });
  assert.equal(unauthPut.status, 401);

  // Upload image via admin upload endpoint for custom section
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const uploadRes = await req('/api/admin/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl: tinyPng, filename: 'custom-sec-photo.png', folder: 'cms' }),
  });
  assert.equal(uploadRes.status, 201);
  assert.ok(uploadRes.json.url);

  // Save site CMS content with a new custom section (plus unsafe link that must be sanitized)
  const cmsPayload = {
    brand: { name: 'EFAZONE India Pvt Ltd' },
    hero: { h1Prefix: 'THE BEST ', h1Highlight: 'MULTI-SECTOR COMPANY', h1Suffix: ' IN INDIA AND GCC' },
    customSections: [
      {
        id: 'sec-test-1',
        placement: 'after-founder',
        theme: 'light-blue',
        eyebrow: 'Launch Update',
        heading: 'Tirur Logistics Expansion',
        body: 'Now serving even more local businesses.',
        ctaText: 'Contact Us',
        ctaUrl: 'https://efazon-e.vercel.app/contact.html',
        images: [{ url: uploadRes.json.url, caption: 'Launch Photo' }],
      },
      {
        id: 'sec-test-2',
        placement: 'after-faq',
        theme: 'white',
        eyebrow: 'Unsafe Check',
        heading: 'Sanitized CTA',
        body: 'Test',
        ctaText: 'Click',
        ctaUrl: 'javascript:alert(1)',
        images: [],
      },
    ],
  };

  const saveRes = await req('/api/admin/site-content', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cmsPayload),
  });
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.json.ok, true);
  assert.equal(saveRes.json.content.customSections.length, 2);
  assert.equal(saveRes.json.content.customSections[1].ctaUrl, '#location', 'Unsafe javascript: URL must be neutralized');

  // Admin reload fetches saved customSections from DB
  const adminGet = await req('/api/admin/site-content');
  assert.equal(adminGet.status, 200);
  assert.equal(adminGet.json.exists, true);
  assert.equal(adminGet.json.content.customSections[0].heading, 'Tirur Logistics Expansion');
  assert.equal(adminGet.json.content.customSections[0].images[0].url, uploadRes.json.url);

  // Public site-content endpoint serves saved customSections to visitors
  const pubGet = await req('/api/public/site-content', { auth: false });
  assert.equal(pubGet.status, 200);
  assert.equal(pubGet.json.exists, true);
  assert.equal(pubGet.json.content.customSections[0].heading, 'Tirur Logistics Expansion');
  assert.equal(pubGet.json.content.customSections[0].images[0].url, uploadRes.json.url);
});

test('8. 4 Published EFAZONE blogs serve publicly without Vercel DB env vars AND auto-seed into fresh DB for Admin control', async () => {
  const prevVercel = process.env.VERCEL;
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevDisableSeed = process.env.EFAZONE_DISABLE_AUTO_SEED;
  const prevLocalDir = process.env.LOCAL_DEV_DIR;

  // Part A: Vercel without Supabase env vars still serves all 4 published blogs publicly
  process.env.VERCEL = '1';
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const pubList = await req('/blog', { auth: false });
    assert.equal(pubList.status, 200);
    assert.ok(pubList.text.includes('How Multi-Sector Businesses Are Transforming Local Economies'));
    assert.ok(pubList.text.includes('The Future of Local Businesses in Kerala'));
    assert.ok(pubList.text.includes('How Digital Services Make Everyday Life Easier'));
    assert.ok(pubList.text.includes('EFAZONE: Building Better Opportunities Through Multiple Services'));
    assert.ok(pubList.text.includes('4 published articles'));

    const pubArticle = await req('/blog/how-multi-sector-businesses-are-transforming-local-economies', { auth: false });
    assert.equal(pubArticle.status, 200);
    assert.ok(pubArticle.text.includes('How Multi-Sector Businesses Are Transforming Local Economies'));

    const sitemapRes = await req('/sitemap.xml', { auth: false });
    assert.equal(sitemapRes.status, 200);
    assert.ok(sitemapRes.text.includes('/blog/efazone-building-better-opportunities-through-multiple-services'));
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }

  // Part B: Fresh DB with auto-seed enabled automatically populates 4 published editable blogs in Admin
  const freshSeedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efazone-autoseed-test-'));
  process.env.LOCAL_DEV_DIR = freshSeedDir;
  delete process.env.VERCEL;
  delete process.env.EFAZONE_DISABLE_AUTO_SEED;
  try {
    const { getAdminBlogDashboard } = await import('../lib/blog-repo.js');
    const dash = await getAdminBlogDashboard({ status: 'all' });
    assert.equal(dash.stats.total, 4);
    assert.equal(dash.stats.published, 4);
    assert.equal(dash.items.length, 4);
  } finally {
    closeLocalSqliteDbs();
    fs.rmSync(freshSeedDir, { recursive: true, force: true });
    process.env.LOCAL_DEV_DIR = prevLocalDir;
    if (prevDisableSeed === undefined) delete process.env.EFAZONE_DISABLE_AUTO_SEED;
    else process.env.EFAZONE_DISABLE_AUTO_SEED = prevDisableSeed;
  }
});

test('9. Static blog.html + 4 blog/<slug>.html pages work without DB and admin.html has NO blog options', () => {
  const adminHtml = fs.readFileSync(path.join(process.cwd(), 'admin.html'), 'utf8');
  assert.equal(adminHtml.includes('data-tab="blogManager"'), false, 'Admin must not have Blog Manager tab');
  assert.equal(adminHtml.includes('assets/admin-blog.js'), false, 'Admin must not load admin-blog.js');

  const vercelJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));
  assert.equal(vercelJson.cleanUrls, true);
  assert.equal((vercelJson.rewrites || []).some((r) => r.source === '/blog' || r.source === '/blog/:slug'), false);

  // Enforce Vercel Hobby plan limit (<= 12 Serverless Functions in api/)
  function countFilesRec(dir) {
    let n = 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) n += countFilesRec(full);
      else n += 1;
    }
    return n;
  }
  const apiFnCount = countFilesRec(path.join(process.cwd(), 'api'));
  assert.ok(apiFnCount <= 12, `api/ has ${apiFnCount} functions, exceeding Vercel Hobby limit of 12`);

  const blogListHtml = fs.readFileSync(path.join(process.cwd(), 'blog.html'), 'utf8');
  assert.ok(blogListHtml.includes('How Multi-Sector Businesses Are Transforming Local Economies'));
  assert.ok(blogListHtml.includes('The Future of Local Businesses in Kerala'));
  assert.ok(blogListHtml.includes('How Digital Services Make Everyday Life Easier'));
  assert.ok(blogListHtml.includes('EFAZONE: Building Better Opportunities Through Multiple Services'));
  assert.ok(blogListHtml.includes('data-blog-card="true"'));
  assert.equal((blogListHtml.match(/<article\s+data-blog-card="true"/g) || []).length, 4, 'Static blog.html must tag strictly 4 grid cards');

  const navPart = blogListHtml.match(/<nav aria-label="Primary"[\s\S]*?<\/nav>/)[0];
  assert.equal(/\/blog/i.test(navPart), false, 'Blog must NOT appear in main nav');

  const slugs = [
    'how-multi-sector-businesses-are-transforming-local-economies',
    'the-future-of-local-businesses-in-kerala',
    'how-digital-services-make-everyday-life-easier',
    'efazone-building-better-opportunities-through-multiple-services',
  ];
  for (const slug of slugs) {
    const filePath = path.join(process.cwd(), 'blog', `${slug}.html`);
    assert.ok(fs.existsSync(filePath), `Missing static article HTML: ${slug}.html`);
    const html = fs.readFileSync(filePath, 'utf8');
    const h1Count = (html.match(/<h1\b/gi) || []).length;
    assert.equal(h1Count, 1, `${slug}.html must have strictly 1 H1`);
    assert.ok(html.includes('Frequently Asked Questions'));
    assert.ok(html.includes('data-brand-autolink="true"'));
    assert.ok(html.includes('"@type": "BlogPosting"'));
  }
});

test('10. Homepage SEO audit validation: Title=H1, Meta<=135, Canonical, Favicons, OG/Twitter, Schema, WebP logos, HSTS', async () => {
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');

  // Title === H1 exact text
  const expectedTitle = 'THE BEST MULTI-SECTOR COMPANY IN INDIA AND GCC';
  const titleMatch = indexHtml.match(/<title>([\s\S]*?)<\/title>/i);
  assert.ok(titleMatch, 'Missing <title>');
  assert.equal(titleMatch[1].trim(), expectedTitle);

  const h1Matches = [...indexHtml.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  assert.equal(h1Matches.length, 1, 'Homepage must have strictly 1 H1');
  const h1Text = h1Matches[0][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(h1Text, expectedTitle);

  // Meta description <= 135 chars
  const descMatch = indexHtml.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  assert.ok(descMatch, 'Missing meta description');
  assert.ok(descMatch[1].length > 40 && descMatch[1].length <= 135, `Meta description length ${descMatch[1].length} must be <= 135`);

  // Strictly 1 HTTPS canonical tag
  const canonMatches = [...indexHtml.matchAll(/<link\s+rel="canonical"\s+href="([^"]*)"/gi)];
  assert.equal(canonMatches.length, 1, 'Homepage must have strictly 1 canonical tag');
  assert.ok(canonMatches[0][1].startsWith('https://'), 'Canonical URL must use HTTPS');

  // Language = en, NO hreflang, NO dummy GA4
  assert.ok(/<html\s+lang="en"/i.test(indexHtml));
  assert.equal(/hreflang=/i.test(indexHtml), false, 'Must not add unnecessary hreflang');
  assert.equal(/googletagmanager\.com|G-XXXX/i.test(indexHtml), false, 'Must not add dummy GA4 tracking');

  // Favicons linked & files exist on disk
  for (const iconPath of ['/favicon.ico', '/assets/favicon-32x32.png', '/assets/favicon-16x16.png', '/assets/apple-touch-icon.png']) {
    assert.ok(indexHtml.includes(iconPath), `Missing favicon link ${iconPath}`);
    assert.ok(fs.existsSync(path.join(process.cwd(), iconPath.slice(1))), `Missing favicon file ${iconPath}`);
  }

  // Open Graph & Twitter Cards
  for (const prop of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height']) {
    assert.ok(indexHtml.includes(`property="${prop}"`), `Missing OG tag ${prop}`);
  }
  for (const tw of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
    assert.ok(indexHtml.includes(`name="${tw}"`), `Missing Twitter tag ${tw}`);
  }
  assert.ok(fs.existsSync(path.join(process.cwd(), 'assets', 'og-image.png')));

  // JSON-LD Organization + WebSite validation (no fake 2017 foundingDate, no empty fields, no fake sameAs)
  const ldMatch = indexHtml.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert.ok(ldMatch, 'Missing JSON-LD structured data');
  const schema = JSON.parse(ldMatch[1]);
  assert.ok(Array.isArray(schema['@graph']) && schema['@graph'].length === 2);
  const org = schema['@graph'].find((n) => n['@type'] === 'Organization');
  const site = schema['@graph'].find((n) => n['@type'] === 'WebSite');
  assert.ok(org && site, 'Must contain linked Organization & WebSite nodes');
  assert.equal(org.name, 'EFAZONE India Pvt Ltd');
  assert.equal(org.foundingDate, undefined, 'Must not set unverified 2017 as legal foundingDate');
  assert.equal(org.email, undefined, 'Must not fabricate unverified email');
  assert.deepEqual(
    org.sameAs,
    [
      'https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/',
      'https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj',
    ],
    'sameAs must contain strictly verified official social URLs only'
  );
  assert.equal(site.publisher['@id'], org['@id']);

  // Optimized WebP + PNG logo usages (< 70 KB each, explicit width & height)
  assert.equal(indexHtml.includes('src="assets/efazone-logo.png"'), false, 'Homepage must not download oversized 681 KB logo PNG');
  assert.ok(fs.statSync(path.join(process.cwd(), 'assets', 'efazone-logo-sm.webp')).size < 20000);
  assert.ok(fs.statSync(path.join(process.cwd(), 'assets', 'efazone-logo-hero.webp')).size < 40000);
  assert.ok((indexHtml.match(/width="96"\s+height="130"/g) || []).length === 2);
  assert.ok((indexHtml.match(/width="192"\s+height="261"/g) || []).length === 1);

  // HSTS in vercel.json without includeSubDomains or preload
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));
  const globalHdr = (vercelCfg.headers || []).find((h) => h.source === '/(.*)');
  assert.ok(globalHdr, 'Missing global Vercel headers');
  const hsts = (globalHdr.headers || []).find((x) => x.key === 'Strict-Transport-Security');
  assert.ok(hsts && hsts.value === 'max-age=31536000', 'HSTS must be configured cleanly with max-age=31536000');

  // Verify all unique internal page routes respond HTTP 200 cleanly on app server
  for (const route of ['/', '/contact.html', '/blog', '/admin', '/admin.html', '/favicon.ico', '/assets/site.css', '/assets/blog.css', '/assets/admin.css', '/assets/efazone-logo-sm.webp', '/assets/efazone-logo-hero.webp', '/assets/og-image.png']) {
    const r = await req(route, { auth: false });
    assert.equal(r.status, 200, `Internal route/asset ${route} failed with HTTP ${r.status}`);
  }

  // Root routing & customer-view isolation checks
  const rootRes = await req('/', { auth: false });
  assert.ok(rootRes.text.includes('href="assets/site.css"'), 'Homepage must use local bundled site.css');
  assert.equal(rootRes.text.includes('cdn.tailwindcss.com'), false, 'Homepage must not rely on external Tailwind CDN');
  assert.equal(rootRes.text.includes('assets/cms-sync.js'), false, 'Customer root view must isolate/omit cms-sync.js');
  assert.equal(rootRes.text.includes('admin.html'), false, 'Customer root view must not expose admin.html hooks');
  assert.equal(rootRes.text.includes('id="login-form"'), false, 'Root route must never serve Admin login view');

  const contactPageRes = await req('/contact.html', { auth: false });
  assert.ok(contactPageRes.text.includes('href="assets/site.css"'));
  assert.equal(contactPageRes.text.includes('assets/cms-sync.js'), false);
  assert.equal(contactPageRes.text.includes('admin.html'), false);

  // Centralized config check
  const { SITE_SEO_CONFIG, getVerifiedSameAsUrls } = await import('../config/seo-config.js');
  assert.equal(SITE_SEO_CONFIG.organization.legalName, 'EFAZONE India Pvt Ltd');
  assert.deepEqual(getVerifiedSameAsUrls(), [
    'https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/',
    'https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj',
  ]);

  // Verified 18px social & Call icons in Header (after CONTACT + separator), Mobile menu & Footer
  assert.ok(indexHtml.includes('id="cms-header-social-icons"'));
  assert.ok(indexHtml.includes('id="cms-mobile-social-icons"'));
  assert.ok(indexHtml.includes('id="cms-footer-social-icons"'));
  assert.equal(indexHtml.includes('id="cms-hero-social-icons"'), false, 'Hero must stay clean without floating social icons');
  assert.ok(indexHtml.includes('https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/'));
  assert.ok(indexHtml.includes('https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj'));
  assert.ok((indexHtml.match(/aria-label="Call"\s+title="Call \+91 9856 668 822"/g) || []).length === 1, 'Call icon should appear in footer only');
  assert.equal(indexHtml.includes('href="#"'), false, 'Must never render placeholder href="#" social icons');

  const contactHtml = fs.readFileSync(path.join(process.cwd(), 'contact.html'), 'utf8');
  for (const [label, html] of [
    ['index.html', indexHtml],
    ['contact.html', contactHtml],
  ]) {
    for (const id of ['cms-header-social-icons', 'cms-mobile-social-icons']) {
      const m = html.match(new RegExp(`id="${id}"[\\s\\S]*?<\\/div>`));
      assert.ok(m, `${label} missing ${id}`);
      const labels = [...m[0].matchAll(/aria-label="(Call|Instagram|WhatsApp|Facebook)"/g)].map((x) => x[1]);
      assert.deepEqual(labels, ['Instagram', 'WhatsApp', 'Facebook'], `${label} #${id} must show 3 icons (no Call in header)`);
    }
    const footerMatch = html.match(/id="cms-footer-social-icons"[\s\S]*?<\/div>/);
    assert.ok(footerMatch, `${label} missing cms-footer-social-icons`);
    const footerLabels = [...footerMatch[0].matchAll(/aria-label="(Call|Instagram|WhatsApp|Facebook)"/g)].map((x) => x[1]);
    assert.deepEqual(footerLabels, ['Call', 'Instagram', 'WhatsApp', 'Facebook'], `${label} footer icon order mismatch`);
  }

  // Verified Google Maps direct link check across homepage, contact page, and CMS defaults
  const expectedMapUrl = 'https://maps.app.goo.gl/PqSDWaQ57tMu5piq6?g_st=aw';
  assert.ok(indexHtml.includes(expectedMapUrl), 'Homepage missing updated Google Maps link');
  assert.ok(fs.readFileSync(path.join(process.cwd(), 'contact.html'), 'utf8').includes(expectedMapUrl), 'Contact page missing updated Google Maps link');
  const siteContentJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'site-content.json'), 'utf8'));
  assert.equal(siteContentJson.location.mapDirectUrl, expectedMapUrl);

  // Google Search Console meta verification tag check
  assert.ok(
    indexHtml.includes('<meta name="google-site-verification" content="zpD-axCdDX0eQ3KhqWlDRSgxypDMXTb3-ciHBS_TobM" />'),
    'Homepage missing primary Google site verification meta tag'
  );
  assert.ok(
    indexHtml.includes('<meta name="google-site-verification" content="sSgukvBmGL5xVs1TD4uM9pMgCdUpY2hpoSx66qjmylc" />'),
    'Homepage missing Google site verification meta tag'
  );
  assert.ok(
    indexHtml.includes('<meta name="google-site-verification" content="MQS6VKbhQ8dAajoccCS_vqlEpdE22GZj41biKlLpxww" />'),
    'Homepage missing Google site verification meta tag MQS6VKbhQ8dAajoccCS_vqlEpdE22GZj41biKlLpxww'
  );
});

test('11. Admin Save This System persistent auto-login & credential-version invalidation', async () => {
  const adminHtml = fs.readFileSync(path.join(process.cwd(), 'admin.html'), 'utf8');
  assert.ok(adminHtml.includes('id="save-device-modal"'));
  assert.ok(adminHtml.includes('id="save-device-confirm-btn"'));
  assert.ok(adminHtml.includes('id="profile-device-action-btn"'));
  assert.ok(adminHtml.includes('id="auth-checking-view"'));
  assert.ok(adminHtml.includes('id="mobile-admin-bottom-nav"'));
  assert.ok(adminHtml.includes('id="mobile-nav-home-btn"'));
  assert.ok(adminHtml.includes('id="mobile-nav-save-btn"'));
  assert.ok(adminHtml.includes('id="mobile-nav-menu-btn"'));
  assert.ok(adminHtml.includes('id="mobile-sections-drawer"'));

  // 1. Normal login starts unremembered (no persistent Max-Age)
  const loginRes = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'SHEMEER', password: 'SHEMEER@2026' }),
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.json.remembered, false);
  assert.ok(loginRes.json.token);

  // 2. Confirm "Save This System" upgrades session to 365-day persistent token & cookie
  const rememberRes = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${loginRes.json.token}`,
    },
    body: JSON.stringify({ action: 'remember' }),
  });
  assert.equal(rememberRes.status, 200);
  assert.equal(rememberRes.json.remembered, true);
  assert.ok(rememberRes.json.token);
  const rememberCookie = rememberRes.headers.get('set-cookie') || '';
  assert.ok(/Max-Age=31536000/i.test(rememberCookie), 'Saved system cookie must have 365-day Max-Age');

  // 3. Re-opening Admin link using saved Bearer token (even without cookies) auto-authenticates and renews cookie
  const savedToken = rememberRes.json.token;
  const autoLoginRes = await req('/api/admin/login', {
    auth: false,
    headers: { Authorization: `Bearer ${savedToken}` },
  });
  assert.equal(autoLoginRes.status, 200);
  assert.equal(autoLoginRes.json.authenticated, true);
  assert.equal(autoLoginRes.json.username, 'SHEMEER');
  assert.equal(autoLoginRes.json.remembered, true);
  assert.ok(autoLoginRes.json.token);
  assert.ok(/Max-Age=31536000/i.test(autoLoginRes.headers.get('set-cookie') || ''));

  // 4. Saved token works on protected admin CMS API
  const cmsRes = await req('/api/admin/site-content', {
    auth: false,
    headers: { Authorization: `Bearer ${autoLoginRes.json.token}` },
  });
  assert.equal(cmsRes.status, 200);

  // 5. "Forget This System" downgrades back to non-remembered
  const forgetRes = await req('/api/admin/login', {
    auth: false,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${autoLoginRes.json.token}`,
    },
    body: JSON.stringify({ action: 'forget' }),
  });
  assert.equal(forgetRes.status, 200);
  assert.equal(forgetRes.json.remembered, false);

  // 6. Changing ADMIN_PASSWORD or ADMIN_USERNAME automatically invalidates previously saved device tokens
  const prevPass = process.env.ADMIN_PASSWORD;
  const prevUser = process.env.ADMIN_USERNAME;
  try {
    process.env.ADMIN_PASSWORD = 'TEMP_CHANGED_PASS_999';
    const invalidatedPassRes = await req('/api/admin/login', {
      auth: false,
      headers: { Authorization: `Bearer ${savedToken}` },
    });
    assert.equal(invalidatedPassRes.status, 401);

    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;

    process.env.ADMIN_USERNAME = 'OTHER_ADMIN';
    const invalidatedUserRes = await req('/api/admin/login', {
      auth: false,
      headers: { Authorization: `Bearer ${savedToken}` },
    });
    assert.equal(invalidatedUserRes.status, 401);
  } finally {
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
    if (prevUser === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = prevUser;
  }
});
