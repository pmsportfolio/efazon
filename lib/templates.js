import { applyDynamicBrandLinks, DEFAULT_BRAND_LINK_SETTINGS } from './brand-linker.js';
import { buildArticleHead, buildBlogIndexHead } from './seo.js';
import {
  calculateReadingTime,
  escapeHtml,
  extractTocAndPrepareHeadings,
  sanitizeArticleHtml,
  sanitizeUrl,
} from './sanitize.js';

function formatDisplayDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderSharedHeadAssets() {
  return `
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script>
    tailwind.config = {
      theme: {
        extend: {
          fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
          colors: {
            efa: {
              ground: '#E0F2FE',
              deep: '#1F2937',
              night: '#111827',
              brand: '#0284C7',
              action: '#0369A1',
              sun: '#FACC15',
              sunSoft: '#FEF9C3',
              mint: '#E0F2FE',
              peach: '#FFEAE4',
              soft: '#F8FAFC',
              ink: '#1F2937',
              muted: '#4B5563',
              line: '#E2E8F0',
              lineStrong: '#CBD5E1',
            },
          },
          boxShadow: {
            sm: '0 6px 18px -8px rgba(31, 41, 55, 0.12)',
            card: '0 20px 42px -20px rgba(31, 41, 55, 0.22)',
          },
        },
      },
    };
  </script>
  <style>
    :root {
      --efa-ground: #E0F2FE;
      --efa-deep: #1F2937;
      --efa-brand: #0284C7;
      --efa-action: #0369A1;
      --efa-ink: #1F2937;
      --efa-muted: #4B5563;
      --efa-line: #E2E8F0;
      --efa-line-strong: #CBD5E1;
    }
    html { overflow-x: clip; scroll-behavior: smooth; }
    .efa-rise { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease; }
    .efa-rise:hover { transform: translateY(-4px); box-shadow: 0 22px 42px -22px rgba(15, 26, 20, 0.2); }
    .efa-article-prose h2 {
      margin-top: 2.25rem;
      margin-bottom: 0.75rem;
      font-size: 1.55rem;
      font-weight: 800;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: #1F2937;
      scroll-margin-top: 5.5rem;
    }
    .efa-article-prose h3 {
      margin-top: 1.65rem;
      margin-bottom: 0.55rem;
      font-size: 1.2rem;
      font-weight: 700;
      line-height: 1.35;
      color: #0369A1;
      scroll-margin-top: 5.5rem;
    }
    .efa-article-prose p { margin-top: 0.95rem; font-size: 1.03rem; line-height: 1.78; color: #374151; }
    .efa-article-prose ul { margin-top: 0.95rem; list-style: disc; padding-left: 1.5rem; color: #374151; }
    .efa-article-prose ol { margin-top: 0.95rem; list-style: decimal; padding-left: 1.5rem; color: #374151; }
    .efa-article-prose li { margin-top: 0.45rem; font-size: 1.01rem; line-height: 1.72; }
    .efa-article-prose a { color: #0369A1; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .efa-article-prose a:hover { color: #0284C7; }
    .efa-article-prose blockquote {
      margin: 1.5rem 0;
      border-left: 4px solid #0284C7;
      background: #F0F9FF;
      padding: 1rem 1.25rem;
      border-radius: 0 14px 14px 0;
      font-weight: 600;
      color: #1F2937;
    }
    .efa-article-prose img {
      margin: 1.5rem 0;
      border-radius: 18px;
      max-width: 100%;
      height: auto;
      border: 1px solid #E2E8F0;
    }
    .efa-article-prose .table-wrap { overflow-x: auto; margin: 1.5rem 0; border-radius: 14px; border: 1px solid #CBD5E1; }
    .efa-article-prose table { width: 100%; border-collapse: collapse; font-size: 0.94rem; text-align: left; margin: 1.4rem 0; }
    .efa-article-prose th { background: #E0F2FE; color: #1F2937; font-weight: 800; padding: 0.75rem 1rem; border-bottom: 1px solid #CBD5E1; }
    .efa-article-prose td { padding: 0.75rem 1rem; border-bottom: 1px solid #E2E8F0; color: #374151; }
    details.efa-faq[open] .efa-faq-plus { transform: rotate(45deg); background: #0369A1; color: #ffffff; }
    .efa-faq-plus { transition: transform 0.25s ease, background-color 0.25s ease, color 0.25s ease; }
  </style>`;
}

function renderHeader() {
  // IMPORTANT: Do NOT add Blog link to header or main navigation menu.
  return `
  <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-[#1F2937] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
    Skip to content
  </a>
  <header class="sticky top-0 z-[60] border-b border-slate-200 bg-white text-[#1F2937] shadow-sm">
    <div class="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-5 px-5 sm:h-[72px] sm:px-8">
      <a href="/#top" class="flex shrink-0 items-center gap-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0284C7]">
        <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
          <img src="/assets/efazone-logo.png" alt="EFAZONE Logo" class="h-full w-full object-contain" />
        </span>
        <span class="leading-none">
          <span class="block text-[18px] font-extrabold tracking-tight text-[#2A2929]"><span class="text-[#009845]">E</span>FA <span class="text-[#009845]">Z</span>ONE</span>
          <span class="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#2A2929]/75">India Pvt Ltd</span>
        </span>
      </a>

      <nav aria-label="Primary" class="hidden items-center gap-1 lg:flex">
        <a href="/#top" class="rounded-full px-3.5 py-2 text-[13.5px] font-bold uppercase tracking-wide text-[#1F2937]/80 transition hover:bg-[#E0F2FE] hover:text-[#1F2937]">Home</a>
        <a href="/#philosophy" class="rounded-full px-3.5 py-2 text-[13.5px] font-bold uppercase tracking-wide text-[#1F2937]/80 transition hover:bg-[#E0F2FE] hover:text-[#1F2937]">About</a>
        <a href="/#services" class="rounded-full px-3.5 py-2 text-[13.5px] font-bold uppercase tracking-wide text-[#1F2937]/80 transition hover:bg-[#E0F2FE] hover:text-[#1F2937]">Service</a>
        <a href="/#ventures" class="rounded-full px-3.5 py-2 text-[13.5px] font-bold uppercase tracking-wide text-[#1F2937]/80 transition hover:bg-[#E0F2FE] hover:text-[#1F2937]">Investment</a>
        <a href="/contact" class="rounded-full px-3.5 py-2 text-[13.5px] font-bold uppercase tracking-wide text-[#1F2937]/80 transition hover:bg-[#E0F2FE] hover:text-[#1F2937]">Contact</a>
      </nav>

      <button id="menu-toggle" type="button" aria-label="Toggle menu" aria-expanded="false" class="flex h-10 w-10 items-center justify-center rounded-xl text-[#1F2937] hover:bg-[#E0F2FE] lg:hidden">
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 6h16M4 12h16M4 18h16" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div id="mobile-menu" class="hidden border-t border-slate-200 bg-white px-5 py-4 lg:hidden">
      <div class="flex flex-col space-y-1">
        <a href="/#top" class="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-[#1F2937] transition hover:bg-[#E0F2FE]">Home</a>
        <a href="/#philosophy" class="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-[#1F2937] transition hover:bg-[#E0F2FE]">About</a>
        <a href="/#services" class="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-[#1F2937] transition hover:bg-[#E0F2FE]">Service</a>
        <a href="/#ventures" class="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-[#1F2937] transition hover:bg-[#E0F2FE]">Investment</a>
        <a href="/contact" class="rounded-xl px-3 py-2.5 text-sm font-bold uppercase tracking-wide text-[#1F2937] transition hover:bg-[#E0F2FE]">Contact</a>
      </div>
    </div>
  </header>`;
}

function renderFooter() {
  return `
  <footer class="border-t border-slate-800 bg-[#1F2937] text-white">
    <div class="mx-auto grid max-w-[1240px] grid-cols-1 gap-10 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:py-16">
      <div class="lg:col-span-5">
        <div class="flex items-center gap-2.5">
          <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1 shadow-sm">
            <img src="/assets/efazone-logo.png" alt="EFAZONE Logo" class="h-full w-full object-contain" />
          </span>
          <span class="text-[19px] font-extrabold tracking-tight text-white"><span class="text-[#22C55E]">E</span>FA <span class="text-[#22C55E]">Z</span>ONE India Pvt Ltd</span>
        </div>
        <p class="mt-3.5 max-w-[44ch] text-[13.5px] leading-[1.65] text-white/75">
          Empowering rural enterprises, local communities, and everyday convenience across Malappuram and UAE.
        </p>
        <address class="mt-4 not-italic text-[13.5px] leading-[1.65] text-white/75">
          Ward No 6, Building No 586, Triprangode Village, Cheriyaparappur, Malappuram, Kerala 676108
        </address>
      </div>

      <div class="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
        <div>
          <h2 class="text-xs font-extrabold uppercase tracking-wider text-efa-sun">Services</h2>
          <ul class="mt-3.5 space-y-2 text-[13.5px] text-white/75">
            <li><a href="/#services" class="transition hover:text-efa-sun">Free Home Delivery</a></li>
            <li><a href="/#services" class="transition hover:text-efa-sun">Bill &amp; Loan Help</a></li>
            <li><a href="/#services" class="transition hover:text-efa-sun">Electronics Service</a></li>
            <li><a href="/#services" class="transition hover:text-efa-sun">Travel &amp; Events</a></li>
          </ul>
        </div>

        <div>
          <h2 class="text-xs font-extrabold uppercase tracking-wider text-efa-sun">Company</h2>
          <ul class="mt-3.5 space-y-2 text-[13.5px] text-white/75">
            <li><a href="/#philosophy" class="transition hover:text-efa-sun">Local Vision</a></li>
            <li><a href="/#ventures" class="transition hover:text-efa-sun">10 Business Ventures</a></li>
            <li><a href="/#portfolio" class="transition hover:text-efa-sun">Portfolio &amp; Roadmap</a></li>
            <li><a href="/#benefits" class="transition hover:text-efa-sun">Investor Benefits</a></li>
            <li><a href="/blog" class="transition hover:text-efa-sun">Blog</a></li>
          </ul>
        </div>

        <div>
          <h2 class="text-xs font-extrabold uppercase tracking-wider text-efa-sun">Contact</h2>
          <ul class="mt-3.5 space-y-2 text-[13.5px] text-white/75">
            <li><a href="tel:+919856668822" class="font-semibold text-white transition hover:text-efa-sun">+91 9856 668 822</a></li>
            <li><a href="https://wa.me/919856668822" target="_blank" rel="noopener noreferrer" class="transition hover:text-efa-sun">WhatsApp Desk</a></li>
            <li><a href="/contact" class="transition hover:text-efa-sun">Contact Form</a></li>
            <li><a href="/admin.html" class="text-white/60 transition hover:text-efa-sun">Admin Portal</a></li>
            <li class="text-xs text-white/60">Open daily · Closes 12 AM</li>
          </ul>
        </div>
      </div>
    </div>

    <div class="border-t border-white/10">
      <div class="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-5 text-[12.5px] text-white/65 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>© 2026 EFAZONE India Pvt Ltd. All rights reserved.</p>
        <p>Cheriyaparappur · Triprangode · Malappuram · UAE</p>
      </div>
    </div>
  </footer>
  <script>
    (function () {
      var t = document.getElementById('menu-toggle');
      var m = document.getElementById('mobile-menu');
      if (t && m) {
        t.addEventListener('click', function () {
          var open = !m.classList.contains('hidden');
          m.classList.toggle('hidden', open);
          t.setAttribute('aria-expanded', String(!open));
        });
      }
    })();
  </script>`;
}

function renderBlogCard(blog, { large = false, staticMode = false, featuredSection = false } = {}) {
  const dateStr = formatDisplayDate(blog.published_at || blog.created_at);
  const readMins = calculateReadingTime(blog.content_html);
  const imgUrl = sanitizeUrl(blog.featured_image_url, { allowDataImage: true });
  const catName = blog.category?.name || 'Insights';
  const catSlug = blog.category?.slug || '';
  const tagSlugs = Array.isArray(blog.tags) ? blog.tags.map((t) => t.slug || '').filter(Boolean).join(',') : '';
  const searchData = `${blog.title || ''} ${blog.excerpt || ''} ${blog.focus_keyword || ''} ${catName}`.toLowerCase();
  const slugUrl = `/blog/${encodeURIComponent(blog.slug)}`;

  return `
  <article ${staticMode && !featuredSection ? 'data-blog-card="true"' : ''} data-category="${escapeHtml(catSlug)}" data-tags="${escapeHtml(tagSlugs)}" data-search="${escapeHtml(searchData)}" class="efa-rise group flex flex-col overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm ${large ? 'lg:flex-row' : ''}">
    <a href="${slugUrl}" class="block shrink-0 overflow-hidden bg-[#E0F2FE] ${large ? 'lg:w-[48%] aspect-[16/10] lg:aspect-auto' : 'aspect-[16/10]'}">
      ${
        imgUrl
          ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(blog.featured_image_alt || blog.title)}" loading="lazy" class="h-full w-full object-cover transition duration-500 group-hover:scale-105" />`
          : `<div class="flex h-full min-h-[190px] w-full items-center justify-center bg-gradient-to-br from-[#E0F2FE] to-[#BAE6FD] p-6">
              <img src="/assets/efazone-logo.png" alt="${escapeHtml(blog.title)}" class="h-16 w-auto opacity-80" />
            </div>`
      }
    </a>
    <div class="flex flex-1 flex-col justify-between p-6">
      <div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="inline-flex rounded-full bg-[#E0F2FE] px-3 py-1 font-extrabold uppercase tracking-wider text-[#0369A1]">${escapeHtml(catName)}</span>
          ${blog.is_featured ? '<span class="inline-flex rounded-full bg-[#FEF9C3] px-2.5 py-1 font-extrabold text-[#1F2937]">Featured</span>' : ''}
          <span class="text-[#4B5563]">${readMins} min read</span>
        </div>
        <h3 class="mt-3.5 ${large ? 'text-2xl' : 'text-[19px]'} font-extrabold leading-snug text-[#1F2937]">
          <a href="${slugUrl}" class="transition hover:text-[#0369A1]">${escapeHtml(blog.title)}</a>
        </h3>
        ${
          blog.excerpt
            ? `<p class="mt-2.5 line-clamp-3 text-[14px] leading-relaxed text-[#4B5563]">${escapeHtml(blog.excerpt)}</p>`
            : ''
        }
      </div>
      <div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div class="text-xs text-[#4B5563]">
          <span class="block font-bold text-[#1F2937]">${escapeHtml(blog.author_name || 'EFAZONE Team')}</span>
          ${dateStr ? `<time datetime="${escapeHtml(blog.published_at || blog.created_at)}">${escapeHtml(dateStr)}</time>` : ''}
        </div>
        <a href="${slugUrl}" class="inline-flex items-center gap-1.5 rounded-xl bg-[#1F2937] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0369A1]">
          Read More
          <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </a>
      </div>
    </div>
  </article>`;
}

export function renderBlogListPage({ data, origin, q = '', categorySlug = '', tagSlug = '', staticMode = false }) {
  const activeCategory = (data.categories || []).find((c) => c.slug === categorySlug) || null;
  const headMeta = buildBlogIndexHead({
    origin,
    currentPage: data.page,
    activeCategory,
    searchQuery: q,
  });

  const showFeatured = data.page === 1 && !q && !categorySlug && !tagSlug && data.featured && data.featured.length > 0;
  const featuredIds = new Set(showFeatured ? data.featured.map((f) => f.id) : []);
  const latestItems = !staticMode && showFeatured ? data.items.filter((i) => !featuredIds.has(i.id)) : data.items;
  const displayItems = latestItems.length > 0 ? latestItems : data.items;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${renderSharedHeadAssets()}
  ${headMeta}
</head>
<body class="bg-white text-[#1F2937] antialiased">
  ${renderHeader()}

  <main id="main">
    <!-- Hero Banner -->
    <section class="bg-[#E0F2FE] py-12 text-[#1F2937] sm:py-16">
      <div class="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
        <nav aria-label="Breadcrumb" class="mb-4 flex items-center gap-2 text-xs font-bold text-[#0369A1]">
          <a href="/" class="hover:underline">Home</a>
          <span>/</span>
          <span class="text-[#1F2937]">Blog</span>
          ${activeCategory ? `<span>/</span><span class="text-[#1F2937]">${escapeHtml(activeCategory.name)}</span>` : ''}
        </nav>
        <p class="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#0369A1] shadow-sm">
          EFAZONE Knowledge Hub
        </p>
        <h1 class="mt-4 max-w-[24ch] text-[clamp(2rem,4vw,3.1rem)] font-extrabold leading-tight tracking-tight text-[#1F2937]">
          ${activeCategory ? escapeHtml(activeCategory.name) : 'Stories, Insights &amp; Local Economy Updates'}
        </h1>
        <p class="mt-3 max-w-[62ch] text-[15.5px] leading-[1.65] text-[#1F2937]/80">
          ${
            activeCategory && activeCategory.description
              ? escapeHtml(activeCategory.description)
              : 'Explore guides on everyday convenience, local commerce empowerment, SME growth, rural innovation, and EFAZONE multi-sector updates across India and the GCC.'
          }
        </p>

        <!-- Search & Category Filter Bar -->
        <form id="blog-filter-form" action="/blog" method="get" class="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
          ${categorySlug ? `<input type="hidden" name="category" value="${escapeHtml(categorySlug)}" />` : ''}
          <div class="relative flex-1 max-w-[460px]">
            <input
              id="blog-search-input"
              type="search"
              name="q"
              value="${escapeHtml(q)}"
              placeholder="Search articles by keyword, topic, or guide..."
              aria-label="Search blog articles"
              class="h-11 w-full rounded-xl border border-sky-200 bg-white pl-4 pr-24 text-sm text-[#1F2937] shadow-sm placeholder:text-[#4B5563] focus:border-[#0284C7] focus:outline-none"
            />
            <button type="submit" class="absolute right-1.5 top-1.5 h-8 rounded-lg bg-[#1F2937] px-3.5 text-xs font-bold text-white transition hover:bg-[#0369A1]">
              Search
            </button>
          </div>
          ${
            q || categorySlug || tagSlug || staticMode
              ? `<a id="blog-clear-filters" href="/blog" class="${staticMode ? 'hidden ' : 'inline-flex '}h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-4 text-xs font-bold text-[#0369A1] hover:bg-sky-50">Clear Filters</a>`
              : ''
          }
        </form>

        <!-- Category Filters -->
        ${
          data.categories && data.categories.length > 0
            ? `<div class="mt-6 flex flex-wrap items-center gap-2" aria-label="Blog Categories">
                <a href="/blog${q ? `?q=${encodeURIComponent(q)}` : ''}" data-cat-pill="" class="rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                  !categorySlug ? 'bg-[#1F2937] text-white' : 'border border-sky-200 bg-white text-[#1F2937] hover:bg-sky-50'
                }">All Categories</a>
                ${data.categories
                  .map(
                    (c) =>
                      `<a href="/blog?category=${encodeURIComponent(c.slug)}${q ? `&q=${encodeURIComponent(q)}` : ''}" data-cat-pill="${escapeHtml(c.slug)}" class="rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                        categorySlug === c.slug ? 'bg-[#1F2937] text-white' : 'border border-sky-200 bg-white text-[#1F2937] hover:bg-sky-50'
                      }">${escapeHtml(c.name)} (${c.article_count})</a>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
    </section>

    ${
      showFeatured
        ? `<section id="featured-blogs-section" class="border-b border-slate-100 bg-white py-12 sm:py-14">
            <div class="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
              <p class="text-xs font-extrabold uppercase tracking-[0.09em] text-[#0369A1]">Featured Stories</p>
              <h2 class="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1F2937]">Editor&#39;s Highlights</h2>
              <div class="mt-6 grid grid-cols-1 gap-6 ${data.featured.length > 1 ? 'lg:grid-cols-2' : ''}">
                ${data.featured.map((b) => renderBlogCard(b, { large: data.featured.length === 1, staticMode, featuredSection: true })).join('')}
              </div>
            </div>
          </section>`
        : ''
    }

    <!-- Latest Articles -->
    <section class="bg-white py-14 sm:py-16">
      <div class="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p class="text-xs font-extrabold uppercase tracking-[0.09em] text-[#0369A1]">Latest Articles</p>
            <h2 id="blog-listing-heading" class="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1F2937] sm:text-3xl">
              ${q ? `Results for "${escapeHtml(q)}"` : tagSlug ? `Tag: #${escapeHtml(tagSlug)}` : 'Explore EFAZONE Articles'}
            </h2>
          </div>
          <p id="blog-count-label" class="text-xs font-bold text-[#4B5563]">
            ${data.total} published article${data.total === 1 ? '' : 's'}
          </p>
        </div>

        <div id="blog-articles-grid" class="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          ${
            displayItems.length > 0
              ? displayItems.map((b) => renderBlogCard(b, { staticMode })).join('')
              : `<div class="col-span-full rounded-[24px] border border-dashed border-sky-300 bg-[#F0F9FF] p-12 text-center">
                  <p class="text-lg font-extrabold text-[#1F2937]">No published articles found</p>
                  <p class="mt-2 text-sm text-[#4B5563]">
                    ${
                      q || categorySlug || tagSlug
                        ? 'Try clearing your search or selecting another category.'
                        : 'Articles published from the EFAZONE Admin Portal will appear here automatically.'
                    }
                  </p>
                </div>`
          }
        </div>
        <div id="blog-empty-filter" class="mt-6 hidden rounded-[24px] border border-dashed border-sky-300 bg-[#F0F9FF] p-10 text-center">
          <p class="text-lg font-extrabold text-[#1F2937]">No matching articles found</p>
          <p class="mt-2 text-sm text-[#4B5563]">Try clearing your search keyword or selecting All Categories.</p>
        </div>

        <!-- Pagination + Progressive Load More -->
        <div class="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-200 pt-8 sm:flex-row">
          ${
            data.hasMore
              ? `<button id="load-more-blogs-btn" type="button" data-next-page="${data.page + 1}" data-q="${escapeHtml(q)}" data-category="${escapeHtml(categorySlug)}" data-tag="${escapeHtml(tagSlug)}" class="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0284C7] px-6 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0369A1]">
                  Load More Articles
                </button>`
              : '<div></div>'
          }
          ${
            data.totalPages > 1
              ? `<nav aria-label="Pagination" class="flex items-center gap-2">
                  ${
                    data.page > 1
                      ? `<a href="/blog?page=${data.page - 1}${categorySlug ? `&category=${encodeURIComponent(categorySlug)}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}" class="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">Previous</a>`
                      : ''
                  }
                  <span class="px-2 text-xs font-bold text-[#4B5563]">Page ${data.page} of ${data.totalPages}</span>
                  ${
                    data.page < data.totalPages
                      ? `<a href="/blog?page=${data.page + 1}${categorySlug ? `&category=${encodeURIComponent(categorySlug)}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}" class="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">Next</a>`
                      : ''
                  }
                </nav>`
              : ''
          }
        </div>
      </div>
    </section>
  </main>

  ${renderFooter()}

  <script>
    (function () {
      var curOrigin = window.location.origin;
      var canon = document.querySelector('link[rel="canonical"]');
      if (canon && !canon.getAttribute('href').startsWith('http')) {
        canon.setAttribute('href', curOrigin + canon.getAttribute('href'));
      }

      // Static client-side search & category/tag filtering when static cards exist
      var staticCards = Array.prototype.slice.call(document.querySelectorAll('[data-blog-card="true"]'));
      if (staticCards.length > 0) {
        var params = new URLSearchParams(window.location.search);
        var activeCat = (params.get('category') || '').toLowerCase();
        var activeTag = (params.get('tag') || '').toLowerCase();
        var activeQ = (params.get('q') || '').trim();
        var searchInput = document.getElementById('blog-search-input');
        var filterForm = document.getElementById('blog-filter-form');
        var featuredSec = document.getElementById('featured-blogs-section');
        var countLbl = document.getElementById('blog-count-label');
        var headingEl = document.getElementById('blog-listing-heading');
        var emptyEl = document.getElementById('blog-empty-filter');
        var clearBtn = document.getElementById('blog-clear-filters');
        var catPills = Array.prototype.slice.call(document.querySelectorAll('[data-cat-pill]'));

        function applyStaticFilter() {
          var qLower = activeQ.toLowerCase();
          var visibleCount = 0;
          staticCards.forEach(function (card) {
            var cCat = (card.getAttribute('data-category') || '').toLowerCase();
            var cTags = (card.getAttribute('data-tags') || '').toLowerCase().split(',');
            var cSearch = card.getAttribute('data-search') || '';
            var match = true;
            if (activeCat && cCat !== activeCat) match = false;
            if (activeTag && cTags.indexOf(activeTag) === -1) match = false;
            if (qLower && cSearch.indexOf(qLower) === -1) match = false;
            card.style.display = match ? '' : 'none';
            if (match) visibleCount += 1;
          });

          var hasFilter = Boolean(activeCat || activeTag || qLower);
          if (featuredSec) featuredSec.style.display = hasFilter ? 'none' : '';
          if (emptyEl) emptyEl.classList.toggle('hidden', visibleCount > 0);
          if (clearBtn) {
            clearBtn.classList.toggle('hidden', !hasFilter);
            clearBtn.classList.toggle('inline-flex', hasFilter);
          }
          if (countLbl) {
            countLbl.textContent = visibleCount + ' published article' + (visibleCount === 1 ? '' : 's');
          }
          if (headingEl) {
            headingEl.textContent = activeQ
              ? 'Results for "' + activeQ + '"'
              : activeTag
                ? 'Tag: #' + activeTag
                : 'Explore EFAZONE Articles';
          }
          catPills.forEach(function (pill) {
            var slug = (pill.getAttribute('data-cat-pill') || '').toLowerCase();
            var on = slug === activeCat;
            pill.className = on
              ? 'rounded-full px-4 py-1.5 text-xs font-extrabold transition bg-[#1F2937] text-white'
              : 'rounded-full px-4 py-1.5 text-xs font-extrabold transition border border-sky-200 bg-white text-[#1F2937] hover:bg-sky-50';
          });
        }

        if (searchInput && activeQ) searchInput.value = activeQ;
        if (filterForm) {
          filterForm.addEventListener('submit', function (e) {
            e.preventDefault();
            activeQ = searchInput ? searchInput.value.trim() : '';
            applyStaticFilter();
          });
        }
        if (searchInput) {
          searchInput.addEventListener('input', function () {
            activeQ = searchInput.value.trim();
            applyStaticFilter();
          });
        }
        catPills.forEach(function (pill) {
          pill.addEventListener('click', function (e) {
            e.preventDefault();
            activeCat = (pill.getAttribute('data-cat-pill') || '').toLowerCase();
            activeTag = '';
            applyStaticFilter();
          });
        });
        if (clearBtn) {
          clearBtn.addEventListener('click', function (e) {
            e.preventDefault();
            activeCat = '';
            activeTag = '';
            activeQ = '';
            if (searchInput) searchInput.value = '';
            applyStaticFilter();
          });
        }
        if (activeCat || activeTag || activeQ) applyStaticFilter();
      }

      var btn = document.getElementById('load-more-blogs-btn');
      var grid = document.getElementById('blog-articles-grid');
      if (!btn || !grid) return;
      function esc(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }
      btn.addEventListener('click', async function () {
        var nextPage = Number(btn.getAttribute('data-next-page') || '2');
        var q = btn.getAttribute('data-q') || '';
        var cat = btn.getAttribute('data-category') || '';
        var tag = btn.getAttribute('data-tag') || '';
        btn.disabled = true;
        btn.textContent = 'Loading...';
        try {
          var url = '/api/public/blogs?page=' + nextPage +
            (q ? '&q=' + encodeURIComponent(q) : '') +
            (cat ? '&category=' + encodeURIComponent(cat) : '') +
            (tag ? '&tag=' + encodeURIComponent(tag) : '');
          var res = await fetch(url);
          var json = await res.json();
          if (res.ok && Array.isArray(json.items)) {
            json.items.forEach(function (b) {
              var card = document.createElement('article');
              card.className = 'efa-rise group flex flex-col overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm';
              var slugUrl = '/blog/' + encodeURIComponent(b.slug);
              var catName = (b.category && b.category.name) ? b.category.name : 'Insights';
              var imgHtml = b.featured_image_url
                ? '<img src="' + esc(b.featured_image_url) + '" alt="' + esc(b.featured_image_alt || b.title) + '" loading="lazy" class="h-full w-full object-cover transition duration-500 group-hover:scale-105" />'
                : '<div class="flex h-full min-h-[190px] w-full items-center justify-center bg-gradient-to-br from-[#E0F2FE] to-[#BAE6FD] p-6"><img src="/assets/efazone-logo.png" alt="' + esc(b.title) + '" class="h-16 w-auto opacity-80" /></div>';
              card.innerHTML =
                '<a href="' + slugUrl + '" class="block shrink-0 overflow-hidden bg-[#E0F2FE] aspect-[16/10]">' + imgHtml + '</a>' +
                '<div class="flex flex-1 flex-col justify-between p-6"><div>' +
                '<span class="inline-flex rounded-full bg-[#E0F2FE] px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#0369A1]">' + esc(catName) + '</span>' +
                '<h3 class="mt-3.5 text-[19px] font-extrabold leading-snug text-[#1F2937]"><a href="' + slugUrl + '" class="hover:text-[#0369A1]">' + esc(b.title) + '</a></h3>' +
                (b.excerpt ? '<p class="mt-2.5 text-[14px] leading-relaxed text-[#4B5563]">' + esc(b.excerpt) + '</p>' : '') +
                '</div><div class="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">' +
                '<span class="text-xs font-bold text-[#1F2937]">' + esc(b.author_name || 'EFAZONE Team') + '</span>' +
                '<a href="' + slugUrl + '" class="inline-flex items-center gap-1.5 rounded-xl bg-[#1F2937] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0369A1]">Read More</a>' +
                '</div></div>';
              grid.appendChild(card);
            });
            if (json.hasMore) {
              btn.setAttribute('data-next-page', String(nextPage + 1));
              btn.disabled = false;
              btn.textContent = 'Load More Articles';
            } else {
              btn.remove();
            }
          }
        } catch (_) {
          btn.disabled = false;
          btn.textContent = 'Load More Articles';
        }
      });
    })();
  </script>
</body>
</html>`;
}

export function renderArticlePage({
  blog,
  relatedBlogs = [],
  origin,
  activeOrigin = '',
  brandSettings = DEFAULT_BRAND_LINK_SETTINGS,
  isPreview = false,
}) {
  const cleanHtml = sanitizeArticleHtml(blog.content_html);
  const { html: headedHtml, toc } = extractTocAndPrepareHeadings(cleanHtml);
  const preparedHtml = applyDynamicBrandLinks(headedHtml, {
    origin: activeOrigin || origin,
    enabled: brandSettings?.enabled !== false,
    keywords: brandSettings?.keywords || DEFAULT_BRAND_LINK_SETTINGS.keywords,
  });
  const readMins = calculateReadingTime(preparedHtml);
  const publishedDisplay = formatDisplayDate(blog.published_at || blog.created_at);
  const updatedDisplay = formatDisplayDate(blog.updated_at || blog.published_at || blog.created_at);
  const headMeta = buildArticleHead({ blog, origin, isPreview });
  const articleUrl = sanitizeUrl(blog.canonical_url, { allowDataImage: false }) || `${origin}/blog/${encodeURIComponent(blog.slug)}`;
  const featuredImg = sanitizeUrl(blog.featured_image_url, { allowDataImage: true });
  const takeaways = Array.isArray(blog.key_takeaways) ? blog.key_takeaways.filter(Boolean) : [];
  const faqs = Array.isArray(blog.faqs) ? blog.faqs.filter((f) => f && f.question && f.answer) : [];
  const additionalImgs = Array.isArray(blog.additional_images) ? blog.additional_images.filter((im) => im && im.url) : [];
  if (faqs.length > 0) {
    toc.push({ level: 2, id: 'article-faq', text: 'Frequently Asked Questions' });
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${renderSharedHeadAssets()}
  ${headMeta}
</head>
<body class="bg-white text-[#1F2937] antialiased">
  ${renderHeader()}

  ${
    isPreview
      ? `<div class="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs font-extrabold text-amber-900">
          ADMIN PREVIEW MODE (${escapeHtml(String(blog.status || 'draft').toUpperCase())}) — Not publicly visible or indexed
        </div>`
      : ''
  }

  <main id="main">
    <article itemscope itemtype="https://schema.org/${escapeHtml(blog.schema_type || 'BlogPosting')}">
      <!-- Article Header -->
      <header class="bg-[#E0F2FE] py-10 text-[#1F2937] sm:py-14">
        <div class="mx-auto w-full max-w-[1040px] px-5 sm:px-8">
          <nav aria-label="Breadcrumb" class="mb-5 flex flex-wrap items-center gap-2 text-xs font-bold text-[#0369A1]">
            <a href="/" class="hover:underline">Home</a>
            <span>/</span>
            <a href="/blog" class="hover:underline">Blog</a>
            ${
              blog.category
                ? `<span>/</span><a href="/blog?category=${encodeURIComponent(blog.category.slug)}" class="hover:underline">${escapeHtml(blog.category.name)}</a>`
                : ''
            }
            <span>/</span>
            <span class="text-[#1F2937]">${escapeHtml(blog.title)}</span>
          </nav>

          <div class="flex flex-wrap items-center gap-2.5 text-xs">
            ${
              blog.category
                ? `<a href="/blog?category=${encodeURIComponent(blog.category.slug)}" class="inline-flex rounded-full border border-sky-200 bg-white px-3.5 py-1 font-extrabold uppercase tracking-wider text-[#0369A1]">${escapeHtml(blog.category.name)}</a>`
                : ''
            }
            <span class="rounded-full bg-white/80 px-3 py-1 font-bold text-[#1F2937]">${readMins} min read</span>
          </div>

          <h1 itemprop="headline" class="mt-4 text-[clamp(1.85rem,3.6vw,2.85rem)] font-extrabold leading-[1.16] tracking-tight text-[#1F2937]">
            ${escapeHtml(blog.title)}
          </h1>

          ${
            blog.excerpt
              ? `<p itemprop="description" class="mt-3.5 max-w-[66ch] text-[16px] leading-[1.65] text-[#1F2937]/85">${escapeHtml(blog.excerpt)}</p>`
              : ''
          }

          <div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-sky-900/10 pt-5 text-xs text-[#4B5563]">
            <div>
              <span class="font-extrabold text-[#1F2937]" itemprop="author">${escapeHtml(blog.author_name || 'EFAZONE Editorial Team')}</span>
              ${blog.author_designation ? `<span class="ml-1.5 text-[#4B5563]">· ${escapeHtml(blog.author_designation)}</span>` : ''}
            </div>
            ${
              publishedDisplay
                ? `<div>Published: <time itemprop="datePublished" datetime="${escapeHtml(blog.published_at || blog.created_at)}" class="font-bold text-[#1F2937]">${escapeHtml(publishedDisplay)}</time></div>`
                : ''
            }
            ${
              updatedDisplay
                ? `<div>Last updated: <time itemprop="dateModified" datetime="${escapeHtml(blog.updated_at || blog.published_at || blog.created_at)}" class="font-bold text-[#1F2937]">${escapeHtml(updatedDisplay)}</time></div>`
                : ''
            }
          </div>
        </div>
      </header>

      <!-- Article Body & Sidebar -->
      <div class="mx-auto grid w-full max-w-[1160px] grid-cols-1 gap-10 px-5 py-10 sm:px-8 lg:grid-cols-12 lg:py-14">
        <div class="lg:col-span-8">
          ${
            featuredImg
              ? `<figure class="mb-8 overflow-hidden rounded-[24px] border border-slate-200 bg-slate-50 shadow-card">
                  <img itemprop="image" src="${escapeHtml(featuredImg)}" alt="${escapeHtml(blog.featured_image_alt || blog.title)}" loading="eager" class="max-h-[480px] w-full object-cover" />
                  ${blog.featured_image_alt ? `<figcaption class="border-t border-slate-100 bg-white px-4 py-2.5 text-xs font-medium text-[#4B5563]">${escapeHtml(blog.featured_image_alt)}</figcaption>` : ''}
                </figure>`
              : ''
          }

          ${
            takeaways.length > 0
              ? `<aside aria-label="Key Takeaways" class="mb-8 rounded-[22px] border border-sky-200 bg-[#F0F9FF] p-6">
                  <h2 class="text-sm font-extrabold uppercase tracking-wider text-[#0369A1]">Key Takeaways &amp; Quick Summary</h2>
                  <ul class="mt-3 space-y-2 text-[15px] leading-relaxed text-[#1F2937]">
                    ${takeaways.map((t) => `<li class="flex items-start gap-2.5"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0284C7]"></span><span>${escapeHtml(t)}</span></li>`).join('')}
                  </ul>
                </aside>`
              : ''
          }

          <div itemprop="articleBody" class="efa-article-prose">
            ${preparedHtml || '<p>Article content coming soon.</p>'}
          </div>

          ${
            additionalImgs.length > 0
              ? `<section class="mt-10 border-t border-slate-200 pt-8">
                  <h2 class="text-xl font-extrabold text-[#1F2937]">Gallery &amp; Visual Highlights</h2>
                  <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    ${additionalImgs
                      .map(
                        (im) => `<figure class="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                          <img src="${escapeHtml(im.url)}" alt="${escapeHtml(im.alt || blog.title)}" loading="lazy" class="h-56 w-full object-cover" />
                          ${im.caption ? `<figcaption class="px-4 py-2.5 text-xs font-semibold text-[#4B5563]">${escapeHtml(im.caption)}</figcaption>` : ''}
                        </figure>`
                      )
                      .join('')}
                  </div>
                </section>`
              : ''
          }

          ${
            faqs.length > 0
              ? `<section id="article-faq" class="mt-12 rounded-[24px] border border-sky-200/80 bg-[#F0F9FF] p-6 sm:p-8">
                  <p class="text-xs font-extrabold uppercase tracking-[0.09em] text-[#0369A1]">Questions &amp; Answers</p>
                  <h2 class="mt-1.5 text-2xl font-extrabold text-[#1F2937]">Frequently Asked Questions</h2>
                  <div class="mt-5 space-y-3">
                    ${faqs
                      .map(
                        (f) => `<details class="efa-faq rounded-[18px] border border-slate-200 bg-white px-5 shadow-sm">
                          <summary class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left">
                            <h3 class="text-[15.5px] font-bold text-[#1F2937]">${escapeHtml(f.question)}</h3>
                            <span class="efa-faq-plus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E0F2FE] text-lg font-bold text-[#0369A1]">+</span>
                          </summary>
                          <p class="pb-4 text-[14.5px] leading-[1.7] text-[#4B5563]">${escapeHtml(f.answer)}</p>
                        </details>`
                      )
                      .join('')}
                  </div>
                </section>`
              : ''
          }

          <!-- Tags & Social Share -->
          <div class="mt-10 flex flex-col gap-5 border-t border-slate-200 pt-7 sm:flex-row sm:items-center sm:justify-between">
            ${
              blog.tags && blog.tags.length > 0
                ? `<div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs font-extrabold uppercase tracking-wider text-[#4B5563]">Tags:</span>
                    ${blog.tags
                      .map(
                        (t) => `<a href="/blog?tag=${encodeURIComponent(t.slug)}" class="rounded-full bg-[#E0F2FE] px-3 py-1 text-xs font-bold text-[#0369A1] hover:bg-sky-200">#${escapeHtml(t.name)}</a>`
                      )
                      .join('')}
                  </div>`
                : '<div></div>'
            }
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-extrabold uppercase tracking-wider text-[#4B5563]">Share:</span>
              <a data-share-wa href="https://wa.me/?text=${encodeURIComponent(`${blog.title} ${articleUrl}`)}" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-[#25D366] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">WhatsApp</a>
              <a data-share-li href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(articleUrl)}" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-[#0A66C2] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">LinkedIn</a>
              <a data-share-tw href="https://twitter.com/intent/tweet?text=${encodeURIComponent(blog.title)}&amp;url=${encodeURIComponent(articleUrl)}" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-[#1F2937] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">X / Twitter</a>
              <a data-share-fb href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(articleUrl)}" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-[#1877F2] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">Facebook</a>
              <button type="button" id="copy-article-link-btn" data-url="${escapeHtml(articleUrl)}" class="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#1F2937] hover:bg-slate-50">Copy Link</button>
            </div>
          </div>
        </div>

        <!-- Sticky Article Sidebar: TOC + Internal Links -->
        <aside class="space-y-6 lg:col-span-4">
          ${
            toc.length > 0
              ? `<nav aria-label="Table of Contents" class="rounded-[22px] border border-slate-200 bg-[#F8FAFC] p-5 lg:sticky lg:top-24">
                  <p class="text-xs font-extrabold uppercase tracking-wider text-[#0369A1]">Table of Contents</p>
                  <ul class="mt-3 space-y-2 text-[13.5px]">
                    ${toc
                      .map(
                        (item) => `<li class="${item.level === 3 ? 'pl-3.5 text-[12.5px]' : 'font-semibold'}">
                          <a href="#${escapeHtml(item.id)}" class="text-[#1F2937]/85 transition hover:text-[#0369A1]">${escapeHtml(item.text)}</a>
                        </li>`
                      )
                      .join('')}
                  </ul>
                </nav>`
              : ''
          }

          <div class="rounded-[22px] border border-sky-200 bg-[#E0F2FE]/65 p-5">
            <p class="text-xs font-extrabold uppercase tracking-wider text-[#0369A1]">Explore EFAZONE</p>
            <h2 class="mt-2 text-lg font-extrabold text-[#1F2937]">Everyday Services &amp; Rural Ventures</h2>
            <p class="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
              Need free home delivery, bill help, travel booking, or business partnership details in India &amp; GCC?
            </p>
            <div class="mt-4 flex flex-col gap-2">
              <a href="/#services" class="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] shadow-2xs hover:bg-sky-50">View Everyday Services →</a>
              <a href="/#ventures" class="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] shadow-2xs hover:bg-sky-50">Explore 10 Business Ventures →</a>
              <a href="/contact" class="rounded-xl bg-[#1F2937] px-3.5 py-2.5 text-center text-xs font-extrabold text-white hover:bg-[#0369A1]">Contact EFAZONE Desk</a>
            </div>
          </div>
        </aside>
      </div>
    </article>

    ${
      relatedBlogs && relatedBlogs.length > 0
        ? `<section class="border-t border-slate-200 bg-[#F8FAFC] py-14">
            <div class="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
              <p class="text-xs font-extrabold uppercase tracking-[0.09em] text-[#0369A1]">Keep Reading</p>
              <h2 class="mt-1.5 text-2xl font-extrabold text-[#1F2937]">Related Articles</h2>
              <div class="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                ${relatedBlogs.map((rb) => renderBlogCard(rb)).join('')}
              </div>
            </div>
          </section>`
        : ''
    }
  </main>

  ${renderFooter()}

  <script>
    (function () {
      var curOrigin = window.location.origin;
      var curUrl = curOrigin + window.location.pathname;
      document.querySelectorAll('a[data-brand-autolink]').forEach(function (a) {
        a.setAttribute('href', curOrigin + '/');
      });
      var canon = document.querySelector('link[rel="canonical"]');
      if (canon && !canon.getAttribute('href').startsWith('http')) {
        canon.setAttribute('href', curUrl);
      }
      var titleEl = document.querySelector('h1[itemprop="headline"]');
      var artTitle = titleEl ? titleEl.textContent.trim() : document.title;
      var wa = document.querySelector('[data-share-wa]');
      var li = document.querySelector('[data-share-li]');
      var tw = document.querySelector('[data-share-tw]');
      var fb = document.querySelector('[data-share-fb]');
      if (wa) wa.setAttribute('href', 'https://wa.me/?text=' + encodeURIComponent(artTitle + ' ' + curUrl));
      if (li) li.setAttribute('href', 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(curUrl));
      if (tw) tw.setAttribute('href', 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(artTitle) + '&url=' + encodeURIComponent(curUrl));
      if (fb) fb.setAttribute('href', 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(curUrl));

      var copyBtn = document.getElementById('copy-article-link-btn');
      if (copyBtn) {
        copyBtn.setAttribute('data-url', curUrl);
        copyBtn.addEventListener('click', function () {
          var u = curUrl || location.href;
          if (navigator.clipboard) {
            navigator.clipboard.writeText(u).then(function () {
              copyBtn.textContent = 'Copied!';
              setTimeout(function () { copyBtn.textContent = 'Copy Link'; }, 1800);
            });
          }
        });
      }
    })();
  </script>
</body>
</html>`;
}

export function renderBlogNotFoundPage({ origin }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${renderSharedHeadAssets()}
  <title>Article Not Found — EFAZONE Blog</title>
  <meta name="robots" content="noindex,nofollow" />
  <link rel="canonical" href="${escapeHtml(origin)}/blog" />
</head>
<body class="flex min-h-screen flex-col bg-white text-[#1F2937] antialiased">
  ${renderHeader()}
  <main id="main" class="flex flex-1 items-center justify-center bg-[#E0F2FE]/60 px-5 py-20">
    <div class="max-w-[520px] rounded-[28px] border border-sky-200 bg-white p-8 text-center shadow-card">
      <p class="text-xs font-extrabold uppercase tracking-widest text-[#0369A1]">404 · Not Found</p>
      <h1 class="mt-3 text-3xl font-extrabold text-[#1F2937]">This article is unavailable</h1>
      <p class="mt-3 text-sm leading-relaxed text-[#4B5563]">
        The blog article you requested may have been moved, unpublished, or removed. Explore our published stories and insights instead.
      </p>
      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <a href="/blog" class="rounded-xl bg-[#1F2937] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#0369A1]">Browse All Articles</a>
        <a href="/" class="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-[#1F2937] hover:bg-slate-50">Back to Home</a>
      </div>
    </div>
  </main>
  ${renderFooter()}
</body>
</html>`;
}
