import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { slugify } from './sanitize.js';

const require = createRequire(import.meta.url);
const dbCache = new Map();

function getDataDir() {
  return process.env.LOCAL_DEV_DIR
    ? path.resolve(process.env.LOCAL_DEV_DIR)
    : path.join(process.cwd(), '.local-dev');
}

function getDb() {
  const dir = getDataDir();
  const dbPath = path.join(dir, 'blog.sqlite');
  if (dbCache.has(dbPath)) return dbCache.get(dbPath);

  fs.mkdirSync(dir, { recursive: true });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS blog_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      image_alt TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blogs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      excerpt TEXT NOT NULL DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      featured_image_url TEXT,
      featured_image_alt TEXT NOT NULL DEFAULT '',
      additional_images TEXT NOT NULL DEFAULT '[]',
      category_id TEXT REFERENCES blog_categories(id) ON DELETE RESTRICT,
      author_name TEXT NOT NULL DEFAULT 'EFAZONE Editorial Team',
      author_designation TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      is_featured INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      deleted_at TEXT,
      related_blog_ids TEXT NOT NULL DEFAULT '[]',
      key_takeaways TEXT NOT NULL DEFAULT '[]',
      seo_title TEXT NOT NULL DEFAULT '',
      meta_description TEXT NOT NULL DEFAULT '',
      focus_keyword TEXT NOT NULL DEFAULT '',
      canonical_url TEXT NOT NULL DEFAULT '',
      og_title TEXT NOT NULL DEFAULT '',
      og_description TEXT NOT NULL DEFAULT '',
      og_image TEXT NOT NULL DEFAULT '',
      twitter_title TEXT NOT NULL DEFAULT '',
      twitter_description TEXT NOT NULL DEFAULT '',
      twitter_image TEXT NOT NULL DEFAULT '',
      schema_type TEXT NOT NULL DEFAULT 'BlogPosting',
      custom_schema_json TEXT,
      no_index INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS blog_tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blog_tag_relations (
      blog_id TEXT NOT NULL REFERENCES blogs(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES blog_tags(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (blog_id, tag_id)
    );
    CREATE TABLE IF NOT EXISTS blog_faqs (
      id TEXT PRIMARY KEY,
      blog_id TEXT NOT NULL REFERENCES blogs(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blog_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_cms_content (
      key TEXT PRIMARY KEY,
      content TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );
  `);

  dbCache.set(dbPath, db);
  return db;
}

function parseJsonSafe(str, fallback) {
  if (!str) return fallback;
  if (typeof str !== 'string') return str;
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

function isRowPublishedNow(row) {
  if (!row || row.deleted_at) return false;
  if (row.status === 'published') return true;
  if (row.status === 'scheduled' && row.published_at) {
    return new Date(row.published_at).getTime() <= Date.now();
  }
  return false;
}

function hydrateBlogRows(db, rows) {
  if (!rows || rows.length === 0) return [];
  const cats = db.prepare('SELECT * FROM blog_categories').all();
  const catMap = new Map(cats.map((c) => [c.id, c]));

  const tagStmt = db.prepare(`
    SELECT t.* FROM blog_tags t
    INNER JOIN blog_tag_relations r ON r.tag_id = t.id
    WHERE r.blog_id = ?
    ORDER BY t.name ASC
  `);
  const faqStmt = db.prepare('SELECT * FROM blog_faqs WHERE blog_id = ? ORDER BY sort_order ASC');

  return rows.map((r) => ({
    ...r,
    is_featured: Boolean(r.is_featured),
    no_index: Boolean(r.no_index),
    additional_images: parseJsonSafe(r.additional_images, []),
    related_blog_ids: parseJsonSafe(r.related_blog_ids, []),
    key_takeaways: parseJsonSafe(r.key_takeaways, []),
    custom_schema_json: parseJsonSafe(r.custom_schema_json, null),
    category: r.category_id ? catMap.get(r.category_id) || null : null,
    tags: tagStmt.all(r.id),
    faqs: faqStmt.all(r.id),
  }));
}

function syncTagsSqlite(db, blogId, tagNamesOrSlugs) {
  db.prepare('DELETE FROM blog_tag_relations WHERE blog_id = ?').run(blogId);
  const cleanTags = Array.from(new Set((tagNamesOrSlugs || []).map((t) => String(t || '').trim()).filter(Boolean)));
  if (cleanTags.length === 0) return;

  const findTag = db.prepare('SELECT * FROM blog_tags WHERE slug = ? OR lower(name) = lower(?) LIMIT 1');
  const insertTag = db.prepare('INSERT INTO blog_tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)');
  const insertRel = db.prepare('INSERT OR IGNORE INTO blog_tag_relations (blog_id, tag_id, created_at) VALUES (?, ?, ?)');
  const now = new Date().toISOString();

  for (const rawName of cleanTags) {
    const tSlug = slugify(rawName, 'tag');
    let tagRow = findTag.get(tSlug, rawName);
    if (!tagRow) {
      const id = crypto.randomUUID();
      insertTag.run(id, rawName.slice(0, 80), tSlug, now);
      tagRow = { id, name: rawName.slice(0, 80), slug: tSlug };
    }
    insertRel.run(blogId, tagRow.id, now);
  }
}

function syncFaqsSqlite(db, blogId, faqs) {
  db.prepare('DELETE FROM blog_faqs WHERE blog_id = ?').run(blogId);
  const clean = (faqs || [])
    .map((f, idx) => ({
      question: String(f?.question || '').trim(),
      answer: String(f?.answer || '').trim(),
      sort_order: idx,
    }))
    .filter((f) => f.question && f.answer);

  if (clean.length === 0) return;
  const stmt = db.prepare(
    'INSERT INTO blog_faqs (id, blog_id, question, answer, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  for (const item of clean) {
    stmt.run(crypto.randomUUID(), blogId, item.question, item.answer, item.sort_order, now);
  }
}

export function getLocalUploadPath(filename) {
  const safeName = path.basename(String(filename || ''));
  if (!safeName || safeName === '.' || safeName === '..') return null;
  return path.join(getDataDir(), 'uploads', safeName);
}

export function closeLocalSqliteDbs() {
  for (const [k, db] of dbCache.entries()) {
    try {
      db.close();
    } catch (_) {}
    dbCache.delete(k);
  }
}

export const sqliteAdapter = {
  mode: 'sqlite-local',

  async listCategories({ includeCounts = true, publishedOnly = false } = {}) {
    const db = getDb();
    const cats = db.prepare('SELECT * FROM blog_categories ORDER BY name ASC').all();
    if (!includeCounts) return cats;
    const blogs = db.prepare('SELECT id, category_id, status, published_at, deleted_at FROM blogs').all();
    const counts = new Map();
    for (const b of blogs) {
      if (!b.category_id || b.deleted_at) continue;
      if (publishedOnly && !isRowPublishedNow(b)) continue;
      counts.set(b.category_id, (counts.get(b.category_id) || 0) + 1);
    }
    return cats.map((c) => ({ ...c, article_count: counts.get(c.id) || 0 }));
  },

  async createCategory(payload) {
    const db = getDb();
    const existing = db.prepare('SELECT id FROM blog_categories WHERE slug = ?').get(payload.slug);
    if (existing) {
      const err = new Error('A category with this slug already exists.');
      err.statusCode = 409;
      throw err;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO blog_categories (id, name, slug, description, image_url, image_alt, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, payload.name, payload.slug, payload.description || '', payload.image_url || null, payload.image_alt || '', now, now);
    return db.prepare('SELECT * FROM blog_categories WHERE id = ?').get(id);
  },

  async updateCategory(id, payload) {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM blog_categories WHERE id = ?').get(id);
    if (!existing) return null;
    if (payload.slug && payload.slug !== existing.slug) {
      const conflict = db.prepare('SELECT id FROM blog_categories WHERE slug = ? AND id != ?').get(payload.slug, id);
      if (conflict) {
        const err = new Error('A category with this slug already exists.');
        err.statusCode = 409;
        throw err;
      }
    }
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE blog_categories SET name = ?, slug = ?, description = ?, image_url = ?, image_alt = ?, updated_at = ? WHERE id = ?'
    ).run(
      payload.name ?? existing.name,
      payload.slug ?? existing.slug,
      payload.description ?? existing.description,
      payload.image_url !== undefined ? payload.image_url : existing.image_url,
      payload.image_alt ?? existing.image_alt,
      now,
      id
    );
    return db.prepare('SELECT * FROM blog_categories WHERE id = ?').get(id);
  },

  async deleteCategory(id) {
    const db = getDb();
    const row = db.prepare('SELECT COUNT(*) AS cnt FROM blogs WHERE category_id = ?').get(id);
    if ((row?.cnt || 0) > 0) {
      const err = new Error(`Cannot delete category: ${row.cnt} article(s) are assigned to this category.`);
      err.statusCode = 409;
      throw err;
    }
    db.prepare('DELETE FROM blog_categories WHERE id = ?').run(id);
    return true;
  },

  async listTags({ includeCounts = true, publishedOnly = false } = {}) {
    const db = getDb();
    const tags = db.prepare('SELECT * FROM blog_tags ORDER BY name ASC').all();
    if (!includeCounts) return tags;
    const rels = db.prepare('SELECT blog_id, tag_id FROM blog_tag_relations').all();
    const blogs = db.prepare('SELECT id, status, published_at, deleted_at FROM blogs').all();
    const allowedBlogs = new Set(
      blogs.filter((b) => !b.deleted_at && (!publishedOnly || isRowPublishedNow(b))).map((b) => b.id)
    );
    const counts = new Map();
    for (const r of rels) {
      if (!allowedBlogs.has(r.blog_id)) continue;
      counts.set(r.tag_id, (counts.get(r.tag_id) || 0) + 1);
    }
    return tags.map((t) => ({ ...t, article_count: counts.get(t.id) || 0 }));
  },

  async createTag(payload) {
    const db = getDb();
    const existing = db.prepare('SELECT id FROM blog_tags WHERE slug = ? OR lower(name) = lower(?)').get(payload.slug, payload.name);
    if (existing) {
      const err = new Error('Tag already exists.');
      err.statusCode = 409;
      throw err;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO blog_tags (id, name, slug, created_at) VALUES (?, ?, ?, ?)').run(id, payload.name, payload.slug, now);
    return db.prepare('SELECT * FROM blog_tags WHERE id = ?').get(id);
  },

  async deleteTag(id) {
    const db = getDb();
    db.prepare('DELETE FROM blog_tags WHERE id = ?').run(id);
    return true;
  },

  async listAllBlogsRaw({ includeDeleted = true } = {}) {
    const db = getDb();
    const sql = includeDeleted
      ? 'SELECT * FROM blogs ORDER BY COALESCE(published_at, created_at) DESC, created_at DESC'
      : 'SELECT * FROM blogs WHERE deleted_at IS NULL ORDER BY COALESCE(published_at, created_at) DESC, created_at DESC';
    return hydrateBlogRows(db, db.prepare(sql).all());
  },

  async getBlogBySlugRaw(slug) {
    const db = getDb();
    const row = db.prepare('SELECT * FROM blogs WHERE slug = ? LIMIT 1').get(slug);
    return row ? hydrateBlogRows(db, [row])[0] : null;
  },

  async getBlogByIdRaw(id) {
    const db = getDb();
    const row = db.prepare('SELECT * FROM blogs WHERE id = ? LIMIT 1').get(id);
    return row ? hydrateBlogRows(db, [row])[0] : null;
  },

  async slugExists(slug, excludeId = null) {
    const db = getDb();
    const row = excludeId
      ? db.prepare('SELECT id FROM blogs WHERE slug = ? AND id != ? LIMIT 1').get(slug, excludeId)
      : db.prepare('SELECT id FROM blogs WHERE slug = ? LIMIT 1').get(slug);
    return Boolean(row);
  },

  async createBlog(record, tags, faqs) {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO blogs (
        id, title, slug, excerpt, content_html, featured_image_url, featured_image_alt,
        additional_images, category_id, author_name, author_designation, status, is_featured,
        published_at, updated_at, created_at, deleted_at, related_blog_ids, key_takeaways,
        seo_title, meta_description, focus_keyword, canonical_url,
        og_title, og_description, og_image, twitter_title, twitter_description, twitter_image,
        schema_type, custom_schema_json, no_index
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      record.title,
      record.slug,
      record.excerpt ?? '',
      record.content_html ?? '',
      record.featured_image_url ?? null,
      record.featured_image_alt ?? '',
      JSON.stringify(record.additional_images || []),
      record.category_id ?? null,
      record.author_name ?? 'EFAZONE Editorial Team',
      record.author_designation ?? '',
      record.status ?? 'draft',
      record.is_featured ? 1 : 0,
      record.published_at ?? null,
      record.updated_at || now,
      now,
      null,
      JSON.stringify(record.related_blog_ids || []),
      JSON.stringify(record.key_takeaways || []),
      record.seo_title ?? '',
      record.meta_description ?? '',
      record.focus_keyword ?? '',
      record.canonical_url ?? '',
      record.og_title ?? '',
      record.og_description ?? '',
      record.og_image ?? '',
      record.twitter_title ?? '',
      record.twitter_description ?? '',
      record.twitter_image ?? '',
      record.schema_type ?? 'BlogPosting',
      record.custom_schema_json ? JSON.stringify(record.custom_schema_json) : null,
      record.no_index ? 1 : 0
    );
    syncTagsSqlite(db, id, tags);
    syncFaqsSqlite(db, id, faqs);
    return this.getBlogByIdRaw(id);
  },

  async updateBlog(id, record, tags, faqs) {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM blogs WHERE id = ?').get(id);
    if (!existing) return null;

    const merged = {
      title: record.title ?? existing.title,
      slug: record.slug ?? existing.slug,
      excerpt: record.excerpt ?? existing.excerpt,
      content_html: record.content_html ?? existing.content_html,
      featured_image_url: record.featured_image_url !== undefined ? record.featured_image_url : existing.featured_image_url,
      featured_image_alt: record.featured_image_alt ?? existing.featured_image_alt,
      additional_images:
        record.additional_images !== undefined ? JSON.stringify(record.additional_images) : existing.additional_images,
      category_id: record.category_id !== undefined ? record.category_id : existing.category_id,
      author_name: record.author_name ?? existing.author_name,
      author_designation: record.author_designation ?? existing.author_designation,
      status: record.status ?? existing.status,
      is_featured: record.is_featured !== undefined ? (record.is_featured ? 1 : 0) : existing.is_featured,
      published_at: record.published_at !== undefined ? record.published_at : existing.published_at,
      updated_at: record.updated_at || new Date().toISOString(),
      deleted_at: record.deleted_at !== undefined ? record.deleted_at : existing.deleted_at,
      related_blog_ids:
        record.related_blog_ids !== undefined ? JSON.stringify(record.related_blog_ids) : existing.related_blog_ids,
      key_takeaways: record.key_takeaways !== undefined ? JSON.stringify(record.key_takeaways) : existing.key_takeaways,
      seo_title: record.seo_title ?? existing.seo_title,
      meta_description: record.meta_description ?? existing.meta_description,
      focus_keyword: record.focus_keyword ?? existing.focus_keyword,
      canonical_url: record.canonical_url ?? existing.canonical_url,
      og_title: record.og_title ?? existing.og_title,
      og_description: record.og_description ?? existing.og_description,
      og_image: record.og_image ?? existing.og_image,
      twitter_title: record.twitter_title ?? existing.twitter_title,
      twitter_description: record.twitter_description ?? existing.twitter_description,
      twitter_image: record.twitter_image ?? existing.twitter_image,
      schema_type: record.schema_type ?? existing.schema_type,
      custom_schema_json:
        record.custom_schema_json !== undefined
          ? record.custom_schema_json
            ? JSON.stringify(record.custom_schema_json)
            : null
          : existing.custom_schema_json,
      no_index: record.no_index !== undefined ? (record.no_index ? 1 : 0) : existing.no_index,
    };

    db.prepare(`
      UPDATE blogs SET
        title = ?, slug = ?, excerpt = ?, content_html = ?,
        featured_image_url = ?, featured_image_alt = ?, additional_images = ?,
        category_id = ?, author_name = ?, author_designation = ?, status = ?, is_featured = ?,
        published_at = ?, updated_at = ?, deleted_at = ?, related_blog_ids = ?, key_takeaways = ?,
        seo_title = ?, meta_description = ?, focus_keyword = ?, canonical_url = ?,
        og_title = ?, og_description = ?, og_image = ?,
        twitter_title = ?, twitter_description = ?, twitter_image = ?,
        schema_type = ?, custom_schema_json = ?, no_index = ?
      WHERE id = ?
    `).run(
      merged.title,
      merged.slug,
      merged.excerpt,
      merged.content_html,
      merged.featured_image_url,
      merged.featured_image_alt,
      merged.additional_images,
      merged.category_id,
      merged.author_name,
      merged.author_designation,
      merged.status,
      merged.is_featured,
      merged.published_at,
      merged.updated_at,
      merged.deleted_at,
      merged.related_blog_ids,
      merged.key_takeaways,
      merged.seo_title,
      merged.meta_description,
      merged.focus_keyword,
      merged.canonical_url,
      merged.og_title,
      merged.og_description,
      merged.og_image,
      merged.twitter_title,
      merged.twitter_description,
      merged.twitter_image,
      merged.schema_type,
      merged.custom_schema_json,
      merged.no_index,
      id
    );

    if (tags !== undefined) syncTagsSqlite(db, id, tags);
    if (faqs !== undefined) syncFaqsSqlite(db, id, faqs);
    return this.getBlogByIdRaw(id);
  },

  async permanentDeleteBlog(id) {
    const db = getDb();
    db.prepare('DELETE FROM blogs WHERE id = ?').run(id);
    return true;
  },

  async uploadMedia({ buffer, mimeType, filenameHint }) {
    const uploadDir = path.join(getDataDir(), 'uploads');
    fs.mkdirSync(uploadDir, { recursive: true });
    const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'webp';
    const base = slugify(filenameHint || 'image', 'image').slice(0, 50);
    const filename = `${Date.now()}-${base}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, filename), buffer);
    return {
      url: `/api/media?file=${encodeURIComponent(filename)}`,
      path: filename,
      mimeType,
      size: buffer.length,
    };
  },

  async getSetting(key) {
    const db = getDb();
    const row = db.prepare('SELECT value FROM blog_settings WHERE key = ? LIMIT 1').get(key);
    return row ? parseJsonSafe(row.value, null) : null;
  },

  async upsertSetting(key, value) {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO blog_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).run(key, JSON.stringify(value), now);
    return value;
  },

  async getSiteCmsContent() {
    const db = getDb();
    const row = db.prepare('SELECT content, updated_at FROM site_cms_content WHERE key = ? LIMIT 1').get('main');
    if (!row) return null;
    const parsed = parseJsonSafe(row.content, null);
    return parsed ? { content: parsed, updatedAt: row.updated_at || null } : null;
  },

  async saveSiteCmsContent(content) {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO site_cms_content (key, content, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at'
    ).run('main', JSON.stringify(content), now);
    return { content, updatedAt: now };
  },
};
