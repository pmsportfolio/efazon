import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PUBLISHED_BLOGS_BUNDLE } from '../lib/default-blogs-data.js';
import { DEFAULT_BRAND_LINK_SETTINGS } from '../lib/brand-linker.js';
import { renderArticlePage, renderBlogListPage } from '../lib/templates.js';

function main() {
  const rootDir = process.cwd();
  const bundle = DEFAULT_PUBLISHED_BLOGS_BUNDLE;
  const blogs = (bundle.blogs || []).map((b) => ({
    ...b,
    status: 'published',
    deleted_at: null,
  }));

  // Compute category counts
  const catCount = new Map();
  for (const b of blogs) {
    if (b.category && b.category.slug) {
      catCount.set(b.category.slug, (catCount.get(b.category.slug) || 0) + 1);
    }
  }
  const categories = (bundle.categories || []).map((c) => ({
    ...c,
    article_count: catCount.get(c.slug) || 0,
  }));

  const featured = blogs.filter((b) => b.is_featured).slice(0, 2);

  // 1. Write static blog.html (all 4 articles, client-side search & category filtering, no backend needed)
  const listHtml = renderBlogListPage({
    data: {
      items: blogs,
      featured,
      total: blogs.length,
      page: 1,
      totalPages: 1,
      hasMore: false,
      categories,
      tags: [],
      dbConfigured: true,
    },
    origin: '',
    staticMode: true,
  });

  const blogListPath = path.join(rootDir, 'blog.html');
  fs.writeFileSync(blogListPath, listHtml, 'utf8');

  // 2. Write each individual static article page under /blog/<slug>.html
  const blogDir = path.join(rootDir, 'blog');
  fs.mkdirSync(blogDir, { recursive: true });

  for (const blog of blogs) {
    const relatedBlogs = blogs.filter((b) => b.id !== blog.id).slice(0, 3);
    const articleHtml = renderArticlePage({
      blog,
      relatedBlogs,
      origin: '',
      activeOrigin: '',
      brandSettings: DEFAULT_BRAND_LINK_SETTINGS,
      isPreview: false,
    });
    const outPath = path.join(blogDir, `${blog.slug}.html`);
    fs.writeFileSync(outPath, articleHtml, 'utf8');
  }

  console.log(`Generated static blog.html and ${blogs.length} static article pages in blog/`);
}

main();
