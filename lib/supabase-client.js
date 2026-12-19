import crypto from 'node:crypto';
import { getConfig } from './config.js';
import { slugify } from './sanitize.js';

function getHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.supabaseServiceRoleKey,
    Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function sbFetch(pathAndQuery, options = {}) {
  const cfg = getConfig();
  if (!cfg.hasSupabase) {
    const err = new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
    err.statusCode = 503;
    err.code = 'DATABASE_NOT_CONFIGURED';
    throw err;
  }
  const url = `${cfg.supabaseUrl}/rest/v1/${pathAndQuery}`;
  const res = await fetch(url, {
    ...options,
    headers: getHeaders(cfg, options.headers || {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {
    json = text;
  }
  if (!res.ok) {
    const rawMsg = (json && (json.message || json.error || json.hint)) || `Supabase error (${res.status})`;
    const isMissingRelation =
      (json && (json.code === 'PGRST205' || json.code === '42P01')) ||
      /could not find the table|relation .* does not exist|schema cache/i.test(rawMsg);
    const err = new Error(
      isMissingRelation
        ? 'Database tables missing in Supabase. Run supabase/migrations/001_blog_system.sql, 002_brand_linking_settings.sql, and 003_seed_4_draft_blogs.sql in Supabase SQL Editor.'
        : rawMsg
    );
    err.statusCode = isMissingRelation
      ? 503
      : res.status === 409
        ? 409
        : res.status >= 400 && res.status < 500
          ? res.status
          : 502;
    if (isMissingRelation) err.code = 'MIGRATION_REQUIRED';
    err.details = json;
    throw err;
  }
  return { data: json, headers: res.headers };
}

function isRowPublishedNow(row) {
  if (!row || row.deleted_at) return false;
  if (row.status === 'published') return true;
  if (row.status === 'scheduled' && row.published_at) {
    return new Date(row.published_at).getTime() <= Date.now();
  }
  return false;
}

async function hydrateRelations(blogs) {
  if (!Array.isArray(blogs) || blogs.length === 0) return [];
  const ids = blogs.map((b) => b.id);
  const inClause = `(${ids.map((id) => `"${id}"`).join(',')})`;

  const [{ data: cats }, { data: rels }, { data: allTags }, { data: faqs }] = await Promise.all([
    sbFetch('blog_categories?select=*'),
    sbFetch(`blog_tag_relations?blog_id=in.${encodeURIComponent(inClause)}&select=blog_id,tag_id`),
    sbFetch('blog_tags?select=*'),
    sbFetch(`blog_faqs?blog_id=in.${encodeURIComponent(inClause)}&order=sort_order.asc&select=*`),
  ]);

  const catMap = new Map((cats || []).map((c) => [c.id, c]));
  const tagMap = new Map((allTags || []).map((t) => [t.id, t]));
  const tagsByBlog = new Map();
  for (const r of rels || []) {
    const tag = tagMap.get(r.tag_id);
    if (!tag) continue;
    if (!tagsByBlog.has(r.blog_id)) tagsByBlog.set(r.blog_id, []);
    tagsByBlog.get(r.blog_id).push(tag);
  }
  const faqsByBlog = new Map();
  for (const f of faqs || []) {
    if (!faqsByBlog.has(f.blog_id)) faqsByBlog.set(f.blog_id, []);
    faqsByBlog.get(f.blog_id).push(f);
  }

  return blogs.map((b) => ({
    ...b,
    additional_images: Array.isArray(b.additional_images) ? b.additional_images : [],
    key_takeaways: Array.isArray(b.key_takeaways) ? b.key_takeaways : [],
    related_blog_ids: Array.isArray(b.related_blog_ids) ? b.related_blog_ids : [],
    category: b.category_id ? catMap.get(b.category_id) || null : null,
    tags: tagsByBlog.get(b.id) || [],
    faqs: faqsByBlog.get(b.id) || [],
  }));
}

async function syncTagsForBlog(blogId, tagNamesOrSlugs) {
  await sbFetch(`blog_tag_relations?blog_id=eq.${encodeURIComponent(blogId)}`, { method: 'DELETE' });
  const cleanTags = Array.from(new Set((tagNamesOrSlugs || []).map((t) => String(t || '').trim()).filter(Boolean)));
  if (cleanTags.length === 0) return;

  const { data: existingTags } = await sbFetch('blog_tags?select=*');
  const bySlug = new Map((existingTags || []).map((t) => [t.slug, t]));

  const tagIds = [];
  for (const rawName of cleanTags) {
    const tSlug = slugify(rawName, 'tag');
    let tagRow = bySlug.get(tSlug);
    if (!tagRow) {
      const { data: created } = await sbFetch('blog_tags', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ name: rawName.slice(0, 80), slug: tSlug }),
      });
      tagRow = Array.isArray(created) ? created[0] : created;
      if (tagRow) bySlug.set(tSlug, tagRow);
    }
    if (tagRow?.id) tagIds.push(tagRow.id);
  }

  if (tagIds.length > 0) {
    await sbFetch('blog_tag_relations', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify(tagIds.map((tag_id) => ({ blog_id: blogId, tag_id }))),
    });
  }
}

async function syncFaqsForBlog(blogId, faqs) {
  await sbFetch(`blog_faqs?blog_id=eq.${encodeURIComponent(blogId)}`, { method: 'DELETE' });
  const clean = (faqs || [])
    .map((f, idx) => ({
      blog_id: blogId,
      question: String(f?.question || '').trim(),
      answer: String(f?.answer || '').trim(),
      sort_order: idx,
    }))
    .filter((f) => f.question && f.answer);

  if (clean.length > 0) {
    await sbFetch('blog_faqs', {
      method: 'POST',
      body: JSON.stringify(clean),
    });
  }
}

export const supabaseAdapter = {
  mode: 'supabase',

  async listCategories({ includeCounts = true, publishedOnly = false } = {}) {
    const { data: cats } = await sbFetch('blog_categories?order=name.asc&select=*');
    if (!includeCounts) return cats || [];
    const { data: blogs } = await sbFetch('blogs?select=id,category_id,status,published_at,deleted_at');
    const counts = new Map();
    for (const b of blogs || []) {
      if (!b.category_id || b.deleted_at) continue;
      if (publishedOnly && !isRowPublishedNow(b)) continue;
      counts.set(b.category_id, (counts.get(b.category_id) || 0) + 1);
    }
    return (cats || []).map((c) => ({ ...c, article_count: counts.get(c.id) || 0 }));
  },

  async createCategory(payload) {
    const { data } = await sbFetch('blog_categories', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    return Array.isArray(data) ? data[0] : data;
  },

  async updateCategory(id, payload) {
    const { data } = await sbFetch(`blog_categories?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    return Array.isArray(data) ? data[0] || null : data;
  },

  async deleteCategory(id) {
    const { data: assigned } = await sbFetch(`blogs?category_id=eq.${encodeURIComponent(id)}&select=id`);
    if (Array.isArray(assigned) && assigned.length > 0) {
      const err = new Error(`Cannot delete category: ${assigned.length} article(s) are assigned to this category.`);
      err.statusCode = 409;
      throw err;
    }
    await sbFetch(`blog_categories?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  },

  async listTags({ includeCounts = true, publishedOnly = false } = {}) {
    const [{ data: tags }, { data: rels }, { data: blogs }] = await Promise.all([
      sbFetch('blog_tags?order=name.asc&select=*'),
      includeCounts ? sbFetch('blog_tag_relations?select=blog_id,tag_id') : Promise.resolve({ data: [] }),
      includeCounts ? sbFetch('blogs?select=id,status,published_at,deleted_at') : Promise.resolve({ data: [] }),
    ]);
    if (!includeCounts) return tags || [];
    const allowedBlogs = new Set(
      (blogs || []).filter((b) => !b.deleted_at && (!publishedOnly || isRowPublishedNow(b))).map((b) => b.id)
    );
    const counts = new Map();
    for (const r of rels || []) {
      if (!allowedBlogs.has(r.blog_id)) continue;
      counts.set(r.tag_id, (counts.get(r.tag_id) || 0) + 1);
    }
    return (tags || []).map((t) => ({ ...t, article_count: counts.get(t.id) || 0 }));
  },

  async createTag(payload) {
    const { data } = await sbFetch('blog_tags', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    return Array.isArray(data) ? data[0] : data;
  },

  async deleteTag(id) {
    await sbFetch(`blog_tags?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  },

  async listAllBlogsRaw({ includeDeleted = true } = {}) {
    const q = includeDeleted
      ? 'blogs?order=published_at.desc.nullslast,created_at.desc&select=*'
      : 'blogs?deleted_at=is.null&order=published_at.desc.nullslast,created_at.desc&select=*';
    const { data } = await sbFetch(q);
    return hydrateRelations(data || []);
  },

  async getBlogBySlugRaw(slug) {
    const { data } = await sbFetch(`blogs?slug=eq.${encodeURIComponent(slug)}&limit=1&select=*`);
    const hydrated = await hydrateRelations(data || []);
    return hydrated[0] || null;
  },

  async getBlogByIdRaw(id) {
    const { data } = await sbFetch(`blogs?id=eq.${encodeURIComponent(id)}&limit=1&select=*`);
    const hydrated = await hydrateRelations(data || []);
    return hydrated[0] || null;
  },

  async slugExists(slug, excludeId = null) {
    let q = `blogs?slug=eq.${encodeURIComponent(slug)}&select=id`;
    if (excludeId) q += `&id=neq.${encodeURIComponent(excludeId)}`;
    const { data } = await sbFetch(q);
    return Array.isArray(data) && data.length > 0;
  },

  async createBlog(record, tags, faqs) {
    const { data } = await sbFetch('blogs', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(record),
    });
    const created = Array.isArray(data) ? data[0] : data;
    if (created?.id) {
      await Promise.all([syncTagsForBlog(created.id, tags), syncFaqsForBlog(created.id, faqs)]);
    }
    return this.getBlogByIdRaw(created.id);
  },

  async updateBlog(id, record, tags, faqs) {
    await sbFetch(`blogs?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(record),
    });
    const tasks = [];
    if (tags !== undefined) tasks.push(syncTagsForBlog(id, tags));
    if (faqs !== undefined) tasks.push(syncFaqsForBlog(id, faqs));
    if (tasks.length) await Promise.all(tasks);
    return this.getBlogByIdRaw(id);
  },

  async permanentDeleteBlog(id) {
    await sbFetch(`blogs?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  },

  async uploadMedia({ buffer, mimeType, filenameHint }) {
    const cfg = getConfig();
    const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'webp';
    const base = slugify(filenameHint || 'image', 'image').slice(0, 60);
    const objectPath = `${new Date().toISOString().slice(0, 10)}/${base}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const uploadUrl = `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.storageBucket)}/${objectPath}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseServiceRoleKey,
        Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
        'Content-Type': mimeType,
        'x-upsert': 'true',
      },
      body: buffer,
    });
    if (!res.ok) {
      const msg = await res.text();
      const err = new Error(`Supabase Storage upload failed: ${msg}`);
      err.statusCode = 502;
      throw err;
    }
    return {
      url: `${cfg.supabaseUrl}/storage/v1/object/public/${cfg.storageBucket}/${objectPath}`,
      path: objectPath,
      mimeType,
      size: buffer.length,
    };
  },

  async getSetting(key) {
    try {
      const { data } = await sbFetch(`blog_settings?key=eq.${encodeURIComponent(key)}&limit=1&select=key,value,updated_at`);
      return Array.isArray(data) && data[0] ? data[0].value : null;
    } catch (_) {
      return null;
    }
  },

  async upsertSetting(key, value) {
    const { data } = await sbFetch('blog_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
    });
    const row = Array.isArray(data) ? data[0] : data;
    return row ? row.value : value;
  },

  async getSiteCmsContent() {
    try {
      const { data } = await sbFetch('site_cms_content?key=eq.main&limit=1&select=key,content,updated_at');
      if (Array.isArray(data) && data[0] && data[0].content) {
        return { content: data[0].content, updatedAt: data[0].updated_at || null };
      }
      return null;
    } catch (err) {
      if (err?.code === 'MIGRATION_REQUIRED') {
        try {
          const fallback = await this.getSetting('site_cms_content');
          return fallback && typeof fallback === 'object' ? { content: fallback, updatedAt: null } : null;
        } catch (_) {
          return null;
        }
      }
      return null;
    }
  },

  async saveSiteCmsContent(content) {
    const now = new Date().toISOString();
    try {
      const { data } = await sbFetch('site_cms_content?on_conflict=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ key: 'main', content, updated_at: now }),
      });
      const row = Array.isArray(data) ? data[0] : data;
      return { content: row ? row.content : content, updatedAt: row ? row.updated_at : now };
    } catch (err) {
      if (err?.code === 'MIGRATION_REQUIRED') {
        const saved = await this.upsertSetting('site_cms_content', content);
        return { content: saved, updatedAt: now };
      }
      throw err;
    }
  },

  async verifyHealth() {
    const cfg = getConfig();
    const requiredTables = [
      'blog_categories',
      'blogs',
      'blog_tags',
      'blog_tag_relations',
      'blog_faqs',
      'blog_settings',
    ];
    const tables = {};
    const missingTables = [];
    let connected = false;
    let connectionError = '';

    if (!cfg.hasSupabase) {
      return {
        connected: false,
        migrationsReady: false,
        tables,
        missingTables: [...requiredTables],
        bucketReady: false,
        connectionError: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.',
      };
    }

    for (const tbl of requiredTables) {
      try {
        const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${tbl}?select=*&limit=1`, {
          headers: getHeaders(cfg),
        });
        connected = true;
        if (res.ok) {
          tables[tbl] = true;
        } else {
          tables[tbl] = false;
          missingTables.push(tbl);
          if (res.status === 401 || res.status === 403) {
            connectionError = 'Supabase rejected credentials (verify SUPABASE_SERVICE_ROLE_KEY).';
          }
        }
      } catch (err) {
        connectionError = err.message || 'Unable to reach Supabase host.';
        tables[tbl] = false;
        missingTables.push(tbl);
      }
    }

    let bucketReady = false;
    if (connected && !connectionError) {
      try {
        const bucketRes = await fetch(
          `${cfg.supabaseUrl}/storage/v1/bucket/${encodeURIComponent(cfg.storageBucket)}`,
          { headers: getHeaders(cfg) }
        );
        bucketReady = bucketRes.ok;
      } catch (_) {
        bucketReady = false;
      }
    }

    return {
      connected: connected && !connectionError,
      migrationsReady: missingTables.length === 0,
      tables,
      missingTables,
      bucketReady,
      connectionError,
    };
  },
};
