(function () {
  const TOKEN_KEY = 'efazone_admin_token_v1';

  const state = {
    view: 'list', // 'list' | 'editor' | 'categories' | 'tags' | 'brandSettings'
    stats: { total: 0, published: 0, draft: 0, scheduled: 0, trash: 0, categories: 0 },
    blogs: [],
    categories: [],
    tags: [],
    brandSettings: {
      enabled: true,
      keywords: [
        'EFAZONE India Private Limited',
        'EFAZONE India Pvt Ltd',
        'EFA ZONE India Pvt Ltd',
        'EFAZONE India',
        'EFAZONE',
        'EFA ZONE',
      ],
    },
    filterStatus: 'all',
    filterCategory: '',
    searchQuery: '',
    editorBlog: null,
    slugTouched: false,
    sourceMode: false,
    notice: null, // { type: 'success'|'error'|'info', text: string }
    confirmDialog: null, // { title, body, confirmLabel, danger, onConfirm }
    dbMissing: false,
    dbStatus: null,
    loading: false,
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(str) {
    return String(str || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-{2,}/g, '-')
      .slice(0, 120);
  }

  function toDatetimeLocalValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatShortDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  async function apiFetch(url, options = {}) {
    const token = sessionStorage.getItem(TOKEN_KEY) || '';
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers,
    });
    let json = {};
    try {
      json = await res.json();
    } catch (_) {}
    if (!res.ok) {
      const err = new Error(json.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = json.code;
      throw err;
    }
    return json;
  }

  function setNotice(type, text) {
    state.notice = { type, text };
  }

  function emptyBlog() {
    return {
      id: null,
      title: '',
      slug: '',
      excerpt: '',
      content_html: '<p></p>',
      featured_image_url: '',
      featured_image_alt: '',
      additional_images: [],
      category_id: '',
      author_name: 'Shemeer',
      author_designation: 'Founder — EFAZONE India Pvt Ltd',
      status: 'draft',
      is_featured: false,
      published_at: '',
      updated_at: '',
      related_blog_ids: [],
      key_takeaways: [],
      tags: [],
      faqs: [],
      seo_title: '',
      meta_description: '',
      focus_keyword: '',
      canonical_url: '',
      og_title: '',
      og_description: '',
      og_image: '',
      twitter_title: '',
      twitter_description: '',
      twitter_image: '',
      schema_type: 'BlogPosting',
      custom_schema_json: '',
      no_index: false,
    };
  }

  function mapBlogToEditorState(b) {
    return {
      ...emptyBlog(),
      ...b,
      category_id: b.category_id || '',
      published_at: b.published_at ? toDatetimeLocalValue(b.published_at) : '',
      tags: Array.isArray(b.tags) ? b.tags.map((t) => (typeof t === 'string' ? t : t.name)) : [],
      faqs: Array.isArray(b.faqs) ? b.faqs.map((f) => ({ question: f.question || '', answer: f.answer || '' })) : [],
      key_takeaways: Array.isArray(b.key_takeaways) ? [...b.key_takeaways] : [],
      additional_images: Array.isArray(b.additional_images) ? b.additional_images.map((im) => ({ ...im })) : [],
      related_blog_ids: Array.isArray(b.related_blog_ids) ? [...b.related_blog_ids] : [],
      custom_schema_json: b.custom_schema_json
        ? typeof b.custom_schema_json === 'string'
          ? b.custom_schema_json
          : JSON.stringify(b.custom_schema_json, null, 2)
        : '',
    };
  }

  async function refreshDashboardData() {
    state.loading = true;
    state.dbMissing = false;
    try {
      const qs = new URLSearchParams();
      if (state.searchQuery) qs.set('q', state.searchQuery);
      if (state.filterStatus) qs.set('status', state.filterStatus);
      if (state.filterCategory) qs.set('categoryId', state.filterCategory);
      const [statusRes, data] = await Promise.all([
        apiFetch('/api/admin/db-status').catch(() => null),
        apiFetch('/api/admin/blogs?' + qs.toString()),
      ]);
      state.dbStatus = statusRes;
      state.stats = data.stats || state.stats;
      state.blogs = data.items || [];
      state.categories = data.categories || [];
      state.tags = data.tags || [];
      if (statusRes && (!statusRes.configured || !statusRes.migrationsReady || !statusRes.connected)) {
        state.dbMissing = true;
      }
    } catch (err) {
      if (err.code === 'DATABASE_NOT_CONFIGURED' || err.code === 'MIGRATION_REQUIRED') {
        state.dbMissing = true;
      }
      state.dbStatus = await apiFetch('/api/admin/db-status').catch(() => state.dbStatus);
      setNotice('error', err.message);
    } finally {
      state.loading = false;
    }
  }

  async function uploadImageFileToServer(file, helpers) {
    const dataUrl = await helpers.processImageFile(file, false);
    const res = await apiFetch('/api/admin/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename: file.name || 'blog-image' }),
    });
    return res.url;
  }

  function renderNoticeBanner() {
    if (!state.notice) return '';
    const styles = {
      success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      error: 'border-red-200 bg-red-50 text-red-800',
      info: 'border-sky-200 bg-[#E0F2FE] text-[#0369A1]',
    };
    const cls = styles[state.notice.type] || styles.info;
    return `
      <div class="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-bold ${cls}">
        <span>${esc(state.notice.text)}</span>
        <button type="button" id="blog-dismiss-notice" class="rounded-lg px-2 py-1 hover:bg-black/5">✕</button>
      </div>`;
  }

  function renderConfirmModal() {
    if (!state.confirmDialog) return '';
    const c = state.confirmDialog;
    return `
      <div id="blog-confirm-modal" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
        <div class="w-full max-w-[420px] rounded-[22px] border border-slate-200 bg-white p-6 shadow-2xl">
          <h3 class="text-lg font-extrabold text-[#1F2937]">${esc(c.title)}</h3>
          <p class="mt-2 text-sm text-[#4B5563]">${esc(c.body)}</p>
          <div class="mt-6 flex justify-end gap-2.5">
            <button type="button" id="blog-confirm-cancel" class="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#1F2937] hover:bg-slate-50">Cancel</button>
            <button type="button" id="blog-confirm-ok" class="rounded-xl px-4 py-2 text-xs font-extrabold text-white ${c.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#1F2937] hover:bg-[#0369A1]'}">${esc(c.confirmLabel || 'Confirm')}</button>
          </div>
        </div>
      </div>`;
  }

  function renderSetupNoticeIfMissing() {
    const st = state.dbStatus;
    const needsAttention = state.dbMissing || (st && (!st.configured || !st.migrationsReady || !st.connected));
    if (!needsAttention) return '';

    const checks = (st && st.envChecks) || {
      SUPABASE_URL: false,
      SUPABASE_SERVICE_ROLE_KEY: false,
      ADMIN_AUTH_SECRET: false,
    };
    const badge = (label, ok) =>
      `<span class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
        ok ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
      }">${ok ? '✓' : '✕'} <code>${esc(label)}</code></span>`;

    const missingTables = st && Array.isArray(st.missingTables) ? st.missingTables : [];

    return `
      <div class="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs leading-relaxed text-amber-950 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm font-extrabold">Supabase Database Setup &amp; Verification</p>
          <button type="button" id="blog-verify-db-btn" class="rounded-xl bg-[#1F2937] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0369A1]">
            Verify Connection
          </button>
        </div>
        ${st && st.connectionError ? `<p class="rounded-xl bg-white/80 px-3 py-2 font-bold text-red-700">${esc(st.connectionError)}</p>` : ''}
        <div class="flex flex-wrap gap-2">
          ${badge('SUPABASE_URL', checks.SUPABASE_URL)}
          ${badge('SUPABASE_SERVICE_ROLE_KEY', checks.SUPABASE_SERVICE_ROLE_KEY)}
          ${badge('ADMIN_AUTH_SECRET', checks.ADMIN_AUTH_SECRET)}
        </div>
        ${
          missingTables.length > 0
            ? `<p>Missing tables in Supabase: <code>${esc(missingTables.join(', '))}</code></p>`
            : ''
        }
        <ol class="list-decimal space-y-1 pl-5">
          <li>In <strong>Vercel → This Project's Settings → Environment Variables</strong>, set <code>SUPABASE_URL</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>, and <code>ADMIN_AUTH_SECRET</code> (then <strong>Redeploy</strong>).</li>
          <li>In <strong>Supabase → SQL Editor</strong>, run <code>supabase/migrations/001_blog_system.sql</code>, <code>002_brand_linking_settings.sql</code>, and <code>004_site_cms_content.sql</code>. (The 4 published articles auto-sync into Admin immediately once connected; they are already live publicly on <a href="/blog" target="_blank" class="font-bold underline">/blog</a>.)</li>
        </ol>
      </div>`;
  }

  function renderListView() {
    const s = state.stats;
    const statusBadge = (b) => {
      if (b.deleted_at) return '<span class="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-extrabold text-red-700">Deleted</span>';
      if (b.status === 'published') return '<span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">Published</span>';
      if (b.status === 'scheduled') return '<span class="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">Scheduled</span>';
      return '<span class="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-extrabold text-[#1F2937]">Draft</span>';
    };

    return `
      ${renderNoticeBanner()}
      ${renderSetupNoticeIfMissing()}

      <!-- Dashboard KPI Stats -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5563]">Total Blogs</p>
          <p id="stat-total-blogs" class="mt-1 text-2xl font-extrabold text-[#1F2937]">${s.total}</p>
        </div>
        <div class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">Published</p>
          <p id="stat-published-blogs" class="mt-1 text-2xl font-extrabold text-emerald-900">${s.published}</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
          <p class="text-[11px] font-extrabold uppercase tracking-wider text-[#4B5563]">Drafts</p>
          <p id="stat-draft-blogs" class="mt-1 text-2xl font-extrabold text-[#1F2937]">${s.draft}</p>
        </div>
        <div class="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <p class="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">Scheduled</p>
          <p id="stat-scheduled-blogs" class="mt-1 text-2xl font-extrabold text-amber-900">${s.scheduled}</p>
        </div>
        <div class="rounded-2xl border border-sky-200 bg-[#E0F2FE]/70 p-4 shadow-sm">
          <p class="text-[11px] font-extrabold uppercase tracking-wider text-[#0369A1]">Categories</p>
          <p id="stat-total-categories" class="mt-1 text-2xl font-extrabold text-[#1F2937]">${s.categories}</p>
        </div>
      </div>

      <!-- Toolbar & Filters -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-[#1F2937]">Blog Articles &amp; SEO Manager</h2>
            <p class="text-xs text-[#4B5563]">Create, schedule, preview, and publish articles directly to your live blog.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="blog-nav-categories" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
              Categories (${s.categories})
            </button>
            <button type="button" id="blog-nav-tags" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
              Tags (${state.tags.length})
            </button>
            <button type="button" id="blog-nav-brand-linking" class="rounded-xl border border-sky-200 bg-[#E0F2FE] px-3.5 py-2 text-xs font-bold text-[#0369A1] hover:bg-sky-200">
              Brand Linking
            </button>
            <button type="button" id="blog-new-btn" class="rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0369A1]">
              + New Blog Post
            </button>
          </div>
        </div>

        <div class="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <input id="blog-admin-search" type="search" value="${esc(state.searchQuery)}" placeholder="Search title, slug, author..." class="h-10 rounded-xl border border-slate-300 px-3 text-xs sm:col-span-2" />
          <select id="blog-filter-status" class="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold">
            <option value="all" ${state.filterStatus === 'all' ? 'selected' : ''}>All Active (${s.total})</option>
            <option value="published" ${state.filterStatus === 'published' ? 'selected' : ''}>Published (${s.published})</option>
            <option value="draft" ${state.filterStatus === 'draft' ? 'selected' : ''}>Drafts (${s.draft})</option>
            <option value="scheduled" ${state.filterStatus === 'scheduled' ? 'selected' : ''}>Scheduled (${s.scheduled})</option>
            <option value="trash" ${state.filterStatus === 'trash' ? 'selected' : ''}>Trash (${s.trash})</option>
          </select>
          <select id="blog-filter-cat" class="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold">
            <option value="">All Categories</option>
            ${state.categories.map((c) => `<option value="${esc(c.id)}" ${state.filterCategory === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        <!-- Articles List -->
        <div class="mt-5 space-y-3">
          ${
            state.blogs.length === 0
              ? `<div class="rounded-2xl border border-dashed border-sky-300 bg-[#F0F9FF] p-8 text-center">
                  <p class="text-sm font-extrabold text-[#1F2937]">No blog articles match the current view.</p>
                  <p class="mt-1 text-xs text-[#4B5563]">Click <strong>+ New Blog Post</strong> to publish your first article.</p>
                </div>`
              : state.blogs
                  .map(
                    (b) => `
                  <div class="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                    <div class="flex items-start gap-3.5 min-w-0">
                      ${
                        b.featured_image_url
                          ? `<img src="${esc(b.featured_image_url)}" alt="${esc(b.featured_image_alt || b.title)}" class="h-16 w-24 shrink-0 rounded-xl border border-slate-200 bg-white object-cover" />`
                          : `<div class="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-[#E0F2FE] text-[10px] font-extrabold text-[#0369A1]">NO IMAGE</div>`
                      }
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                          ${statusBadge(b)}
                          ${b.is_featured ? '<span class="rounded-full bg-[#FEF9C3] px-2 py-0.5 text-[10px] font-extrabold text-[#1F2937]">★ Featured</span>' : ''}
                          ${b.category ? `<span class="rounded-full bg-[#E0F2FE] px-2.5 py-0.5 text-[10px] font-bold text-[#0369A1]">${esc(b.category.name)}</span>` : ''}
                          ${b.no_index ? '<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Noindex</span>' : ''}
                        </div>
                        <h3 class="mt-1 truncate text-sm font-extrabold text-[#1F2937]">${esc(b.title)}</h3>
                        <p class="mt-0.5 truncate text-[11.5px] text-[#4B5563]">
                          <code>/blog/${esc(b.slug)}</code> · By ${esc(b.author_name || 'Team')} · ${formatShortDate(b.published_at || b.updated_at)}
                        </p>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                      ${
                        b.deleted_at
                          ? `
                            <button type="button" data-blog-restore="${esc(b.id)}" class="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">Restore</button>
                            <button type="button" data-blog-perm-del="${esc(b.id)}" data-title="${esc(b.title)}" class="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700">Delete Forever</button>
                          `
                          : `
                            <button type="button" data-blog-edit="${esc(b.id)}" class="rounded-xl bg-[#1F2937] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0369A1]">Edit</button>
                            <button type="button" data-blog-preview="${esc(b.id)}" class="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">Preview</button>
                            ${
                              b.status === 'published'
                                ? `<button type="button" data-blog-unpublish="${esc(b.id)}" class="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100">Unpublish</button>`
                                : `<button type="button" data-blog-publish="${esc(b.id)}" class="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">Publish</button>`
                            }
                            <button type="button" data-blog-dup="${esc(b.id)}" class="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#4B5563] hover:bg-slate-100">Duplicate</button>
                            <button type="button" data-blog-del="${esc(b.id)}" data-title="${esc(b.title)}" class="rounded-xl bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100">Delete</button>
                          `
                      }
                    </div>
                  </div>`
                  )
                  .join('')
          }
        </div>
      </div>`;
  }

  function renderEditorView() {
    const b = state.editorBlog;
    const otherArticles = state.blogs.filter((item) => item.id && item.id !== b.id && !item.deleted_at);

    return `
      ${renderNoticeBanner()}

      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div class="flex items-center gap-3">
            <button type="button" id="blog-back-list" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
              ← Back to Articles
            </button>
            <div>
              <h2 class="text-lg font-extrabold text-[#1F2937]">${b.id ? 'Edit Blog Article' : 'Create New Blog Article'}</h2>
              <p class="text-[11.5px] text-[#4B5563]">Status: <strong>${esc(b.status.toUpperCase())}</strong> ${b.updated_at ? `· Updated ${formatShortDate(b.updated_at)}` : ''}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="ed-preview-btn" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
              Save &amp; Preview
            </button>
            <button type="button" id="ed-save-draft-btn" class="rounded-xl border border-sky-200 bg-[#E0F2FE] px-3.5 py-2 text-xs font-extrabold text-[#0369A1] hover:bg-sky-200">
              Save as Draft
            </button>
            <button type="button" id="ed-publish-btn" class="rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0369A1]">
              ${b.status === 'published' ? 'Update Published' : b.status === 'scheduled' ? 'Save Schedule' : 'Publish Now'}
            </button>
          </div>
        </div>

        <!-- Core Article Metadata -->
        <div class="mt-5 space-y-4">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label for="ed-title" class="block text-xs font-bold text-[#1F2937]">Blog Title (H1) *</label>
              <input id="ed-title" type="text" value="${esc(b.title)}" placeholder="Enter compelling article headline" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label for="ed-slug" class="block text-xs font-bold text-[#1F2937]">URL Slug (/blog/<span id="ed-slug-preview">${esc(b.slug || 'article-slug')}</span>)</label>
              <input id="ed-slug" type="text" value="${esc(b.slug)}" placeholder="auto-generated-from-title" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 font-mono text-xs" />
            </div>
          </div>

          <div>
            <label for="ed-excerpt" class="block text-xs font-bold text-[#1F2937]">Short Description / Excerpt</label>
            <textarea id="ed-excerpt" rows="2" placeholder="Concise summary displayed on blog cards and quick intros..." class="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm">${esc(b.excerpt)}</textarea>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label for="ed-category" class="block text-xs font-bold text-[#1F2937]">Category</label>
              <select id="ed-category" class="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold">
                <option value="">Uncategorized</option>
                ${state.categories.map((c) => `<option value="${esc(c.id)}" ${b.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="ed-status" class="block text-xs font-bold text-[#1F2937]">Publication Status</label>
              <select id="ed-status" class="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold">
                <option value="draft" ${b.status === 'draft' ? 'selected' : ''}>Draft (Private)</option>
                <option value="published" ${b.status === 'published' ? 'selected' : ''}>Published (Live)</option>
                <option value="scheduled" ${b.status === 'scheduled' ? 'selected' : ''}>Scheduled</option>
              </select>
            </div>
            <div>
              <label for="ed-published-at" class="block text-xs font-bold text-[#1F2937]">Publish Date &amp; Time</label>
              <input id="ed-published-at" type="datetime-local" value="${esc(b.published_at)}" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
            </div>
            <div class="flex items-end pb-2">
              <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#1F2937]">
                <input id="ed-featured" type="checkbox" ${b.is_featured ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-[#0284C7]" />
                Featured Article
              </label>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label for="ed-author-name" class="block text-xs font-bold text-[#1F2937]">Author Name</label>
              <input id="ed-author-name" type="text" value="${esc(b.author_name)}" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label for="ed-author-role" class="block text-xs font-bold text-[#1F2937]">Author Profile / Designation</label>
              <input id="ed-author-role" type="text" value="${esc(b.author_designation)}" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label for="ed-tags" class="block text-xs font-bold text-[#1F2937]">Tags (comma separated)</label>
              <input id="ed-tags" type="text" value="${esc((b.tags || []).join(', '))}" placeholder="Kerala, SME, Delivery" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-sm" />
            </div>
          </div>
        </div>
      </div>

      <!-- Featured Image & Additional Images -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h3 class="text-base font-extrabold text-[#1F2937]">Featured Image &amp; Article Media</h3>
        <div class="grid grid-cols-1 gap-5 sm:grid-cols-12 items-center rounded-2xl border border-sky-200 bg-[#F0F9FF] p-4">
          <div class="sm:col-span-4">
            ${
              b.featured_image_url
                ? `<img id="ed-feat-preview" src="${esc(b.featured_image_url)}" alt="${esc(b.featured_image_alt || b.title)}" class="h-36 w-full rounded-xl border border-slate-200 bg-white object-cover" />`
                : `<div id="ed-feat-empty" class="flex h-36 w-full items-center justify-center rounded-xl border border-dashed border-sky-300 bg-white text-xs font-bold text-[#0369A1]">No featured image yet</div>`
            }
          </div>
          <div class="space-y-2.5 sm:col-span-8">
            <div class="flex flex-wrap items-center gap-2">
              <label class="cursor-pointer rounded-xl bg-[#1F2937] px-4 py-2 text-xs font-bold text-white hover:bg-[#0369A1]">
                Upload / Replace Image (WebP)
                <input id="ed-feat-upload" type="file" accept="image/*" class="hidden" />
              </label>
              ${b.featured_image_url ? '<button type="button" id="ed-feat-remove" class="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100">Remove</button>' : ''}
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input id="ed-feat-url" type="text" value="${esc(b.featured_image_url || '')}" placeholder="Image URL" class="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs" />
              <input id="ed-feat-alt" type="text" value="${esc(b.featured_image_alt || '')}" placeholder="Image ALT text (for SEO & accessibility)" class="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs" />
            </div>
          </div>
        </div>

        <!-- Additional Images -->
        <div>
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-[#1F2937]">Additional Article Images (${(b.additional_images || []).length})</span>
            <label class="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
              + Upload Additional Image
              <input id="ed-add-img-upload" type="file" multiple accept="image/*" class="hidden" />
            </label>
          </div>
          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            ${(b.additional_images || [])
              .map(
                (im, idx) => `
              <div class="rounded-xl border border-slate-200 p-2.5 space-y-2">
                <img src="${esc(im.url)}" alt="${esc(im.alt)}" class="h-28 w-full rounded-lg object-cover" />
                <input type="text" data-addimg-alt="${idx}" value="${esc(im.alt || '')}" placeholder="ALT text" class="h-8 w-full rounded-lg border border-slate-300 px-2 text-xs" />
                <input type="text" data-addimg-cap="${idx}" value="${esc(im.caption || '')}" placeholder="Caption (optional)" class="h-8 w-full rounded-lg border border-slate-300 px-2 text-xs" />
                <div class="flex gap-1.5">
                  <button type="button" data-addimg-insert="${idx}" class="flex-1 rounded-lg bg-[#E0F2FE] py-1 text-[11px] font-bold text-[#0369A1]">Insert in Body</button>
                  <button type="button" data-addimg-del="${idx}" class="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700">Delete</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <!-- Rich Text Article Editor -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3">
          <h3 class="text-base font-extrabold text-[#1F2937]">Main Article Content</h3>
          <button type="button" id="ed-toggle-source" class="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">
            ${state.sourceMode ? 'Switch to Visual Editor' : 'Switch to HTML Source'}
          </button>
        </div>

        <div id="rte-toolbar" class="${state.sourceMode ? 'hidden' : 'flex'} flex-wrap items-center gap-1.5 rounded-t-xl border border-slate-300 bg-slate-50 p-2">
          <button type="button" data-rte-block="h2" class="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold border border-slate-200 hover:bg-[#E0F2FE]">H2</button>
          <button type="button" data-rte-block="h3" class="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold border border-slate-200 hover:bg-[#E0F2FE]">H3</button>
          <button type="button" data-rte-block="p" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">P</button>
          <button type="button" data-rte-cmd="bold" class="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold border border-slate-200 hover:bg-[#E0F2FE]">B</button>
          <button type="button" data-rte-cmd="italic" class="rounded-lg bg-white px-2.5 py-1 text-xs italic font-bold border border-slate-200 hover:bg-[#E0F2FE]">I</button>
          <button type="button" data-rte-cmd="underline" class="rounded-lg bg-white px-2.5 py-1 text-xs underline font-bold border border-slate-200 hover:bg-[#E0F2FE]">U</button>
          <button type="button" data-rte-cmd="insertUnorderedList" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">• List</button>
          <button type="button" data-rte-cmd="insertOrderedList" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">1. List</button>
          <button type="button" data-rte-block="blockquote" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">Quote</button>
          <button type="button" id="rte-link-btn" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">Link</button>
          <button type="button" id="rte-table-btn" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">Table</button>
          <label class="cursor-pointer rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-[#E0F2FE]">
            Image
            <input id="rte-inline-img" type="file" accept="image/*" class="hidden" />
          </label>
          <button type="button" data-rte-cmd="removeFormat" class="rounded-lg bg-white px-2.5 py-1 text-xs font-bold border border-slate-200 hover:bg-red-50">Clear Format</button>
        </div>

        <div id="ed-visual-editor" contenteditable="true" class="${state.sourceMode ? 'hidden' : ''} min-h-[320px] rounded-b-xl border border-t-0 border-slate-300 bg-white p-4 text-sm leading-relaxed focus:outline-none [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-extrabold [&_h3]:mt-3 [&_h3]:text-lg [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-sky-50 [&_th]:p-2 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_blockquote]:border-l-4 [&_blockquote]:border-sky-500 [&_blockquote]:pl-3 [&_a]:text-sky-700 [&_a]:underline">${b.content_html || '<p></p>'}</div>
        <textarea id="ed-source-editor" rows="14" class="${state.sourceMode ? '' : 'hidden'} w-full rounded-xl border border-slate-300 bg-slate-900 p-4 font-mono text-xs text-slate-100">${esc(b.content_html || '')}</textarea>
      </div>

      <!-- Key Takeaways, FAQs & Related Articles -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-6">
        <div>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-extrabold text-[#1F2937]">Key Takeaways / Quick Summary</h3>
            <button type="button" id="ed-add-takeaway" class="rounded-xl bg-[#1F2937] px-3 py-1.5 text-xs font-bold text-white">+ Add Point</button>
          </div>
          <div class="mt-3 space-y-2">
            ${(b.key_takeaways || [])
              .map(
                (pt, i) => `
              <div class="flex gap-2">
                <input type="text" data-tk-idx="${i}" value="${esc(pt)}" placeholder="Clear, factual summary takeaway..." class="h-9 flex-1 rounded-xl border border-slate-300 px-3 text-xs" />
                <button type="button" data-tk-del="${i}" class="rounded-xl bg-red-50 px-3 text-xs font-bold text-red-700">Remove</button>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="border-t border-slate-200 pt-5">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-base font-extrabold text-[#1F2937]">Article FAQs &amp; FAQ Schema</h3>
              <p class="text-[11.5px] text-[#4B5563]">FAQPage structured data is automatically emitted when visible Q&amp;A items exist.</p>
            </div>
            <button type="button" id="ed-add-faq" class="rounded-xl bg-[#1F2937] px-3 py-1.5 text-xs font-bold text-white">+ Add FAQ</button>
          </div>
          <div class="mt-3 space-y-3">
            ${(b.faqs || [])
              .map(
                (f, i) => `
              <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div class="flex justify-between">
                  <span class="text-xs font-extrabold text-[#0369A1]">FAQ #${i + 1}</span>
                  <button type="button" data-ed-faq-del="${i}" class="text-xs font-bold text-red-600">Remove</button>
                </div>
                <input type="text" data-ed-faq-q="${i}" value="${esc(f.question)}" placeholder="Question" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold" />
                <textarea rows="2" data-ed-faq-a="${i}" placeholder="Answer" class="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs">${esc(f.answer)}</textarea>
              </div>`
              )
              .join('')}
          </div>
        </div>

        ${
          otherArticles.length > 0
            ? `<div class="border-t border-slate-200 pt-5">
                <h3 class="text-sm font-extrabold text-[#1F2937]">Related Articles Selection</h3>
                <div class="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  ${otherArticles
                    .map(
                      (oa) => `
                    <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#1F2937]">
                      <input type="checkbox" data-rel-id="${esc(oa.id)}" ${(b.related_blog_ids || []).includes(oa.id) ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300" />
                      <span class="truncate">${esc(oa.title)}</span>
                    </label>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>

      <!-- Full SEO, OG, Twitter & Schema Panel -->
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-extrabold text-[#1F2937]">SEO, Open Graph, Twitter &amp; Structured Data</h3>
            <p class="text-[11.5px] text-[#4B5563]">Customize every search &amp; social metadata field independently.</p>
          </div>
          <label class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#1F2937]">
            <input id="ed-noindex" type="checkbox" ${b.no_index ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300" />
            Noindex (exclude from Google &amp; sitemap)
          </label>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label for="ed-seo-title" class="flex justify-between text-xs font-bold text-[#1F2937]">
              <span>SEO Title</span>
              <span id="ed-seo-title-cnt" class="text-[#4B5563]">${(b.seo_title || '').length}/60</span>
            </label>
            <input id="ed-seo-title" type="text" value="${esc(b.seo_title)}" placeholder="Defaults to Blog Title" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
          </div>
          <div>
            <label for="ed-focus-kw" class="block text-xs font-bold text-[#1F2937]">Focus Keyword</label>
            <input id="ed-focus-kw" type="text" value="${esc(b.focus_keyword)}" placeholder="e.g. rural entrepreneurship malappuram" class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
          </div>
        </div>

        <div>
          <label for="ed-meta-desc" class="flex justify-between text-xs font-bold text-[#1F2937]">
            <span>Meta Description</span>
            <span id="ed-meta-desc-cnt" class="text-[#4B5563]">${(b.meta_description || '').length}/160</span>
          </label>
          <textarea id="ed-meta-desc" rows="2" placeholder="Clear search snippet description (140-160 chars)" class="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-xs">${esc(b.meta_description)}</textarea>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label for="ed-canonical" class="block text-xs font-bold text-[#1F2937]">Canonical URL (optional override)</label>
            <input id="ed-canonical" type="url" value="${esc(b.canonical_url)}" placeholder="https://efazon-e.vercel.app/blog/..." class="mt-1 h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
          </div>
          <div>
            <label for="ed-schema-type" class="block text-xs font-bold text-[#1F2937]">Article Schema Type</label>
            <select id="ed-schema-type" class="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold">
              <option value="BlogPosting" ${b.schema_type === 'BlogPosting' ? 'selected' : ''}>BlogPosting (Recommended)</option>
              <option value="Article" ${b.schema_type === 'Article' ? 'selected' : ''}>Article</option>
              <option value="NewsArticle" ${b.schema_type === 'NewsArticle' ? 'selected' : ''}>NewsArticle</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div class="space-y-2.5">
            <p class="text-xs font-extrabold text-[#0369A1]">Open Graph (WhatsApp / LinkedIn / Facebook)</p>
            <input id="ed-og-title" type="text" value="${esc(b.og_title)}" placeholder="OG Title (optional)" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs" />
            <textarea id="ed-og-desc" rows="2" placeholder="OG Description (optional)" class="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs">${esc(b.og_description)}</textarea>
            <input id="ed-og-img" type="text" value="${esc(b.og_image)}" placeholder="OG Image URL (defaults to Featured Image)" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs" />
          </div>
          <div class="space-y-2.5">
            <p class="text-xs font-extrabold text-[#0369A1]">Twitter / X Card</p>
            <input id="ed-tw-title" type="text" value="${esc(b.twitter_title)}" placeholder="Twitter Title (optional)" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs" />
            <textarea id="ed-tw-desc" rows="2" placeholder="Twitter Description (optional)" class="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs">${esc(b.twitter_description)}</textarea>
            <input id="ed-tw-img" type="text" value="${esc(b.twitter_image)}" placeholder="Twitter Image URL (defaults to OG/Featured)" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs" />
          </div>
        </div>

        <div>
          <label for="ed-custom-schema" class="block text-xs font-bold text-[#1F2937]">Custom Schema JSON Override (optional valid JSON object)</label>
          <textarea id="ed-custom-schema" rows="3" placeholder='{"wordCount": 850}' class="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs">${esc(b.custom_schema_json)}</textarea>
        </div>
      </div>`;
  }

  function renderCategoriesView() {
    return `
      ${renderNoticeBanner()}
      ${renderSetupNoticeIfMissing()}
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div class="flex items-center gap-3">
            <button type="button" id="cat-back-list" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">← Back to Articles</button>
            <h2 class="text-lg font-extrabold text-[#1F2937]">Blog Category Management</h2>
          </div>
        </div>

        <!-- Add Category Form -->
        <form id="cat-create-form" class="grid grid-cols-1 gap-3 rounded-2xl border border-sky-200 bg-[#F0F9FF] p-4 sm:grid-cols-2">
          <input id="cat-new-id" type="hidden" value="" />
          <div>
            <label class="block text-xs font-bold text-[#1F2937]">Category Name *</label>
            <input id="cat-name-inp" type="text" required placeholder="e.g. Rural Economy" class="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-bold text-[#1F2937]">Category Slug *</label>
            <input id="cat-slug-inp" type="text" required placeholder="rural-economy" class="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-xs font-bold text-[#1F2937]">Description</label>
            <textarea id="cat-desc-inp" rows="2" placeholder="Category description for SEO & visitors..." class="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs"></textarea>
          </div>
          <div class="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <label class="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#1F2937] hover:bg-slate-50">
                Upload Category Image
                <input id="cat-img-upload" type="file" accept="image/*" class="hidden" />
              </label>
              <input id="cat-img-url" type="text" placeholder="Image URL (optional)" class="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs" />
            </div>
            <div class="flex gap-2">
              <button type="button" id="cat-cancel-edit" class="hidden rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#4B5563]">Cancel Edit</button>
              <button type="submit" id="cat-submit-btn" class="rounded-xl bg-[#0284C7] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#0369A1]">Add Category</button>
            </div>
          </div>
        </form>

        <!-- Category List -->
        <div class="space-y-2.5">
          ${
            state.categories.length === 0
              ? '<p class="text-xs text-[#4B5563]">No categories created yet.</p>'
              : state.categories
                  .map(
                    (c) => `
                  <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div class="flex items-center gap-3 min-w-0">
                      ${c.image_url ? `<img src="${esc(c.image_url)}" alt="${esc(c.image_alt || c.name)}" class="h-11 w-14 rounded-lg object-cover border border-slate-200" />` : ''}
                      <div>
                        <p class="text-sm font-extrabold text-[#1F2937]">${esc(c.name)} <span class="ml-1.5 rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[10px] font-extrabold text-[#0369A1]">${c.article_count || 0} posts</span></p>
                        <p class="text-[11px] text-[#4B5563]"><code>/blog?category=${esc(c.slug)}</code> ${c.description ? `· ${esc(c.description)}` : ''}</p>
                      </div>
                    </div>
                    <div class="flex gap-2">
                      <button type="button" data-cat-edit="${esc(c.id)}" class="rounded-lg bg-[#1F2937] px-3 py-1.5 text-xs font-bold text-white">Edit</button>
                      <button type="button" data-cat-del="${esc(c.id)}" data-name="${esc(c.name)}" class="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100">Delete</button>
                    </div>
                  </div>`
                  )
                  .join('')
          }
        </div>
      </div>`;
  }

  function renderTagsView() {
    return `
      ${renderNoticeBanner()}
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div class="flex items-center gap-3">
            <button type="button" id="tag-back-list" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">← Back to Articles</button>
            <h2 class="text-lg font-extrabold text-[#1F2937]">Blog Tags Management</h2>
          </div>
        </div>
        <form id="tag-create-form" class="flex flex-wrap gap-2">
          <input id="tag-name-inp" type="text" required placeholder="New tag name (e.g. Women Entrepreneurs)" class="h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm" />
          <button type="submit" class="rounded-xl bg-[#0284C7] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#0369A1]">+ Add Tag</button>
        </form>
        <div class="flex flex-wrap gap-2.5">
          ${state.tags
            .map(
              (t) => `
            <span class="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-[#E0F2FE]/70 px-3.5 py-1.5 text-xs font-bold text-[#1F2937]">
              #${esc(t.name)} <span class="text-[#0369A1]">(${t.article_count || 0})</span>
              <button type="button" data-tag-del="${esc(t.id)}" data-name="${esc(t.name)}" class="rounded-full px-1 text-red-600 hover:bg-red-100">✕</button>
            </span>`
            )
            .join('')}
        </div>
      </div>`;
  }

  function renderBrandSettingsView() {
    const bs = state.brandSettings || { enabled: true, keywords: [] };
    return `
      ${renderNoticeBanner()}
      ${renderSetupNoticeIfMissing()}
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div class="flex items-center gap-3">
            <button type="button" id="bl-back-list" class="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#1F2937] hover:bg-[#E0F2FE]">← Back to Articles</button>
            <div>
              <h2 class="text-lg font-extrabold text-[#1F2937]">Dynamic Brand Homepage Linking</h2>
              <p class="text-xs text-[#4B5563]">Links the first approved EFAZONE keyword in each article to the active current domain homepage automatically.</p>
            </div>
          </div>
          <button type="button" id="bl-save-btn" class="rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0369A1]">
            Save Linking Settings
          </button>
        </div>

        <div class="rounded-2xl border border-sky-200 bg-[#F0F9FF] p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-sm font-extrabold text-[#1F2937]">Enable Automatic Brand Keyword Linking</p>
            <p class="mt-0.5 text-xs text-[#4B5563]">
              Destination is resolved dynamically per request using the visitor&#39;s active website origin (domain-extension independent; stored articles stay unchanged).
            </p>
          </div>
          <label class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-[#1F2937]">
            <input id="bl-enabled-chk" type="checkbox" ${bs.enabled ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-[#0284C7]" />
            <span>${bs.enabled ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>

        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-extrabold text-[#1F2937]">Approved Brand Keywords (${(bs.keywords || []).length})</h3>
          </div>

          <form id="bl-add-kw-form" class="flex flex-wrap gap-2">
            <input id="bl-new-kw-inp" type="text" required placeholder="Add brand keyword (e.g. EFAZONE Care)" class="h-10 flex-1 rounded-xl border border-slate-300 px-3 text-sm" />
            <button type="submit" class="rounded-xl bg-[#1F2937] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0369A1]">+ Add Keyword</button>
          </form>

          <div class="space-y-2">
            ${(bs.keywords || []).map((kw, idx) => `
              <div class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <input type="text" data-bl-kw="${idx}" value="${esc(kw)}" class="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-[#1F2937]" />
                <button type="button" data-bl-del="${idx}" class="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100">Remove</button>
              </div>`).join('')}
          </div>
        </div>
      </div>`;
  }

  function syncEditorFieldsToState() {
    const b = state.editorBlog;
    if (!b) return;
    const val = (id) => document.getElementById(id)?.value ?? '';
    b.title = val('ed-title');
    b.slug = val('ed-slug');
    b.excerpt = val('ed-excerpt');
    b.category_id = val('ed-category');
    b.status = val('ed-status') || 'draft';
    b.published_at = val('ed-published-at');
    b.is_featured = Boolean(document.getElementById('ed-featured')?.checked);
    b.author_name = val('ed-author-name');
    b.author_designation = val('ed-author-role');
    b.tags = val('ed-tags').split(',').map((t) => t.trim()).filter(Boolean);
    b.featured_image_url = val('ed-feat-url').trim();
    b.featured_image_alt = val('ed-feat-alt').trim();

    if (state.sourceMode) {
      b.content_html = val('ed-source-editor');
    } else {
      const vis = document.getElementById('ed-visual-editor');
      if (vis) b.content_html = vis.innerHTML;
    }

    b.seo_title = val('ed-seo-title');
    b.focus_keyword = val('ed-focus-kw');
    b.meta_description = val('ed-meta-desc');
    b.canonical_url = val('ed-canonical');
    b.schema_type = val('ed-schema-type') || 'BlogPosting';
    b.og_title = val('ed-og-title');
    b.og_description = val('ed-og-desc');
    b.og_image = val('ed-og-img');
    b.twitter_title = val('ed-tw-title');
    b.twitter_description = val('ed-tw-desc');
    b.twitter_image = val('ed-tw-img');
    b.custom_schema_json = val('ed-custom-schema');
    b.no_index = Boolean(document.getElementById('ed-noindex')?.checked);

    const relChecks = document.querySelectorAll('[data-rel-id]');
    b.related_blog_ids = Array.from(relChecks).filter((c) => c.checked).map((c) => c.dataset.relId);
  }

  async function saveEditorBlog(root, helpers, { overrideStatus = null, openPreview = false } = {}) {
    syncEditorFieldsToState();
    const b = state.editorBlog;
    if (!b.title || b.title.trim().length < 3) {
      setNotice('error', 'Please enter a Blog Title (at least 3 characters).');
      renderView(root, helpers);
      return;
    }

    const finalStatus = overrideStatus || b.status || 'draft';
    if (finalStatus === 'scheduled' && !b.published_at) {
      setNotice('error', 'Please select a Publish Date & Time before scheduling.');
      renderView(root, helpers);
      return;
    }

    const payload = {
      title: b.title.trim(),
      slug: b.slug ? slugify(b.slug) : slugify(b.title),
      excerpt: b.excerpt,
      content_html: b.content_html,
      featured_image_url: b.featured_image_url || null,
      featured_image_alt: b.featured_image_alt,
      additional_images: b.additional_images,
      category_id: b.category_id || null,
      author_name: b.author_name,
      author_designation: b.author_designation,
      status: finalStatus,
      is_featured: b.is_featured,
      published_at: b.published_at ? new Date(b.published_at).toISOString() : finalStatus === 'published' ? new Date().toISOString() : null,
      related_blog_ids: b.related_blog_ids,
      key_takeaways: b.key_takeaways,
      tags: b.tags,
      faqs: b.faqs,
      seo_title: b.seo_title,
      meta_description: b.meta_description,
      focus_keyword: b.focus_keyword,
      canonical_url: b.canonical_url,
      og_title: b.og_title,
      og_description: b.og_description,
      og_image: b.og_image,
      twitter_title: b.twitter_title,
      twitter_description: b.twitter_description,
      twitter_image: b.twitter_image,
      schema_type: b.schema_type,
      custom_schema_json: b.custom_schema_json,
      no_index: b.no_index,
    };

    try {
      const res = b.id
        ? await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(b.id)}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await apiFetch('/api/admin/blogs', { method: 'POST', body: JSON.stringify(payload) });

      state.editorBlog = mapBlogToEditorState(res.blog);
      helpers.setStatus('Blog saved to database', true);
      setNotice('success', `Saved "${res.blog.title}" (${res.blog.status})`);
      await refreshDashboardData();
      renderView(root, helpers);

      if (openPreview && res.previewUrl) {
        window.open(res.previewUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setNotice('error', err.message);
      renderView(root, helpers);
    }
  }

  function bindEvents(root, helpers) {
    document.getElementById('blog-dismiss-notice')?.addEventListener('click', () => {
      state.notice = null;
      renderView(root, helpers);
    });

    document.getElementById('blog-verify-db-btn')?.addEventListener('click', async () => {
      await refreshDashboardData();
      if (state.dbStatus && state.dbStatus.connected && state.dbStatus.migrationsReady) {
        setNotice('success', 'Supabase database connection and tables verified cleanly.');
      }
      renderView(root, helpers);
    });

    if (state.confirmDialog) {
      document.getElementById('blog-confirm-cancel')?.addEventListener('click', () => {
        state.confirmDialog = null;
        renderView(root, helpers);
      });
      document.getElementById('blog-confirm-ok')?.addEventListener('click', async () => {
        const fn = state.confirmDialog.onConfirm;
        state.confirmDialog = null;
        if (fn) await fn();
      });
    }

    if (state.view === 'list') {
      document.getElementById('blog-new-btn')?.addEventListener('click', () => {
        state.editorBlog = emptyBlog();
        state.slugTouched = false;
        state.sourceMode = false;
        state.notice = null;
        state.view = 'editor';
        renderView(root, helpers);
      });

      document.getElementById('blog-nav-categories')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'categories';
        await refreshDashboardData();
        renderView(root, helpers);
      });

      document.getElementById('blog-nav-tags')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'tags';
        await refreshDashboardData();
        renderView(root, helpers);
      });

      document.getElementById('blog-nav-brand-linking')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'brandSettings';
        try {
          const res = await apiFetch('/api/admin/blog-settings');
          if (res.brandAutoLink) state.brandSettings = res.brandAutoLink;
        } catch (err) {
          if (err.code === 'DATABASE_NOT_CONFIGURED') state.dbMissing = true;
          setNotice('error', err.message);
        }
        renderView(root, helpers);
      });

      const searchInp = document.getElementById('blog-admin-search');
      let searchTimer = null;
      searchInp?.addEventListener('input', () => {
        state.searchQuery = searchInp.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(async () => {
          await refreshDashboardData();
          renderView(root, helpers);
        }, 220);
      });

      document.getElementById('blog-filter-status')?.addEventListener('change', async (e) => {
        state.filterStatus = e.target.value;
        await refreshDashboardData();
        renderView(root, helpers);
      });

      document.getElementById('blog-filter-cat')?.addEventListener('change', async (e) => {
        state.filterCategory = e.target.value;
        await refreshDashboardData();
        renderView(root, helpers);
      });

      root.querySelectorAll('[data-blog-edit]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            const res = await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogEdit)}`);
            state.editorBlog = mapBlogToEditorState(res.blog);
            state.slugTouched = true;
            state.sourceMode = false;
            state.notice = null;
            state.view = 'editor';
            renderView(root, helpers);
          } catch (err) {
            setNotice('error', err.message);
            renderView(root, helpers);
          }
        })
      );

      root.querySelectorAll('[data-blog-preview]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            const res = await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogPreview)}`);
            if (res.previewUrl) window.open(res.previewUrl, '_blank', 'noopener,noreferrer');
          } catch (err) {
            setNotice('error', err.message);
            renderView(root, helpers);
          }
        })
      );

      root.querySelectorAll('[data-blog-publish]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogPublish)}`, {
              method: 'PUT',
              body: JSON.stringify({ status: 'published' }),
            });
            setNotice('success', 'Article published live.');
            await refreshDashboardData();
            renderView(root, helpers);
          } catch (err) {
            setNotice('error', err.message);
            renderView(root, helpers);
          }
        })
      );

      root.querySelectorAll('[data-blog-unpublish]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogUnpublish)}`, {
              method: 'PUT',
              body: JSON.stringify({ status: 'draft' }),
            });
            setNotice('info', 'Article unpublished and moved to Drafts.');
            await refreshDashboardData();
            renderView(root, helpers);
          } catch (err) {
            setNotice('error', err.message);
            renderView(root, helpers);
          }
        })
      );

      root.querySelectorAll('[data-blog-dup]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            await apiFetch('/api/admin/blogs', {
              method: 'POST',
              body: JSON.stringify({ action: 'duplicate', id: btn.dataset.blogDup }),
            });
            setNotice('success', 'Article duplicated as Draft.');
            await refreshDashboardData();
            renderView(root, helpers);
          } catch (err) {
            setNotice('error', err.message);
            renderView(root, helpers);
          }
        })
      );

      root.querySelectorAll('[data-blog-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          state.confirmDialog = {
            title: 'Move Article to Trash?',
            body: `"${btn.dataset.title}" will be unpublished immediately and moved to Trash. You can restore it later.`,
            confirmLabel: 'Move to Trash',
            danger: true,
            onConfirm: async () => {
              await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogDel)}`, { method: 'DELETE' });
              setNotice('info', 'Article moved to Trash.');
              await refreshDashboardData();
              renderView(root, helpers);
            },
          };
          renderView(root, helpers);
        })
      );

      root.querySelectorAll('[data-blog-restore]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogRestore)}`, {
            method: 'PATCH',
            body: JSON.stringify({ action: 'restore' }),
          });
          setNotice('success', 'Article restored.');
          await refreshDashboardData();
          renderView(root, helpers);
        })
      );

      root.querySelectorAll('[data-blog-perm-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          state.confirmDialog = {
            title: 'Permanently Delete Article?',
            body: `"${btn.dataset.title}" will be deleted forever from the database. This cannot be undone.`,
            confirmLabel: 'Delete Permanently',
            danger: true,
            onConfirm: async () => {
              await apiFetch(`/api/admin/blogs?id=${encodeURIComponent(btn.dataset.blogPermDel)}&permanent=1`, {
                method: 'DELETE',
              });
              setNotice('info', 'Article permanently deleted.');
              await refreshDashboardData();
              renderView(root, helpers);
            },
          };
          renderView(root, helpers);
        })
      );
    } else if (state.view === 'editor') {
      document.getElementById('blog-back-list')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'list';
        await refreshDashboardData();
        renderView(root, helpers);
      });

      const titleInp = document.getElementById('ed-title');
      const slugInp = document.getElementById('ed-slug');
      const slugPrev = document.getElementById('ed-slug-preview');

      titleInp?.addEventListener('input', () => {
        if (!state.slugTouched) {
          const s = slugify(titleInp.value);
          slugInp.value = s;
          if (slugPrev) slugPrev.textContent = s || 'article-slug';
        }
      });
      slugInp?.addEventListener('input', () => {
        state.slugTouched = Boolean(slugInp.value.trim());
        if (slugPrev) slugPrev.textContent = slugify(slugInp.value) || 'article-slug';
      });

      document.getElementById('ed-seo-title')?.addEventListener('input', (e) => {
        const cnt = document.getElementById('ed-seo-title-cnt');
        if (cnt) cnt.textContent = `${e.target.value.length}/60`;
      });
      document.getElementById('ed-meta-desc')?.addEventListener('input', (e) => {
        const cnt = document.getElementById('ed-meta-desc-cnt');
        if (cnt) cnt.textContent = `${e.target.value.length}/160`;
      });

      // Rich Text Toolbar
      const visualEl = document.getElementById('ed-visual-editor');
      root.querySelectorAll('[data-rte-cmd]').forEach((btn) =>
        btn.addEventListener('click', () => {
          visualEl?.focus();
          document.execCommand(btn.dataset.rteCmd, false, null);
        })
      );
      root.querySelectorAll('[data-rte-block]').forEach((btn) =>
        btn.addEventListener('click', () => {
          visualEl?.focus();
          document.execCommand('formatBlock', false, btn.dataset.rteBlock);
        })
      );
      document.getElementById('rte-link-btn')?.addEventListener('click', () => {
        const url = prompt('Enter link URL (https://... or /...):');
        if (!url) return;
        visualEl?.focus();
        document.execCommand('createLink', false, url);
      });
      document.getElementById('rte-table-btn')?.addEventListener('click', () => {
        const rows = Math.min(10, Math.max(1, parseInt(prompt('Number of body rows?', '3') || '3', 10) || 3));
        const cols = Math.min(6, Math.max(1, parseInt(prompt('Number of columns?', '3') || '3', 10) || 3));
        const ths = Array.from({ length: cols }, (_, c) => `<th>Header ${c + 1}</th>`).join('');
        const trs = Array.from({ length: rows }, () => `<tr>${Array.from({ length: cols }, () => '<td>Cell</td>').join('')}</tr>`).join('');
        visualEl?.focus();
        document.execCommand('insertHTML', false, `<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table><p></p>`);
      });
      document.getElementById('rte-inline-img')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const url = await uploadImageFileToServer(f, helpers);
          const alt = prompt('Enter Image ALT text:', f.name.replace(/\.[^.]+$/, '')) || '';
          visualEl?.focus();
          document.execCommand('insertHTML', false, `<figure><img src="${esc(url)}" alt="${esc(alt)}" /><figcaption>${esc(alt)}</figcaption></figure><p></p>`);
        } catch (err) {
          setNotice('error', err.message);
          renderView(root, helpers);
        }
      });

      document.getElementById('ed-toggle-source')?.addEventListener('click', () => {
        syncEditorFieldsToState();
        state.sourceMode = !state.sourceMode;
        renderView(root, helpers);
      });

      // Featured Image Upload
      document.getElementById('ed-feat-upload')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          syncEditorFieldsToState();
          const url = await uploadImageFileToServer(f, helpers);
          state.editorBlog.featured_image_url = url;
          if (!state.editorBlog.featured_image_alt) {
            state.editorBlog.featured_image_alt = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
          }
          renderView(root, helpers);
        } catch (err) {
          setNotice('error', err.message);
          renderView(root, helpers);
        }
      });
      document.getElementById('ed-feat-remove')?.addEventListener('click', () => {
        syncEditorFieldsToState();
        state.editorBlog.featured_image_url = '';
        renderView(root, helpers);
      });

      // Additional Images
      document.getElementById('ed-add-img-upload')?.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        syncEditorFieldsToState();
        for (const f of files) {
          try {
            const url = await uploadImageFileToServer(f, helpers);
            state.editorBlog.additional_images.push({
              url,
              alt: f.name.replace(/\.[^.]+$/, ''),
              caption: '',
            });
          } catch (err) {
            setNotice('error', err.message);
          }
        }
        renderView(root, helpers);
      });
      root.querySelectorAll('[data-addimg-alt]').forEach((el) =>
        el.addEventListener('input', () => {
          state.editorBlog.additional_images[+el.dataset.addimgAlt].alt = el.value;
        })
      );
      root.querySelectorAll('[data-addimg-cap]').forEach((el) =>
        el.addEventListener('input', () => {
          state.editorBlog.additional_images[+el.dataset.addimgCap].caption = el.value;
        })
      );
      root.querySelectorAll('[data-addimg-insert]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const im = state.editorBlog.additional_images[+btn.dataset.addimgInsert];
          if (!im || !visualEl) return;
          visualEl.focus();
          document.execCommand('insertHTML', false, `<figure><img src="${esc(im.url)}" alt="${esc(im.alt)}" />${im.caption ? `<figcaption>${esc(im.caption)}</figcaption>` : ''}</figure><p></p>`);
        })
      );
      root.querySelectorAll('[data-addimg-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          syncEditorFieldsToState();
          state.editorBlog.additional_images.splice(+btn.dataset.addimgDel, 1);
          renderView(root, helpers);
        })
      );

      // Key Takeaways & FAQs
      document.getElementById('ed-add-takeaway')?.addEventListener('click', () => {
        syncEditorFieldsToState();
        state.editorBlog.key_takeaways.push('');
        renderView(root, helpers);
      });
      root.querySelectorAll('[data-tk-idx]').forEach((el) =>
        el.addEventListener('input', () => {
          state.editorBlog.key_takeaways[+el.dataset.tkIdx] = el.value;
        })
      );
      root.querySelectorAll('[data-tk-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          syncEditorFieldsToState();
          state.editorBlog.key_takeaways.splice(+btn.dataset.tkDel, 1);
          renderView(root, helpers);
        })
      );

      document.getElementById('ed-add-faq')?.addEventListener('click', () => {
        syncEditorFieldsToState();
        state.editorBlog.faqs.push({ question: '', answer: '' });
        renderView(root, helpers);
      });
      root.querySelectorAll('[data-ed-faq-q]').forEach((el) =>
        el.addEventListener('input', () => {
          state.editorBlog.faqs[+el.dataset.edFaqQ].question = el.value;
        })
      );
      root.querySelectorAll('[data-ed-faq-a]').forEach((el) =>
        el.addEventListener('input', () => {
          state.editorBlog.faqs[+el.dataset.edFaqA].answer = el.value;
        })
      );
      root.querySelectorAll('[data-ed-faq-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          syncEditorFieldsToState();
          state.editorBlog.faqs.splice(+btn.dataset.edFaqDel, 1);
          renderView(root, helpers);
        })
      );

      // Save / Publish / Preview
      document.getElementById('ed-save-draft-btn')?.addEventListener('click', () => saveEditorBlog(root, helpers, { overrideStatus: 'draft' }));
      document.getElementById('ed-publish-btn')?.addEventListener('click', () => {
        const selStatus = document.getElementById('ed-status')?.value || 'draft';
        saveEditorBlog(root, helpers, { overrideStatus: selStatus === 'scheduled' ? 'scheduled' : 'published' });
      });
      document.getElementById('ed-preview-btn')?.addEventListener('click', () => saveEditorBlog(root, helpers, { openPreview: true }));
    } else if (state.view === 'categories') {
      document.getElementById('cat-back-list')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'list';
        await refreshDashboardData();
        renderView(root, helpers);
      });

      const catNameInp = document.getElementById('cat-name-inp');
      const catSlugInp = document.getElementById('cat-slug-inp');
      let catSlugTouched = false;
      catNameInp?.addEventListener('input', () => {
        if (!catSlugTouched && !document.getElementById('cat-new-id').value) {
          catSlugInp.value = slugify(catNameInp.value);
        }
      });
      catSlugInp?.addEventListener('input', () => {
        catSlugTouched = Boolean(catSlugInp.value.trim());
      });

      document.getElementById('cat-img-upload')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const url = await uploadImageFileToServer(f, helpers);
          document.getElementById('cat-img-url').value = url;
        } catch (err) {
          setNotice('error', err.message);
          renderView(root, helpers);
        }
      });

      document.getElementById('cat-create-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const editId = document.getElementById('cat-new-id').value;
        const payload = {
          name: document.getElementById('cat-name-inp').value.trim(),
          slug: document.getElementById('cat-slug-inp').value.trim(),
          description: document.getElementById('cat-desc-inp').value.trim(),
          image_url: document.getElementById('cat-img-url').value.trim() || null,
        };
        try {
          if (editId) {
            await apiFetch(`/api/admin/categories?id=${encodeURIComponent(editId)}`, { method: 'PUT', body: JSON.stringify(payload) });
            setNotice('success', 'Category updated.');
          } else {
            await apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify(payload) });
            setNotice('success', 'Category created.');
          }
          await refreshDashboardData();
          renderView(root, helpers);
        } catch (err) {
          setNotice('error', err.message);
          renderView(root, helpers);
        }
      });

      root.querySelectorAll('[data-cat-edit]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const c = state.categories.find((item) => item.id === btn.dataset.catEdit);
          if (!c) return;
          document.getElementById('cat-new-id').value = c.id;
          document.getElementById('cat-name-inp').value = c.name;
          document.getElementById('cat-slug-inp').value = c.slug;
          document.getElementById('cat-desc-inp').value = c.description || '';
          document.getElementById('cat-img-url').value = c.image_url || '';
          document.getElementById('cat-submit-btn').textContent = 'Update Category';
          document.getElementById('cat-cancel-edit').classList.remove('hidden');
        })
      );

      document.getElementById('cat-cancel-edit')?.addEventListener('click', () => renderView(root, helpers));

      root.querySelectorAll('[data-cat-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          state.confirmDialog = {
            title: 'Delete Category?',
            body: `Delete category "${btn.dataset.name}"? Deletion is blocked if articles are still assigned to it.`,
            confirmLabel: 'Delete Category',
            danger: true,
            onConfirm: async () => {
              try {
                await apiFetch(`/api/admin/categories?id=${encodeURIComponent(btn.dataset.catDel)}`, { method: 'DELETE' });
                setNotice('info', 'Category deleted.');
                await refreshDashboardData();
              } catch (err) {
                setNotice('error', err.message);
              }
              renderView(root, helpers);
            },
          };
          renderView(root, helpers);
        })
      );
    } else if (state.view === 'tags') {
      document.getElementById('tag-back-list')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'list';
        await refreshDashboardData();
        renderView(root, helpers);
      });
      document.getElementById('tag-create-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('tag-name-inp').value.trim();
        if (!name) return;
        try {
          await apiFetch('/api/admin/tags', { method: 'POST', body: JSON.stringify({ name }) });
          setNotice('success', `Tag "${name}" created.`);
          await refreshDashboardData();
        } catch (err) {
          setNotice('error', err.message);
        }
        renderView(root, helpers);
      });
      root.querySelectorAll('[data-tag-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            await apiFetch(`/api/admin/tags?id=${encodeURIComponent(btn.dataset.tagDel)}`, { method: 'DELETE' });
            setNotice('info', `Deleted tag "${btn.dataset.name}".`);
            await refreshDashboardData();
          } catch (err) {
            setNotice('error', err.message);
          }
          renderView(root, helpers);
        })
      );
    } else if (state.view === 'brandSettings') {
      document.getElementById('bl-back-list')?.addEventListener('click', async () => {
        state.notice = null;
        state.view = 'list';
        await refreshDashboardData();
        renderView(root, helpers);
      });

      document.getElementById('bl-enabled-chk')?.addEventListener('change', (e) => {
        state.brandSettings.enabled = e.target.checked;
        const lbl = e.target.nextElementSibling;
        if (lbl) lbl.textContent = e.target.checked ? 'Enabled' : 'Disabled';
      });

      root.querySelectorAll('[data-bl-kw]').forEach((inp) =>
        inp.addEventListener('input', () => {
          state.brandSettings.keywords[+inp.dataset.blKw] = inp.value;
        })
      );

      document.getElementById('bl-add-kw-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = document.getElementById('bl-new-kw-inp').value.trim();
        if (!val) return;
        if (!Array.isArray(state.brandSettings.keywords)) state.brandSettings.keywords = [];
        state.brandSettings.keywords.push(val);
        renderView(root, helpers);
      });

      root.querySelectorAll('[data-bl-del]').forEach((btn) =>
        btn.addEventListener('click', () => {
          state.brandSettings.keywords.splice(+btn.dataset.blDel, 1);
          renderView(root, helpers);
        })
      );

      document.getElementById('bl-save-btn')?.addEventListener('click', async () => {
        try {
          const cleanKeywords = (state.brandSettings.keywords || []).map((k) => k.trim()).filter(Boolean);
          const res = await apiFetch('/api/admin/blog-settings', {
            method: 'PUT',
            body: JSON.stringify({
              enabled: Boolean(state.brandSettings.enabled),
              keywords: cleanKeywords,
            }),
          });
          state.brandSettings = res.brandAutoLink;
          helpers.setStatus('Brand linking settings saved', true);
          setNotice('success', 'Dynamic Brand Homepage Linking settings saved.');
        } catch (err) {
          setNotice('error', err.message);
        }
        renderView(root, helpers);
      });
    }
  }

  function renderView(root, helpers) {
    let html = '';
    if (state.view === 'editor') html = renderEditorView();
    else if (state.view === 'categories') html = renderCategoriesView();
    else if (state.view === 'tags') html = renderTagsView();
    else if (state.view === 'brandSettings') html = renderBrandSettingsView();
    else html = renderListView();

    root.innerHTML = html + renderConfirmModal();
    bindEvents(root, helpers);
  }

  window.EFAZONE_BLOG_ADMIN = {
    async render(root, helpers) {
      root.innerHTML = '<div class="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-[#4B5563]">Loading Blog Manager...</div>';
      await refreshDashboardData();
      renderView(root, helpers);
    },
  };
})();
