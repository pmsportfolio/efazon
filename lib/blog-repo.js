import { getConfig } from './config.js';
import {
  DEFAULT_BRAND_LINK_SETTINGS,
  normalizeBrandLinkSettings,
  sanitizeBrandKeywords,
} from './brand-linker.js';
import {
  formatUtcIso,
  isValidSlug,
  sanitizeArticleHtml,
  sanitizeUrl,
  slugify,
  stripHtml,
} from './sanitize.js';
import { sqliteAdapter } from './sqlite-adapter.js';
import { supabaseAdapter } from './supabase-client.js';
import { DEFAULT_PUBLISHED_BLOGS_BUNDLE } from './default-blogs-data.js';

let autoSeedPromise = null;

function getBuiltInBundleHydrated() {
  const bundle = DEFAULT_PUBLISHED_BLOGS_BUNDLE || { categories: [], blogs: [] };
  const blogs = (bundle.blogs || []).map((b) => ({
    ...b,
    deleted_at: null,
    status: 'published',
  }));
  const catMap = new Map();
  for (const b of blogs) {
    if (b.category && b.category.slug) {
      const prev = catMap.get(b.category.slug);
      if (prev) prev.article_count += 1;
      else catMap.set(b.category.slug, { ...b.category, article_count: 1 });
    }
  }
  const tagMap = new Map();
  for (const b of blogs) {
    for (const t of b.tags || []) {
      const prev = tagMap.get(t.slug);
      if (prev) prev.article_count += 1;
      else tagMap.set(t.slug, { id: t.slug, name: t.name, slug: t.slug, article_count: 1 });
    }
  }
  return {
    blogs,
    categories: Array.from(catMap.values()),
    tags: Array.from(tagMap.values()),
  };
}

async function autoSeedDefaultBlogsIfNeeded(adapter) {
  if (!adapter || process.env.EFAZONE_DISABLE_AUTO_SEED === '1') return false;
  if (autoSeedPromise) return autoSeedPromise;

  autoSeedPromise = (async () => {
    try {
      let seededSetting = null;
      try {
        seededSetting = await adapter.getSetting('default_blogs_seeded_v1');
      } catch (_) {
        seededSetting = null;
      }
      if (seededSetting && seededSetting.seeded) return false;

      const existingAll = await adapter.listAllBlogsRaw({ includeDeleted: true });
      if (existingAll.length > 0) {
        try {
          await adapter.upsertSetting('default_blogs_seeded_v1', {
            seeded: true,
            existingCount: existingAll.length,
            checkedAt: new Date().toISOString(),
          });
        } catch (_) {}
        return false;
      }

      const bundle = DEFAULT_PUBLISHED_BLOGS_BUNDLE || { categories: [], blogs: [] };
      const existingCats = await adapter.listCategories({ includeCounts: false, publishedOnly: false });
      const catBySlug = new Map((existingCats || []).map((c) => [c.slug, c]));

      for (const cat of bundle.categories || []) {
        if (!catBySlug.has(cat.slug)) {
          try {
            const created = await adapter.createCategory({
              name: cat.name,
              slug: cat.slug,
              description: cat.description || '',
              image_url: cat.image_url || null,
              image_alt: cat.image_alt || '',
            });
            catBySlug.set(created.slug, created);
          } catch (_) {}
        }
      }

      for (const b of bundle.blogs || []) {
        if (await adapter.slugExists(b.slug)) continue;
        const cat = b.categorySlug ? catBySlug.get(b.categorySlug) : b.category?.slug ? catBySlug.get(b.category.slug) : null;
        await adapter.createBlog(
          {
            title: b.title,
            slug: b.slug,
            excerpt: b.excerpt || '',
            content_html: b.content_html || '',
            featured_image_url: b.featured_image_url || null,
            featured_image_alt: b.featured_image_alt || '',
            additional_images: b.additional_images || [],
            category_id: cat ? cat.id : null,
            author_name: b.author_name || 'EFAZONE Editorial Team',
            author_designation: b.author_designation || '',
            status: 'published',
            is_featured: Boolean(b.is_featured),
            published_at: b.published_at || new Date().toISOString(),
            updated_at: new Date().toISOString(),
            related_blog_ids: [],
            key_takeaways: b.key_takeaways || [],
            seo_title: b.seo_title || '',
            meta_description: b.meta_description || '',
            focus_keyword: b.focus_keyword || '',
            canonical_url: '',
            og_title: b.og_title || '',
            og_description: b.og_description || '',
            og_image: b.og_image || '',
            twitter_title: b.twitter_title || '',
            twitter_description: b.twitter_description || '',
            twitter_image: b.twitter_image || '',
            schema_type: b.schema_type || 'BlogPosting',
            custom_schema_json: null,
            no_index: false,
          },
          (b.tags || []).map((t) => (typeof t === 'string' ? t : t.name)),
          (b.faqs || []).map((f) => ({ question: f.question, answer: f.answer }))
        );
      }

      try {
        await adapter.upsertSetting('default_blogs_seeded_v1', {
          seeded: true,
          count: (bundle.blogs || []).length,
          seededAt: new Date().toISOString(),
        });
      } catch (_) {}
      return true;
    } catch (_) {
      return false;
    } finally {
      autoSeedPromise = null;
    }
  })();

  return autoSeedPromise;
}

export function getAdapter({ requireConfiguredOnVercel = false } = {}) {
  const cfg = getConfig();
  if (cfg.hasSupabase) return supabaseAdapter;
  if (cfg.isVercel) {
    if (requireConfiguredOnVercel) {
      const missing = [];
      if (!cfg.hasSupabaseUrl) missing.push('SUPABASE_URL');
      if (!cfg.hasServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
      const err = new Error(
        `Database not configured on Vercel. Set ${missing.join(' and ')} in Environment Variables and run supabase/migrations/001_blog_system.sql, 002_brand_linking_settings.sql, and 003_seed_4_draft_blogs.sql.`
      );
      err.statusCode = 503;
      err.code = 'DATABASE_NOT_CONFIGURED';
      throw err;
    }
    return null;
  }
  return sqliteAdapter;
}

export async function getDatabaseStatusReport() {
  const cfg = getConfig();
  if (cfg.hasSupabase) {
    const health = await supabaseAdapter.verifyHealth();
    return {
      mode: 'supabase',
      configured: true,
      isVercel: cfg.isVercel,
      envChecks: {
        SUPABASE_URL: cfg.hasSupabaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: cfg.hasServiceRoleKey,
        ADMIN_AUTH_SECRET: cfg.hasAdminAuthSecret,
      },
      missingEnvVars: cfg.missingEnvVars,
      ...health,
    };
  }

  return {
    mode: cfg.isVercel ? 'unconfigured' : 'sqlite-local',
    configured: !cfg.isVercel,
    isVercel: cfg.isVercel,
    envChecks: {
      SUPABASE_URL: cfg.hasSupabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: cfg.hasServiceRoleKey,
      ADMIN_AUTH_SECRET: cfg.hasAdminAuthSecret,
    },
    missingEnvVars: cfg.missingEnvVars,
    connected: !cfg.isVercel,
    migrationsReady: !cfg.isVercel,
    bucketReady: !cfg.isVercel,
    missingTables: cfg.isVercel
      ? ['blog_categories', 'blogs', 'blog_tags', 'blog_tag_relations', 'blog_faqs', 'blog_settings']
      : [],
    connectionError: cfg.isVercel
      ? 'Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and ADMIN_AUTH_SECRET in Vercel Project Settings -> Environment Variables.'
      : '',
  };
}

export function isBlogPublishedAndActive(blog) {
  if (!blog || blog.deleted_at) return false;
  if (blog.status === 'published') return true;
  if (blog.status === 'scheduled' && blog.published_at) {
    return new Date(blog.published_at).getTime() <= Date.now();
  }
  return false;
}

function normalizeAdditionalImages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => ({
      url: sanitizeUrl(item?.url, { allowDataImage: true }),
      alt: String(item?.alt || '').trim().slice(0, 220),
      caption: String(item?.caption || '').trim().slice(0, 240),
    }))
    .filter((item) => Boolean(item.url));
}

function normalizeTakeaways(list) {
  if (!Array.isArray(list)) return [];
  return list.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 12);
}

function normalizeRelatedIds(list, selfId = null) {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(list.map((id) => String(id || '').trim()).filter((id) => id && id !== selfId))
  ).slice(0, 6);
}

async function resolveUniqueSlug(adapter, rawSlugOrTitle, excludeId = null) {
  const base = slugify(rawSlugOrTitle, 'article');
  let candidate = base;
  let counter = 2;
  while (await adapter.slugExists(candidate, excludeId)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

function validateAndSanitizeBlogPayload(payload, { isUpdate = false } = {}) {
  const title = payload.title !== undefined ? String(payload.title || '').trim() : undefined;
  if (!isUpdate && (!title || title.length < 3)) {
    const err = new Error('Blog title must be at least 3 characters.');
    err.statusCode = 400;
    throw err;
  }
  if (title !== undefined && title.length < 3) {
    const err = new Error('Blog title must be at least 3 characters.');
    err.statusCode = 400;
    throw err;
  }

  let status = payload.status;
  if (status !== undefined) {
    if (!['draft', 'published', 'scheduled'].includes(status)) {
      const err = new Error('Invalid status. Must be draft, published, or scheduled.');
      err.statusCode = 400;
      throw err;
    }
  } else if (!isUpdate) {
    status = 'draft';
  }

  let publishedAt = payload.published_at !== undefined ? formatUtcIso(payload.published_at) : undefined;
  if (status === 'published' && !publishedAt && !isUpdate) {
    publishedAt = new Date().toISOString();
  }
  if (status === 'scheduled') {
    if (!publishedAt) {
      const err = new Error('A valid scheduled publish date/time is required for scheduled posts.');
      err.statusCode = 400;
      throw err;
    }
  }

  let customSchema = payload.custom_schema_json;
  if (typeof customSchema === 'string') {
    const trimmed = customSchema.trim();
    if (!trimmed) {
      customSchema = null;
    } else {
      try {
        customSchema = JSON.parse(trimmed);
      } catch (_) {
        const err = new Error('Custom Schema JSON must be valid JSON.');
        err.statusCode = 400;
        throw err;
      }
    }
  }

  const schemaType = payload.schema_type !== undefined
    ? (['BlogPosting', 'Article', 'NewsArticle'].includes(payload.schema_type) ? payload.schema_type : 'BlogPosting')
    : undefined;

  const out = {};
  if (title !== undefined) out.title = title.slice(0, 220);
  if (payload.excerpt !== undefined) out.excerpt = String(payload.excerpt || '').trim().slice(0, 600);
  if (payload.content_html !== undefined) out.content_html = sanitizeArticleHtml(payload.content_html);
  if (payload.featured_image_url !== undefined) {
    out.featured_image_url = payload.featured_image_url
      ? sanitizeUrl(payload.featured_image_url, { allowDataImage: true }) || null
      : null;
  }
  if (payload.featured_image_alt !== undefined) out.featured_image_alt = String(payload.featured_image_alt || '').trim().slice(0, 220);
  if (payload.additional_images !== undefined) out.additional_images = normalizeAdditionalImages(payload.additional_images);
  if (payload.category_id !== undefined) out.category_id = payload.category_id ? String(payload.category_id).trim() : null;
  if (payload.author_name !== undefined) out.author_name = String(payload.author_name || '').trim().slice(0, 120) || 'EFAZONE Editorial Team';
  if (payload.author_designation !== undefined) out.author_designation = String(payload.author_designation || '').trim().slice(0, 160);
  if (status !== undefined) out.status = status;
  if (payload.is_featured !== undefined) out.is_featured = Boolean(payload.is_featured);
  if (publishedAt !== undefined) out.published_at = publishedAt;
  if (payload.updated_at !== undefined) out.updated_at = formatUtcIso(payload.updated_at) || new Date().toISOString();
  else out.updated_at = new Date().toISOString();

  if (payload.related_blog_ids !== undefined) out.related_blog_ids = normalizeRelatedIds(payload.related_blog_ids, payload.id);
  if (payload.key_takeaways !== undefined) out.key_takeaways = normalizeTakeaways(payload.key_takeaways);
  if (payload.seo_title !== undefined) out.seo_title = String(payload.seo_title || '').trim().slice(0, 160);
  if (payload.meta_description !== undefined) out.meta_description = String(payload.meta_description || '').trim().slice(0, 320);
  if (payload.focus_keyword !== undefined) out.focus_keyword = String(payload.focus_keyword || '').trim().slice(0, 120);
  if (payload.canonical_url !== undefined) {
    const can = String(payload.canonical_url || '').trim();
    out.canonical_url = can ? sanitizeUrl(can, { allowDataImage: false }) : '';
  }
  if (payload.og_title !== undefined) out.og_title = String(payload.og_title || '').trim().slice(0, 160);
  if (payload.og_description !== undefined) out.og_description = String(payload.og_description || '').trim().slice(0, 320);
  if (payload.og_image !== undefined) out.og_image = sanitizeUrl(payload.og_image, { allowDataImage: true });
  if (payload.twitter_title !== undefined) out.twitter_title = String(payload.twitter_title || '').trim().slice(0, 160);
  if (payload.twitter_description !== undefined) out.twitter_description = String(payload.twitter_description || '').trim().slice(0, 320);
  if (payload.twitter_image !== undefined) out.twitter_image = sanitizeUrl(payload.twitter_image, { allowDataImage: true });
  if (schemaType !== undefined) out.schema_type = schemaType;
  if (customSchema !== undefined) out.custom_schema_json = customSchema;
  if (payload.no_index !== undefined) out.no_index = Boolean(payload.no_index);

  return out;
}

function buildPublicListResponse({ allBlogs, categories, tags, q = '', category = '', tag = '', page = 1, limit = 9, dbConfigured = true }) {
  const published = allBlogs.filter(isBlogPublishedAndActive);
  published.sort((a, b) => new Date(b.published_at || b.created_at).getTime() - new Date(a.published_at || a.created_at).getTime());

  const featured = published.filter((b) => b.is_featured).slice(0, 2);

  const qNorm = String(q || '').trim().toLowerCase();
  const catSlug = String(category || '').trim().toLowerCase();
  const tagSlug = String(tag || '').trim().toLowerCase();

  let filtered = published;
  if (catSlug) {
    filtered = filtered.filter((b) => b.category && b.category.slug === catSlug);
  }
  if (tagSlug) {
    filtered = filtered.filter((b) => Array.isArray(b.tags) && b.tags.some((t) => t.slug === tagSlug));
  }
  if (qNorm) {
    filtered = filtered.filter((b) => {
      const hay = `${b.title} ${b.excerpt} ${b.focus_keyword} ${stripHtml(b.content_html)}`.toLowerCase();
      return hay.includes(qNorm);
    });
  }

  const cleanLimit = Math.min(Math.max(parseInt(limit, 10) || 9, 1), 30);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / cleanLimit));
  const cleanPage = Math.min(Math.max(parseInt(page, 10) || 1, 1), totalPages);
  const start = (cleanPage - 1) * cleanLimit;
  const items = filtered.slice(start, start + cleanLimit);

  return {
    items,
    featured,
    total,
    page: cleanPage,
    totalPages,
    hasMore: cleanPage < totalPages,
    categories: categories.filter((c) => c.article_count > 0 || c.slug === catSlug),
    tags: tags.filter((t) => t.article_count > 0 || t.slug === tagSlug),
    dbConfigured,
  };
}

export async function listPublicBlogs({ q = '', category = '', tag = '', page = 1, limit = 9 } = {}) {
  const adapter = getAdapter({ requireConfiguredOnVercel: false });
  if (!adapter) {
    const builtIn = getBuiltInBundleHydrated();
    return buildPublicListResponse({
      allBlogs: builtIn.blogs,
      categories: builtIn.categories,
      tags: builtIn.tags,
      q,
      category,
      tag,
      page,
      limit,
      dbConfigured: false,
    });
  }

  let allBlogs, categories, tags;
  try {
    allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: false });
    if (allBlogs.length === 0) {
      const seeded = await autoSeedDefaultBlogsIfNeeded(adapter);
      if (seeded) allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: false });
    }
    [categories, tags] = await Promise.all([
      adapter.listCategories({ includeCounts: true, publishedOnly: true }),
      adapter.listTags({ includeCounts: true, publishedOnly: true }),
    ]);
  } catch (err) {
    if (err?.code === 'DATABASE_NOT_CONFIGURED' || err?.code === 'MIGRATION_REQUIRED') {
      const builtIn = getBuiltInBundleHydrated();
      return buildPublicListResponse({
        allBlogs: builtIn.blogs,
        categories: builtIn.categories,
        tags: builtIn.tags,
        q,
        category,
        tag,
        page,
        limit,
        dbConfigured: false,
      });
    }
    throw err;
  }

  return buildPublicListResponse({
    allBlogs,
    categories,
    tags,
    q,
    category,
    tag,
    page,
    limit,
    dbConfigured: true,
  });
}

function selectRelatedArticles(blog, publishedPool) {
  let relatedBlogs = [];
  if (Array.isArray(blog.related_blog_ids) && blog.related_blog_ids.length > 0) {
    const byId = new Map(publishedPool.map((b) => [b.id, b]));
    relatedBlogs = blog.related_blog_ids.map((id) => byId.get(id)).filter(Boolean);
  }
  if (relatedBlogs.length < 3) {
    const existingIds = new Set(relatedBlogs.map((r) => r.id));
    const sameCat = publishedPool.filter(
      (b) => !existingIds.has(b.id) && blog.category_id && b.category_id === blog.category_id
    );
    const others = publishedPool.filter((b) => !existingIds.has(b.id) && (!blog.category_id || b.category_id !== blog.category_id));
    relatedBlogs = [...relatedBlogs, ...sameCat, ...others].slice(0, 3);
  }
  return relatedBlogs;
}

export async function getPublicBlogBySlug(slug, { allowPreview = false } = {}) {
  if (!slug) return null;
  const cleanSlug = String(slug).trim().toLowerCase();
  const adapter = getAdapter({ requireConfiguredOnVercel: false });

  if (!adapter) {
    const builtIn = getBuiltInBundleHydrated();
    const blog = builtIn.blogs.find((b) => b.slug === cleanSlug);
    if (!blog) return null;
    const publishedPool = builtIn.blogs.filter((b) => b.id !== blog.id && isBlogPublishedAndActive(b));
    return {
      blog,
      relatedBlogs: selectRelatedArticles(blog, publishedPool),
      isPreview: false,
      brandSettings: { ...DEFAULT_BRAND_LINK_SETTINGS, keywords: [...DEFAULT_BRAND_LINK_SETTINGS.keywords] },
    };
  }

  let blog;
  try {
    blog = await adapter.getBlogBySlugRaw(cleanSlug);
    if (!blog) {
      const seeded = await autoSeedDefaultBlogsIfNeeded(adapter);
      if (seeded) blog = await adapter.getBlogBySlugRaw(cleanSlug);
    }
  } catch (err) {
    if (err?.code === 'DATABASE_NOT_CONFIGURED' || err?.code === 'MIGRATION_REQUIRED') {
      const builtIn = getBuiltInBundleHydrated();
      const fallbackBlog = builtIn.blogs.find((b) => b.slug === cleanSlug);
      if (!fallbackBlog) return null;
      const publishedPool = builtIn.blogs.filter((b) => b.id !== fallbackBlog.id && isBlogPublishedAndActive(b));
      return {
        blog: fallbackBlog,
        relatedBlogs: selectRelatedArticles(fallbackBlog, publishedPool),
        isPreview: false,
        brandSettings: { ...DEFAULT_BRAND_LINK_SETTINGS, keywords: [...DEFAULT_BRAND_LINK_SETTINGS.keywords] },
      };
    }
    throw err;
  }
  if (!blog) return null;

  const isPublic = isBlogPublishedAndActive(blog);
  if (!isPublic && (!allowPreview || blog.deleted_at)) {
    return null;
  }

  const [allBlogs, brandSettings] = await Promise.all([
    adapter.listAllBlogsRaw({ includeDeleted: false }),
    getBrandLinkSettings(),
  ]);
  const publishedPool = allBlogs.filter((b) => b.id !== blog.id && isBlogPublishedAndActive(b));

  return { blog, relatedBlogs: selectRelatedArticles(blog, publishedPool), isPreview: !isPublic, brandSettings };
}

export async function listSitemapUrls() {
  const adapter = getAdapter({ requireConfiguredOnVercel: false });
  if (!adapter) {
    const builtIn = getBuiltInBundleHydrated();
    return { blogs: builtIn.blogs, categories: builtIn.categories };
  }

  let allBlogs, categories;
  try {
    allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: false });
    if (allBlogs.length === 0) {
      const seeded = await autoSeedDefaultBlogsIfNeeded(adapter);
      if (seeded) allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: false });
    }
    categories = await adapter.listCategories({ includeCounts: true, publishedOnly: true });
  } catch (err) {
    if (err?.code === 'DATABASE_NOT_CONFIGURED' || err?.code === 'MIGRATION_REQUIRED') {
      const builtIn = getBuiltInBundleHydrated();
      return { blogs: builtIn.blogs, categories: builtIn.categories };
    }
    throw err;
  }

  const indexableBlogs = allBlogs.filter((b) => isBlogPublishedAndActive(b) && !b.no_index);
  return {
    blogs: indexableBlogs,
    categories: categories.filter((c) => c.article_count > 0),
  };
}

export async function getAdminBlogDashboard({ q = '', status = 'all', categoryId = '' } = {}) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  let allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: true });
  if (allBlogs.length === 0) {
    const seeded = await autoSeedDefaultBlogsIfNeeded(adapter);
    if (seeded) {
      allBlogs = await adapter.listAllBlogsRaw({ includeDeleted: true });
    }
  }
  const [categories, tags] = await Promise.all([
    adapter.listCategories({ includeCounts: true, publishedOnly: false }),
    adapter.listTags({ includeCounts: true, publishedOnly: false }),
  ]);

  const active = allBlogs.filter((b) => !b.deleted_at);
  const trash = allBlogs.filter((b) => Boolean(b.deleted_at));
  const stats = {
    total: active.length,
    published: active.filter((b) => b.status === 'published').length,
    draft: active.filter((b) => b.status === 'draft').length,
    scheduled: active.filter((b) => b.status === 'scheduled').length,
    trash: trash.length,
    categories: categories.length,
  };

  let items = status === 'trash' ? trash : active;
  if (status && status !== 'all' && status !== 'trash') {
    items = items.filter((b) => b.status === status);
  }
  if (categoryId) {
    items = items.filter((b) => b.category_id === categoryId);
  }
  const qNorm = String(q || '').trim().toLowerCase();
  if (qNorm) {
    items = items.filter((b) => `${b.title} ${b.slug} ${b.author_name} ${b.excerpt}`.toLowerCase().includes(qNorm));
  }

  return { stats, items, categories, tags, backendMode: adapter.mode };
}

export async function getAdminBlogById(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.getBlogByIdRaw(id);
}

export async function createBlog(payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const data = validateAndSanitizeBlogPayload(payload, { isUpdate: false });
  const requestedSlug = payload.slug ? slugify(payload.slug) : slugify(data.title);
  if (!isValidSlug(requestedSlug)) {
    const err = new Error('Slug must use lowercase letters, numbers, and hyphens only.');
    err.statusCode = 400;
    throw err;
  }
  data.slug = await resolveUniqueSlug(adapter, requestedSlug);
  return adapter.createBlog(data, payload.tags || [], payload.faqs || []);
}

export async function updateBlog(id, payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const existing = await adapter.getBlogByIdRaw(id);
  if (!existing) {
    const err = new Error('Blog article not found.');
    err.statusCode = 404;
    throw err;
  }

  const data = validateAndSanitizeBlogPayload({ ...payload, id }, { isUpdate: true });
  if (payload.slug !== undefined) {
    const normalizedSlug = slugify(payload.slug || data.title || existing.title);
    if (!isValidSlug(normalizedSlug)) {
      const err = new Error('Invalid URL slug.');
      err.statusCode = 400;
      throw err;
    }
    data.slug = await resolveUniqueSlug(adapter, normalizedSlug, id);
  }
  if ((data.status === 'published' || payload.status === 'published') && !data.published_at && !existing.published_at) {
    data.published_at = new Date().toISOString();
  }
  return adapter.updateBlog(id, data, payload.tags, payload.faqs);
}

export async function duplicateBlog(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const orig = await adapter.getBlogByIdRaw(id);
  if (!orig) {
    const err = new Error('Blog article not found.');
    err.statusCode = 404;
    throw err;
  }
  const copySlug = await resolveUniqueSlug(adapter, `${orig.slug}-copy`);
  return adapter.createBlog(
    {
      title: `${orig.title} (Copy)`.slice(0, 220),
      slug: copySlug,
      excerpt: orig.excerpt,
      content_html: orig.content_html,
      featured_image_url: orig.featured_image_url,
      featured_image_alt: orig.featured_image_alt,
      additional_images: orig.additional_images || [],
      category_id: orig.category_id,
      author_name: orig.author_name,
      author_designation: orig.author_designation,
      status: 'draft',
      is_featured: false,
      published_at: null,
      updated_at: new Date().toISOString(),
      related_blog_ids: orig.related_blog_ids || [],
      key_takeaways: orig.key_takeaways || [],
      seo_title: orig.seo_title ? `${orig.seo_title} (Copy)`.slice(0, 160) : '',
      meta_description: orig.meta_description,
      focus_keyword: orig.focus_keyword,
      canonical_url: '',
      og_title: orig.og_title,
      og_description: orig.og_description,
      og_image: orig.og_image,
      twitter_title: orig.twitter_title,
      twitter_description: orig.twitter_description,
      twitter_image: orig.twitter_image,
      schema_type: orig.schema_type || 'BlogPosting',
      custom_schema_json: orig.custom_schema_json || null,
      no_index: Boolean(orig.no_index),
    },
    (orig.tags || []).map((t) => t.name),
    orig.faqs || []
  );
}

export async function softDeleteBlog(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.updateBlog(id, { deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }, undefined, undefined);
}

export async function restoreBlog(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.updateBlog(id, { deleted_at: null, updated_at: new Date().toISOString() }, undefined, undefined);
}

export async function permanentDeleteBlog(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.permanentDeleteBlog(id);
}

export async function listAdminCategories() {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.listCategories({ includeCounts: true, publishedOnly: false });
}

export async function createCategory(payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const name = String(payload.name || '').trim();
  if (name.length < 2) {
    const err = new Error('Category name must be at least 2 characters.');
    err.statusCode = 400;
    throw err;
  }
  const slug = slugify(payload.slug || name, 'category');
  return adapter.createCategory({
    name: name.slice(0, 120),
    slug,
    description: String(payload.description || '').trim().slice(0, 600),
    image_url: payload.image_url ? sanitizeUrl(payload.image_url, { allowDataImage: true }) || null : null,
    image_alt: String(payload.image_alt || '').trim().slice(0, 220),
  });
}

export async function updateCategory(id, payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const name = payload.name !== undefined ? String(payload.name || '').trim() : undefined;
  if (name !== undefined && name.length < 2) {
    const err = new Error('Category name must be at least 2 characters.');
    err.statusCode = 400;
    throw err;
  }
  const slug = payload.slug !== undefined ? slugify(payload.slug || name || 'category', 'category') : undefined;
  return adapter.updateCategory(id, {
    ...(name !== undefined ? { name: name.slice(0, 120) } : {}),
    ...(slug !== undefined ? { slug } : {}),
    ...(payload.description !== undefined ? { description: String(payload.description || '').trim().slice(0, 600) } : {}),
    ...(payload.image_url !== undefined
      ? { image_url: payload.image_url ? sanitizeUrl(payload.image_url, { allowDataImage: true }) || null : null }
      : {}),
    ...(payload.image_alt !== undefined ? { image_alt: String(payload.image_alt || '').trim().slice(0, 220) } : {}),
  });
}

export async function deleteCategory(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.deleteCategory(id);
}

export async function listAdminTags() {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.listTags({ includeCounts: true, publishedOnly: false });
}

export async function createTag(payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const name = String(payload.name || '').trim();
  if (!name) {
    const err = new Error('Tag name is required.');
    err.statusCode = 400;
    throw err;
  }
  return adapter.createTag({ name: name.slice(0, 80), slug: slugify(payload.slug || name, 'tag') });
}

export async function deleteTag(id) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  return adapter.deleteTag(id);
}

const ALLOWED_UPLOAD_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/jpg', 'image/gif']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export async function uploadBlogMedia({ dataUrl, filename }) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const match = String(dataUrl || '').match(/^data:(image\/(?:webp|png|jpeg|jpg|gif));base64,([a-z0-9+/=\s]+)$/i);
  if (!match) {
    const err = new Error('Invalid image format. Allowed formats: WebP, PNG, JPEG, GIF.');
    err.statusCode = 400;
    throw err;
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_UPLOAD_MIMES.has(mimeType)) {
    const err = new Error('Unsupported image MIME type.');
    err.statusCode = 400;
    throw err;
  }
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) {
    const err = new Error('Image size must be between 1 byte and 5 MB.');
    err.statusCode = 400;
    throw err;
  }
  return adapter.uploadMedia({ buffer, mimeType, filenameHint: filename || 'blog-image' });
}

export async function getBrandLinkSettings() {
  const adapter = getAdapter({ requireConfiguredOnVercel: false });
  if (!adapter || typeof adapter.getSetting !== 'function') {
    return { ...DEFAULT_BRAND_LINK_SETTINGS, keywords: [...DEFAULT_BRAND_LINK_SETTINGS.keywords] };
  }
  const stored = await adapter.getSetting('brand_auto_link');
  return stored ? normalizeBrandLinkSettings(stored) : { ...DEFAULT_BRAND_LINK_SETTINGS, keywords: [...DEFAULT_BRAND_LINK_SETTINGS.keywords] };
}

export async function updateBrandLinkSettings(payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const enabled = payload?.enabled !== undefined ? Boolean(payload.enabled) : true;
  const keywords = sanitizeBrandKeywords(payload?.keywords || []);
  if (keywords.length === 0) {
    const err = new Error('Please keep at least one approved brand keyword.');
    err.statusCode = 400;
    throw err;
  }
  return adapter.upsertSetting('brand_auto_link', { enabled, keywords });
}

export async function getSiteCmsContent() {
  const adapter = getAdapter({ requireConfiguredOnVercel: false });
  if (!adapter || typeof adapter.getSiteCmsContent !== 'function') {
    return null;
  }
  return adapter.getSiteCmsContent();
}

export async function saveSiteCmsContent(payload) {
  const adapter = getAdapter({ requireConfiguredOnVercel: true });
  const content = payload && payload.content && typeof payload.content === 'object' ? payload.content : payload;
  if (!content || typeof content !== 'object' || Array.isArray(content) || !content.brand) {
    const err = new Error('Invalid website CMS content payload.');
    err.statusCode = 400;
    throw err;
  }
  if (Array.isArray(content.customSections)) {
    content.customSections = content.customSections.map((sec) => ({
      ...sec,
      ctaUrl: sec?.ctaUrl ? sanitizeUrl(sec.ctaUrl, { allowDataImage: false }) || '#location' : '',
      images: Array.isArray(sec?.images)
        ? sec.images
            .map((im) => ({
              url: sanitizeUrl(im?.url, { allowDataImage: true }),
              caption: String(im?.caption || '').trim().slice(0, 240),
            }))
            .filter((im) => Boolean(im.url))
        : [],
    }));
  }
  return adapter.saveSiteCmsContent(content);
}
