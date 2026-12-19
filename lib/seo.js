import { escapeHtml, escapeXml, sanitizeUrl, stripHtml } from './sanitize.js';

function safeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

function toAbsoluteUrl(urlOrPath, origin) {
  if (!urlOrPath) return '';
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  if (urlOrPath.startsWith('/')) return `${origin}${urlOrPath}`;
  return '';
}

export function buildOrganizationSchema(origin) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'EFAZONE India Pvt Ltd',
    url: `${origin}/`,
    logo: `${origin}/assets/efazone-logo.png`,
    telephone: '+919856668822',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Ward No 6, Building No 586, Triprangode Village, Cheriyaparappur',
      addressLocality: 'Malappuram',
      addressRegion: 'Kerala',
      postalCode: '676108',
      addressCountry: 'IN',
    },
  };
}

export function buildBlogIndexHead({ origin, currentPage, activeCategory, searchQuery, noIndex = false }) {
  let title = 'Blog & Insights — EFAZONE India Pvt Ltd';
  let description =
    'Stories, practical guides, and updates from EFAZONE India Pvt Ltd on everyday home services, rural entrepreneurship, SME empowerment, and multi-sector ventures across India and GCC.';

  if (activeCategory) {
    title = `${activeCategory.name} Articles — EFAZONE Blog`;
    if (activeCategory.description) {
      description = activeCategory.description;
    }
  } else if (searchQuery) {
    title = `Search "${searchQuery}" — EFAZONE Blog`;
  }
  if (currentPage > 1) {
    title = `${title} (Page ${currentPage})`;
  }

  const canonicalPath = activeCategory
    ? `/blog?category=${encodeURIComponent(activeCategory.slug)}`
    : currentPage > 1
      ? `/blog?page=${currentPage}`
      : '/blog';
  const canonicalUrl = `${origin}${canonicalPath}`;
  const ogImage = toAbsoluteUrl(activeCategory?.image_url || '/assets/efazone-logo.png', origin);
  const robots = noIndex || searchQuery ? 'noindex,follow' : 'index,follow,max-image-preview:large';

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
      ...(activeCategory
        ? [{ '@type': 'ListItem', position: 3, name: activeCategory.name, item: canonicalUrl }]
        : []),
    ],
  };

  const blogSchema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: title,
    description,
    url: canonicalUrl,
    publisher: buildOrganizationSchema(origin),
  };

  return `
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="${robots}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="EFAZONE India Pvt Ltd" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
  <script type="application/ld+json">${safeJsonLd(blogSchema)}</script>
  <script type="application/ld+json">${safeJsonLd(breadcrumbSchema)}</script>`;
}

export function buildArticleHead({ blog, origin, isPreview = false }) {
  const title = (blog.seo_title || '').trim() || `${blog.title} — EFAZONE Blog`;
  const fallbackDesc = (blog.excerpt || '').trim() || stripHtml(blog.content_html).slice(0, 158);
  const description = (blog.meta_description || '').trim() || fallbackDesc;
  const canonicalUrl = sanitizeUrl(blog.canonical_url, { allowDataImage: false }) || `${origin}/blog/${encodeURIComponent(blog.slug)}`;
  const primaryImgAbs = toAbsoluteUrl(blog.featured_image_url || '/assets/efazone-logo.png', origin);

  const ogTitle = (blog.og_title || '').trim() || title;
  const ogDesc = (blog.og_description || '').trim() || description;
  const ogImage = toAbsoluteUrl(blog.og_image, origin) || primaryImgAbs;

  const twTitle = (blog.twitter_title || '').trim() || ogTitle;
  const twDesc = (blog.twitter_description || '').trim() || ogDesc;
  const twImage = toAbsoluteUrl(blog.twitter_image, origin) || ogImage;

  const robots = isPreview || blog.no_index ? 'noindex,nofollow' : 'index,follow,max-image-preview:large';
  const keywords = [blog.focus_keyword, ...(blog.tags || []).map((t) => t.name)].filter(Boolean).join(', ');

  const publishedIso = blog.published_at || blog.created_at;
  const modifiedIso = blog.updated_at || publishedIso;

  const baseArticleSchema = {
    '@context': 'https://schema.org',
    '@type': blog.schema_type || 'BlogPosting',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
    headline: blog.title,
    description,
    image: primaryImgAbs ? [primaryImgAbs] : undefined,
    datePublished: publishedIso,
    dateModified: modifiedIso,
    author: {
      '@type': 'Person',
      name: blog.author_name || 'EFAZONE Editorial Team',
      ...(blog.author_designation ? { jobTitle: blog.author_designation } : {}),
    },
    publisher: {
      '@type': 'Organization',
      name: 'EFAZONE India Pvt Ltd',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/assets/efazone-logo.png`,
      },
    },
    ...(blog.category?.name ? { articleSection: blog.category.name } : {}),
    ...(keywords ? { keywords } : {}),
  };

  const articleSchema =
    blog.custom_schema_json && typeof blog.custom_schema_json === 'object' && !Array.isArray(blog.custom_schema_json)
      ? { ...baseArticleSchema, ...blog.custom_schema_json }
      : baseArticleSchema;

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
      ...(blog.category
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: blog.category.name,
              item: `${origin}/blog?category=${encodeURIComponent(blog.category.slug)}`,
            },
            { '@type': 'ListItem', position: 4, name: blog.title, item: canonicalUrl },
          ]
        : [{ '@type': 'ListItem', position: 3, name: blog.title, item: canonicalUrl }]),
    ],
  };

  const visibleFaqs = Array.isArray(blog.faqs)
    ? blog.faqs.filter((f) => f && String(f.question || '').trim() && String(f.answer || '').trim())
    : [];

  const faqSchema =
    visibleFaqs.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: visibleFaqs.map((f) => ({
            '@type': 'Question',
            name: String(f.question).trim(),
            acceptedAnswer: {
              '@type': 'Answer',
              text: String(f.answer).trim(),
            },
          })),
        }
      : null;

  return `
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  ${keywords ? `<meta name="keywords" content="${escapeHtml(keywords)}" />` : ''}
  <meta name="robots" content="${robots}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="EFAZONE India Pvt Ltd" />
  <meta property="og:title" content="${escapeHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(ogDesc)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  ${publishedIso ? `<meta property="article:published_time" content="${escapeHtml(publishedIso)}" />` : ''}
  ${modifiedIso ? `<meta property="article:modified_time" content="${escapeHtml(modifiedIso)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(twTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(twDesc)}" />
  <meta name="twitter:image" content="${escapeHtml(twImage)}" />
  <script type="application/ld+json">${safeJsonLd(articleSchema)}</script>
  <script type="application/ld+json">${safeJsonLd(breadcrumbSchema)}</script>
  ${faqSchema ? `<script type="application/ld+json">${safeJsonLd(faqSchema)}</script>` : ''}`;
}

export function buildSitemapXml({ origin, blogs }) {
  const today = new Date().toISOString().slice(0, 10);
  const staticUrls = [
    { loc: `${origin}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    { loc: `${origin}/contact`, lastmod: today, changefreq: 'monthly', priority: '0.7' },
    { loc: `${origin}/blog`, lastmod: today, changefreq: 'daily', priority: '0.9' },
  ];

  const blogUrls = (blogs || []).map((b) => {
    const loc = sanitizeUrl(b.canonical_url, { allowDataImage: false }) || `${origin}/blog/${encodeURIComponent(b.slug)}`;
    const lastmod = (b.updated_at || b.published_at || b.created_at || today).slice(0, 10);
    return { loc, lastmod, changefreq: 'weekly', priority: b.is_featured ? '0.85' : '0.8' };
  });

  const urlNodes = [...staticUrls, ...blogUrls]
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

export function buildRobotsTxt(origin) {
  return `User-agent: *
Allow: /
Allow: /blog
Allow: /blog/
Allow: /contact
Disallow: /admin
Disallow: /admin.html
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;
}
