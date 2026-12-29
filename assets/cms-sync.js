(function () {
  const STORAGE_KEY = 'efazone_cms_content_v1';
  const REV_KEY = 'efazone_cms_rev';
  const CURRENT_REV = '2026-12-28-fb-social';

  function migrateCachedData(parsed) {
    try {
      let changed = false;
      // Always upgrade legacy default map URLs to the verified EfaZone India Pvt Ltd pin & short link
      if (parsed && parsed.location) {
        if (typeof parsed.location.mapDirectUrl === 'string' && parsed.location.mapDirectUrl.includes('google.com/maps/search/')) {
          parsed.location.mapDirectUrl = 'https://maps.app.goo.gl/PqSDWaQ57tMu5piq6?g_st=aw';
          changed = true;
        }
        if (typeof parsed.location.mapEmbedUrl === 'string' && parsed.location.mapEmbedUrl.includes('q=Triprangode,+Cheriyaparappur')) {
          parsed.location.mapEmbedUrl = 'https://maps.google.com/maps?q=EfaZone+India+Pvt+Ltd,+Ward+No+6,+Cheriyaparappur,+Triprangode,+Malappuram,+Kerala&t=&z=17&ie=UTF8&iwloc=&output=embed';
          changed = true;
        }
      }
      if (parsed && parsed.brand) {
        if (!parsed.brand.instagramUrl) {
          parsed.brand.instagramUrl = 'https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj';
          changed = true;
        }
        if (!parsed.brand.facebookUrl) {
          parsed.brand.facebookUrl = 'https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/';
          changed = true;
        }
      }
      if (localStorage.getItem(REV_KEY) !== CURRENT_REV) {
        if (parsed && parsed.hero) {
          if (typeof parsed.hero.h1Prefix === 'string' && parsed.hero.h1Prefix.trim().toLowerCase() === 'the best') {
            parsed.hero.h1Prefix = 'THE BEST ';
            changed = true;
          }
          if (typeof parsed.hero.h1Highlight === 'string' && parsed.hero.h1Highlight.trim().toLowerCase() === 'multi-sector company') {
            parsed.hero.h1Highlight = 'MULTI-SECTOR COMPANY';
            changed = true;
          }
          const sfx = typeof parsed.hero.h1Suffix === 'string' ? parsed.hero.h1Suffix.trim().toLowerCase() : '';
          if (sfx === 'in tirur, malappuram' || sfx === 'in india and gcc') {
            parsed.hero.h1Suffix = ' IN INDIA AND GCC';
            changed = true;
          }
        }
        // Upgrade legacy multi-colored E-F-A-Z-O-N-E defaults to EFAZONE green (#009845) & charcoal (#2A2929)
        if (parsed && parsed.values && Array.isArray(parsed.values.items) && parsed.values.items.length === 7) {
          const vItems = parsed.values.items;
          if (vItems[4] && String(vItems[4].letterColor || '').toUpperCase() === '#B8432B') {
            const efazoneColors = [
              { letterColor: '#009845', wordColor: '#4B5563', descColor: '#374151', boxColor: '#ECFDF5' },
              { letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563', boxColor: '#F8FAFC' },
              { letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#374151', boxColor: '#F0F9FF' },
              { letterColor: '#009845', wordColor: '#4B5563', descColor: '#374151', boxColor: '#ECFDF5' },
              { letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563', boxColor: '#F8FAFC' },
              { letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#374151', boxColor: '#F0F9FF' },
              { letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563', boxColor: '#F8FAFC' },
            ];
            vItems.forEach((it, idx) => Object.assign(it, efazoneColors[idx]));
            changed = true;
          }
        }
        localStorage.setItem(REV_KEY, CURRENT_REV);
      }
      if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    } catch (_) {}
    return parsed;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getByPath(obj, path) {
    return path.split('.').reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
  }

  function safeUrl(url) {
    const raw = String(url ?? '').trim();
    if (!raw) return '#';
    if (/^(https?:|mailto:|tel:|#|data:image\/(png|jpeg|jpg|webp|gif);base64,|assets\/)/i.test(raw)) {
      return raw;
    }
    return '#';
  }

  function applySimpleBindings(data) {
    document.querySelectorAll('[data-cms-text]').forEach((el) => {
      const key = el.getAttribute('data-cms-text');
      const val = getByPath(data, key);
      if (val === undefined) return;
      if (key === 'values.headingBrand' && /^efa\s*zone$/i.test(String(val).trim())) {
        el.className = 'text-[#2A2929]';
        el.innerHTML = '<span class="text-[#009845]">E</span>FA<span class="text-[#009845]">Z</span>ONE';
        return;
      }
      el.textContent = String(val);
    });

    document.querySelectorAll('[data-cms-img]').forEach((el) => {
      const attr = el.getAttribute('data-cms-img');
      const val = getByPath(data, attr);
      if (!val) return;
      if (attr === 'brand.logo' && val === 'assets/efazone-logo.png' && el.getAttribute('src') !== 'assets/efazone-logo.png') {
        return;
      }
      const clean = safeUrl(val);
      const pic = el.parentElement && el.parentElement.tagName === 'PICTURE' ? el.parentElement : null;
      if (pic) {
        pic.querySelectorAll('source').forEach((s) => s.setAttribute('srcset', clean));
      }
      el.setAttribute('src', clean);
    });

    document.querySelectorAll('[data-cms-href]').forEach((el) => {
      const val = getByPath(data, el.getAttribute('data-cms-href'));
      if (val) el.setAttribute('href', safeUrl(val));
    });

    const waNum = (data.brand && data.brand.whatsappNumber) || '919856668822';
    const telHref = (data.brand && data.brand.phoneHref) || '+919856668822';

    document.querySelectorAll('[data-cms-tel]').forEach((el) => {
      el.setAttribute('href', 'tel:' + telHref);
    });
    document.querySelectorAll('[data-cms-wa]').forEach((el) => {
      const msg = el.getAttribute('data-cms-wa-msg') || '';
      el.setAttribute('href', 'https://wa.me/' + encodeURIComponent(waNum) + (msg ? '?text=' + encodeURIComponent(msg) : ''));
    });

    document.querySelectorAll('[data-cms-iframe]').forEach((el) => {
      const val = getByPath(data, el.getAttribute('data-cms-iframe'));
      if (val && /^https:\/\/maps\.google\.com\//i.test(val)) {
        if (el.getAttribute('src') !== val) el.setAttribute('src', val);
      }
    });
  }

  function renderHeroCards(data) {
    const topEl = document.getElementById('cms-hero-cards-top');
    const botEl = document.getElementById('cms-hero-cards-bottom');
    if (!topEl || !botEl || !data.hero || !Array.isArray(data.hero.cards)) return;

    const cards = data.hero.cards;
    const renderCard = (c, animCls) => `
      <li class="${animCls} efa-rise flex items-start gap-3.5 rounded-[22px] border border-sky-200/80 bg-white p-5 text-[#1F2937] shadow-card">
        <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold shadow-sm" style="background:${esc(c.badgeBg || '#1F2937')};color:${esc(c.badgeText || '#FFFFFF')}">${esc(c.badge)}</span>
        <div>
          <p class="text-[15.5px] font-extrabold leading-snug">${esc(c.title)}</p>
          <p class="mt-1 text-[13px] leading-relaxed text-efa-muted">${esc(c.desc)}</p>
        </div>
      </li>`;

    topEl.innerHTML = cards.slice(0, 2).map((c, idx) => renderCard(c, idx === 0 ? 'efa-card-top-1' : 'efa-card-top-2')).join('');
    botEl.innerHTML = cards.slice(2, 4).map((c, idx) => renderCard(c, idx === 0 ? 'efa-card-bottom-1' : 'efa-card-bottom-2')).join('');
  }

  function renderMarquee(data) {
    const wrap = document.getElementById('cms-marquee-tracks');
    if (!wrap || !Array.isArray(data.marquee) || data.marquee.length === 0) return;

    const buildTrack = (ariaHidden) => {
      const itemsHtml = data.marquee.map((item) => `
        <li class="flex items-center gap-2.5 border-r border-efa-line px-5 text-[14px] font-bold text-efa-ink">
          <span class="h-2.5 w-2.5 rounded-full" style="background:${esc(item.dot || '#0284C7')}"></span>${esc(item.text)}
        </li>`).join('');
      return `<ul ${ariaHidden ? 'aria-hidden="true"' : ''} class="flex shrink-0 items-center">${itemsHtml}</ul>`;
    };

    wrap.innerHTML = buildTrack(false) + buildTrack(true);
  }

  function renderPhilosophySteps(data) {
    const list = document.getElementById('cms-philosophy-steps');
    if (!list || !data.philosophy || !Array.isArray(data.philosophy.steps)) return;

    const stepThemes = [
      'bg-[#E0F2FE] text-[#0369A1]',
      'bg-[#1F2937] text-white',
      'bg-efa-peach text-[#9c3824]',
      'bg-[#0284C7] text-white',
    ];
    list.innerHTML = data.philosophy.steps.map((s, i) => `
      <li class="efa-soft-card efa-rise p-5">
        <span class="inline-flex h-10 w-10 items-center justify-center rounded-full text-[13px] font-extrabold ${stepThemes[i % stepThemes.length]}">${esc(s.num)}</span>
        <h3 class="mt-3.5 text-[17px] font-extrabold text-[#1F2937]">${esc(s.title)}</h3>
        <p class="mt-1.5 text-[13.5px] leading-[1.55] text-efa-muted">${esc(s.desc)}</p>
      </li>`).join('');
  }

  function renderServices(data) {
    const grid = document.getElementById('cms-services-grid');
    if (!grid || !data.services || !Array.isArray(data.services.items)) return;

    const tagStyles = [
      'bg-[#E0F2FE] text-[#0369A1]',
      'bg-[#E0F2FE] text-[#1F2937]',
      'bg-[#E0F2FE] text-[#0369A1]',
      'bg-efa-peach text-[#9c3824]',
      'bg-efa-lavender text-[#4b358a]',
    ];

    const serviceCards = data.services.items.map((s, i) => `
      <div class="efa-rise group rounded-[22px] border border-sky-200/70 bg-white p-6 shadow-sm">
        <span class="inline-flex rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${tagStyles[i % tagStyles.length]}">${esc(s.tag)}</span>
        <h3 class="mt-4 text-[19px] font-extrabold text-[#1F2937]">${esc(s.title)}</h3>
        <p class="mt-2 text-[14px] leading-[1.6] text-efa-muted">${esc(s.desc)}</p>
      </div>`).join('');

    const dd = data.services.directDesk || {};
    const telHref = (data.brand && data.brand.phoneHref) || '+919856668822';
    const waNum = (data.brand && data.brand.whatsappNumber) || '919856668822';

    const deskCard = `
      <div class="flex flex-col justify-between rounded-[22px] bg-[#1F2937] p-6 text-white shadow-card">
        <div>
          <span class="inline-flex rounded-full bg-white/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#E0F2FE]">${esc(dd.badge || 'Direct Desk')}</span>
          <h3 class="mt-4 text-[20px] font-extrabold">${esc(dd.title || '')}</h3>
          <p class="mt-2 text-[14px] leading-[1.6] text-white/80">${esc(dd.desc || '')}</p>
        </div>
        <div class="mt-6 flex flex-wrap gap-2.5">
          <a href="tel:${esc(telHref)}" class="inline-flex h-11 items-center justify-center rounded-xl bg-[#E0F2FE] px-4 text-[13.5px] font-bold text-[#1F2937] transition hover:bg-white">${esc(dd.callBtn || 'Call')}</a>
          <a href="https://wa.me/${encodeURIComponent(waNum)}" target="_blank" rel="noopener noreferrer" class="efa-btn-glass px-4 text-[13.5px]">${esc(dd.whatsappBtn || 'WhatsApp')}</a>
        </div>
      </div>`;

    grid.innerHTML = serviceCards + deskCard;
  }

  function renderValues(data) {
    const grid = document.getElementById('cms-values-grid');
    if (!grid || !data.values || !Array.isArray(data.values.items)) return;

    const fallbackColors = [
      { boxColor: '#ECFDF5', letterColor: '#009845', wordColor: '#4B5563', descColor: '#374151' },
      { boxColor: '#F8FAFC', letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563' },
      { boxColor: '#F0F9FF', letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#374151' },
      { boxColor: '#ECFDF5', letterColor: '#009845', wordColor: '#4B5563', descColor: '#374151' },
      { boxColor: '#F8FAFC', letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563' },
      { boxColor: '#F0F9FF', letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#374151' },
      { boxColor: '#F8FAFC', letterColor: '#2A2929', wordColor: '#4B5563', descColor: '#4B5563' },
    ];

    const safeHex = (c, def) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '').trim()) ? String(c).trim() : def);

    grid.innerHTML = data.values.items.map((v, i) => {
      const fb = fallbackColors[i % fallbackColors.length];
      const boxCol = safeHex(v.boxColor, fb.boxColor);
      const letCol = safeHex(v.letterColor, fb.letterColor);
      const wrdCol = safeHex(v.wordColor, fb.wordColor);
      const dscCol = safeHex(v.descColor, fb.descColor);
      const isGreenLetter = letCol.toUpperCase() === '#009845';
      const borderStyle = isGreenLetter ? 'rgba(0,152,69,0.25)' : 'rgba(15,23,42,0.10)';
      const spanWide = i === data.values.items.length - 1 && data.values.items.length % 4 === 3
        ? 'sm:col-span-2 lg:col-span-2 flex flex-col justify-between'
        : '';

      return `
        <div class="rounded-[20px] border p-5 ${spanWide}" style="background-color:${esc(boxCol)};border-color:${borderStyle}">
          <p class="text-[20px] font-bold leading-none" style="color:${esc(wrdCol)}"><span class="text-[38px] font-extrabold tracking-tight" style="color:${esc(letCol)}">${esc(v.letter)}</span>${esc(v.rest)}</p>
          <p class="mt-2.5 text-[13.5px] leading-[1.55]" style="color:${esc(dscCol)}">${esc(v.desc)}</p>
        </div>`;
    }).join('');
  }

  function renderVentures(data) {
    const stakesEl = document.getElementById('cms-stakes-cycle');
    if (stakesEl && data.ventures && Array.isArray(data.ventures.stakes)) {
      stakesEl.innerHTML = data.ventures.stakes.map((s, i) => `
        <div class="efa-cycle absolute inset-x-0 bottom-0" style="animation-delay:${i * 3}s">
          <p class="text-[28px] font-extrabold leading-tight text-[#E0F2FE]">${esc(s.stat)}</p>
          <p class="mt-1 inline-block rounded-full border border-white/20 px-2.5 py-0.5 text-[11.5px] text-white/85">${esc(s.label)}</p>
        </div>`).join('');
    }

    const vertEl = document.getElementById('cms-verticals-grid');
    if (vertEl && data.ventures && Array.isArray(data.ventures.verticals)) {
      vertEl.innerHTML = data.ventures.verticals.map((v) => `
        <div class="rounded-2xl border border-sky-200/70 bg-white p-4 shadow-sm">
          <p class="text-[14px] font-bold text-[#0369A1]">${esc(v.title)}</p>
          <p class="mt-1 text-[12.5px] text-efa-muted">${esc(v.desc)}</p>
        </div>`).join('');
    }
  }

  function renderPortfolio(data) {
    const tabsEl = document.getElementById('cms-roadmap-tabs');
    const titleEl = document.getElementById('roadmap-title');
    const descEl = document.getElementById('roadmap-desc');
    if (tabsEl && data.portfolio && Array.isArray(data.portfolio.roadmap) && data.portfolio.roadmap.length > 0) {
      const roadMap = {};
      data.portfolio.roadmap.forEach((r) => {
        roadMap[r.key] = { title: r.title, desc: r.desc };
      });
      window.__cmsRoadmapData = roadMap;

      tabsEl.innerHTML = data.portfolio.roadmap.map((r, i) => {
        const active = i === 0;
        const cls = active
          ? 'roadmap-btn rounded-full bg-[#1F2937] px-4 py-2 text-xs font-extrabold text-white transition'
          : 'roadmap-btn rounded-full border border-sky-200 bg-[#F0F9FF] px-4 py-2 text-xs font-extrabold text-[#1F2937] transition hover:bg-[#E0F2FE]';
        return `<button type="button" data-roadmap="${esc(r.key)}" class="${cls}">${esc(r.tab)}</button>`;
      }).join('');

      if (titleEl) titleEl.textContent = data.portfolio.roadmap[0].title;
      if (descEl) descEl.textContent = data.portfolio.roadmap[0].desc;

      const btns = tabsEl.querySelectorAll('.roadmap-btn');
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.getAttribute('data-roadmap');
          const item = key && roadMap[key];
          if (!item) return;
          btns.forEach((b) => {
            b.className = 'roadmap-btn rounded-full border border-sky-200 bg-[#F0F9FF] px-4 py-2 text-xs font-extrabold text-[#1F2937] transition hover:bg-[#E0F2FE]';
          });
          btn.className = 'roadmap-btn rounded-full bg-[#1F2937] px-4 py-2 text-xs font-extrabold text-white transition';
          if (titleEl) titleEl.textContent = item.title;
          if (descEl) descEl.textContent = item.desc;
        });
      });
    }

    const assetsEl = document.getElementById('cms-assets-grid');
    if (assetsEl && data.portfolio && Array.isArray(data.portfolio.assets)) {
      assetsEl.innerHTML = data.portfolio.assets.map((a) => `
        <div class="efa-soft-card efa-rise p-5">
          <span class="text-xs font-extrabold uppercase tracking-wider text-efa-action">${esc(a.tag)}</span>
          <h3 class="mt-2 text-[17px] font-extrabold">${esc(a.title)}</h3>
          <p class="mt-1.5 text-[13.5px] leading-[1.55] text-efa-muted">${esc(a.desc)}</p>
        </div>`).join('');
    }
  }

  function renderBenefits(data) {
    const grid = document.getElementById('cms-benefits-grid');
    if (!grid || !data.benefits || !Array.isArray(data.benefits.items)) return;

    const badges = [
      'bg-efa-mint text-efa-action',
      'bg-efa-peach text-[#b8432b]',
      'bg-efa-sunSoft text-efa-ink',
    ];

    grid.innerHTML = data.benefits.items.map((b, i) => `
      <div class="efa-soft-card efa-rise p-6">
        <span class="flex h-11 w-11 items-center justify-center rounded-2xl font-extrabold ${badges[i % badges.length]}">${esc(b.num)}</span>
        <h3 class="mt-4 text-[18px] font-extrabold">${esc(b.title)}</h3>
        <p class="mt-2 text-[14px] leading-[1.6] text-efa-muted">${esc(b.desc)}</p>
      </div>`).join('');
  }

  function renderFaq(data) {
    const list = document.getElementById('cms-faq-list');
    if (!list || !data.faq || !Array.isArray(data.faq.items)) return;

    list.innerHTML = data.faq.items.map((item) => `
      <details class="efa-faq group rounded-[22px] border border-efa-line bg-white px-5 shadow-sm">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left">
          <h3 class="text-[15.5px] font-bold">${esc(item.q)}</h3>
          <span class="efa-faq-plus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-efa-mint text-efa-action font-bold text-lg">+</span>
        </summary>
        <p class="pb-5 text-[14px] leading-[1.7] text-efa-muted">${esc(item.a)}</p>
      </details>`).join('');
  }

  function getBranchesList(loc) {
    if (!loc) return [];
    if (Array.isArray(loc.branches)) return loc.branches;
    const list = [];
    if (loc.malappuramLabel || loc.malappuramAddress) {
      list.push({ label: loc.malappuramLabel || 'Malappuram Branch:', address: loc.malappuramAddress || '', phone: '' });
    }
    if (loc.otherBranchesLabel || loc.otherBranchesAddress) {
      list.push({ label: loc.otherBranchesLabel || 'Other Branches:', address: loc.otherBranchesAddress || '', phone: '' });
    }
    return list;
  }

  function renderBranches(data) {
    const branches = getBranchesList(data.location);
    if (!branches.length) return;

    const homeBranches = document.getElementById('cms-location-branches');
    if (homeBranches) {
      homeBranches.innerHTML = branches.map((b) => {
        const phoneStr = String(b.phone || '').trim();
        const telClean = phoneStr.replace(/[^+\d]/g, '');
        const phoneHtml = phoneStr
          ? `<br /><span class="text-[#1F2937]/80">Contact: <a href="tel:${esc(telClean || phoneStr)}" class="font-bold text-[#0369A1] hover:underline">${esc(phoneStr)}</a></span>`
          : '';
        return `
          <p>
            <strong class="font-extrabold text-[#0369A1]">${esc(b.label)}</strong><br />
            <span>${esc(b.address)}</span>${phoneHtml}
          </p>`;
      }).join('');
    }

    const contactBranches = document.getElementById('cms-contact-branches');
    if (contactBranches) {
      contactBranches.innerHTML = branches.map((b, idx) => {
        const phoneStr = String(b.phone || '').trim();
        const telClean = phoneStr.replace(/[^+\d]/g, '');
        const phoneHtml = phoneStr
          ? `<span class="mt-0.5 block text-[13px] font-bold text-[#1F2937]">Contact: <a href="tel:${esc(telClean || phoneStr)}" class="text-[#0369A1] hover:underline">${esc(phoneStr)}</a></span>`
          : '';
        return `
          <div class="flex flex-col gap-0.5 ${idx > 0 ? 'border-t border-efa-line pt-2.5' : ''} sm:flex-row sm:gap-2">
            <span class="min-w-[144px] shrink-0 font-extrabold text-efa-action">${esc(b.label)}</span>
            <div><span>${esc(b.address)}</span>${phoneHtml}</div>
          </div>`;
      }).join('');
    }
  }

  function renderCustomSections(data) {
    document.querySelectorAll('.cms-custom-section').forEach((el) => el.remove());
    if (!Array.isArray(data.customSections) || data.customSections.length === 0) return;

    const placementAnchor = {
      'after-hero': '#philosophy',
      'after-about': '#services',
      'after-services': '#ventures',
      'after-ventures': '#portfolio',
      'after-portfolio': '#founder',
      'after-founder': '#benefits',
      'after-benefits': '#faq',
      'after-faq': '#location',
      'before-footer': null,
    };

    const mainEl = document.getElementById('main');
    if (!mainEl) return;

    data.customSections.forEach((sec) => {
      const theme = sec.theme || 'light-blue';
      let secCls = 'bg-white text-[#1F2937]';
      let eyebrowCls = 'text-[#0369A1]';
      let bodyCls = 'text-[#4B5563]';
      let cardCls = 'border border-sky-200/70 bg-[#F8FAFC] text-[#1F2937]';
      let btnCls = 'bg-[#1F2937] text-white hover:bg-[#374151]';

      if (theme === 'light-blue') {
        secCls = 'bg-[#E0F2FE] text-[#1F2937]';
        cardCls = 'border border-sky-200/80 bg-white text-[#1F2937] shadow-sm';
      } else if (theme === 'dark') {
        secCls = 'bg-[#1F2937] text-white';
        eyebrowCls = 'text-[#7DD3FC]';
        bodyCls = 'text-white/80';
        cardCls = 'border border-white/15 bg-white/10 text-white';
        btnCls = 'bg-[#E0F2FE] text-[#1F2937] hover:bg-white';
      }

      const imgs = Array.isArray(sec.images) ? sec.images.filter((im) => im && im.url) : [];
      const paragraphs = String(sec.body || '')
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p class="mt-3 text-[15.5px] leading-[1.65] ${bodyCls}">${esc(p)}</p>`)
        .join('');

      const ctaHtml = sec.ctaText
        ? `<div class="mt-6"><a href="${esc(safeUrl(sec.ctaUrl || '#location'))}" ${/^https?:\/\//i.test(sec.ctaUrl || '') ? 'target="_blank" rel="noopener noreferrer"' : ''} class="inline-flex h-11 items-center gap-2 rounded-xl px-5 text-[14px] font-bold shadow-sm transition ${btnCls}">${esc(sec.ctaText)}</a></div>`
        : '';

      const galleryGridCols = imgs.length === 1 ? 'grid-cols-1' : imgs.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
      const mediaHtml = imgs.length > 0
        ? `<div class="${sec.heading || sec.body ? 'mt-8' : ''} grid ${galleryGridCols} gap-5">
            ${imgs.map((im) => `
              <figure class="overflow-hidden rounded-[22px] ${cardCls}">
                <img src="${esc(safeUrl(im.url))}" alt="${esc(im.caption || sec.heading || 'EFAZONE Photo')}" class="h-64 w-full object-cover" />
                ${im.caption ? `<figcaption class="px-4 py-3 text-[13px] font-semibold">${esc(im.caption)}</figcaption>` : ''}
              </figure>`).join('')}
          </div>`
        : '';

      const sectionEl = document.createElement('section');
      sectionEl.id = 'custom-' + (sec.id || Math.random().toString(36).slice(2, 8));
      sectionEl.className = `cms-custom-section py-14 sm:py-16 lg:py-20 ${secCls}`;
      sectionEl.innerHTML = `
        <div class="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
          <div class="max-w-[760px]">
            ${sec.eyebrow ? `<p class="text-[12.5px] font-extrabold uppercase tracking-[0.09em] ${eyebrowCls}">${esc(sec.eyebrow)}</p>` : ''}
            ${sec.heading ? `<h2 class="efa-h2 mt-2">${esc(sec.heading)}</h2>` : ''}
            ${paragraphs}
            ${ctaHtml}
          </div>
          ${mediaHtml}
        </div>`;

      const targetSelector = placementAnchor[sec.placement || 'before-footer'];
      const targetEl = targetSelector ? document.querySelector(targetSelector) : null;
      if (targetEl && targetEl.parentNode === mainEl) {
        mainEl.insertBefore(sectionEl, targetEl);
      } else {
        mainEl.appendChild(sectionEl);
      }
    });
  }

  let revealObserver = null;

  function showRevealEl(el) {
    if (!el || el.classList.contains('is-visible')) return;
    el.classList.add('is-revealing');
    requestAnimationFrame(() => {
      el.classList.add('is-visible');
    });
    const delayMs = parseInt(el.style.getPropertyValue('--reveal-delay') || '0', 10) || 0;
    setTimeout(() => {
      el.classList.remove('is-revealing');
      el.style.removeProperty('--reveal-delay');
    }, delayMs + 820);
    if (revealObserver) revealObserver.unobserve(el);
  }

  function sweepVisibleReveals() {
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    document.querySelectorAll('[data-reveal]:not(.is-visible)').forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= vh * 0.94) {
        showRevealEl(el);
      }
    });
  }

  function setupScrollReveals() {
    const staggerGroups = [
      { sel: '#cms-philosophy-steps > li', dir: 'up', step: 80, mod: 4 },
      { sel: '#cms-services-grid > div', dir: 'up', step: 85, mod: 3 },
      { sel: '#cms-values-grid > div', dir: 'up', step: 70, mod: 4 },
      { sel: '#cms-verticals-grid > div', dir: 'up', step: 60, mod: 5 },
      { sel: '#cms-assets-grid > div', dir: 'up', step: 75, mod: 4 },
      { sel: '#cms-benefits-grid > div', dir: 'up', step: 90, mod: 3 },
      { sel: '#cms-faq-list > details', dir: 'right', step: 75, mod: 6 },
      { sel: '.cms-custom-section figure', dir: 'up', step: 80, mod: 3 },
    ];

    staggerGroups.forEach(({ sel, dir, step, mod }) => {
      document.querySelectorAll(sel).forEach((el, idx) => {
        if (!el.hasAttribute('data-reveal')) {
          el.setAttribute('data-reveal', dir);
        }
        if (!el.classList.contains('is-visible')) {
          el.style.setProperty('--reveal-delay', `${(idx % mod) * step}ms`);
        }
      });
    });

    document.querySelectorAll('.cms-custom-section > div > div:first-child').forEach((el) => {
      if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', 'up');
    });

    document.documentElement.classList.add('efa-motion-ready');

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !('IntersectionObserver' in window)) {
      document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('is-visible'));
      return;
    }

    if (!revealObserver) {
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting || entry.boundingClientRect.top <= (window.innerHeight || 800) * 0.94) {
              showRevealEl(entry.target);
            }
          });
        },
        { threshold: 0.1, rootMargin: '0px 0px -32px 0px' }
      );
      window.addEventListener('scroll', sweepVisibleReveals, { passive: true });
    }

    document.querySelectorAll('[data-reveal]:not(.is-visible)').forEach((el) => {
      revealObserver.observe(el);
    });

    requestAnimationFrame(sweepVisibleReveals);
  }

  function renderSocialIcons(data) {
    const brand = (data && data.brand) || {};
    const waNum = String(brand.whatsappNumber || '919856668822').trim();
    const telHref = String(brand.phoneHref || '+919856668822').trim();
    const telDisp = String(brand.phoneDisplay || '+91 9856 668 822').trim();
    const igRaw = String(brand.instagramUrl !== undefined ? brand.instagramUrl : 'https://www.instagram.com/efazoneofficial?cnvx=d2tuNjF6eHc2bWhj').trim();
    const fbRaw = String(brand.facebookUrl ? brand.facebookUrl : 'https://www.facebook.com/p/Efazone-India-Pvt-Ltd-100089327104304/').trim();
    const igUrl = /^https?:\/\//i.test(igRaw) ? igRaw : '';
    const fbUrl = /^https?:\/\//i.test(fbRaw) ? fbRaw : '';

    const fbSvg = '<svg width="18" height="18" class="h-[18px] w-[18px] shrink-0" viewBox="1.5 1.5 21 21" fill="currentColor" aria-hidden="true"><path d="M12 2.04C6.5 2.04 2 6.53 2 12.06c0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02Z" /></svg>';
    const igSvg = '<svg width="18" height="18" class="h-[18px] w-[18px] shrink-0" viewBox="1.5 1.5 21 21" fill="currentColor" aria-hidden="true"><path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.65 1.45a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" /></svg>';
    const waSvg = '<svg width="18" height="18" class="h-[18px] w-[18px] shrink-0" viewBox="-0.6 -0.6 25.2 25.2" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.91c0 2.1.55 4.15 1.59 5.95L0 24l6.33-1.66a11.9 11.9 0 0 0 5.73 1.46h.01c6.57 0 11.92-5.34 11.92-11.91a11.84 11.84 0 0 0-3.47-8.41ZM12.07 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.76.98 1-3.66-.24-.37a9.86 9.86 0 0 1-1.52-5.24c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.88-9.89 9.88Zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" /></svg>';
    const callSvg = '<svg width="18" height="18" class="h-[18px] w-[18px] shrink-0" viewBox="2.55 2.55 18.9 18.9" fill="currentColor" aria-hidden="true"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2Z" /></svg>';

    const buildButtons = (isDark, includeCall) => {
      const base = isDark
        ? 'inline-flex items-center justify-center p-0.5 text-white/70 transition-colors '
        : 'inline-flex items-center justify-center p-0.5 text-[#4B5563] transition-colors ';
      const out = [];
      if (includeCall && telHref) {
        out.push(`<a href="tel:${esc(telHref)}" aria-label="Call" title="Call ${esc(telDisp)}" class="${base}${isDark ? 'hover:text-[#38BDF8]' : 'hover:text-[#0284C7]'}">${callSvg}</a>`);
      }
      if (igUrl) {
        out.push(`<a href="${esc(igUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Instagram" title="Instagram" class="${base}hover:text-[#E1306C]">${igSvg}</a>`);
      }
      if (waNum) {
        out.push(`<a href="https://wa.me/${encodeURIComponent(waNum)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" title="WhatsApp" class="${base}hover:text-[#25D366]">${waSvg}</a>`);
      }
      if (fbUrl) {
        out.push(`<a href="${esc(fbUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook" class="${base}hover:text-[#1877F2]">${fbSvg}</a>`);
      }
      return out.join('');
    };

    const headerEl = document.getElementById('cms-header-social-icons');
    if (headerEl) headerEl.innerHTML = buildButtons(false, false);
    const mobileEl = document.getElementById('cms-mobile-social-icons');
    if (mobileEl) mobileEl.innerHTML = buildButtons(false, false);
    const footerEl = document.getElementById('cms-footer-social-icons');
    if (footerEl) footerEl.innerHTML = buildButtons(true, true);
  }

  function applyContent(data) {
    if (!data || typeof data !== 'object') return;
    applySimpleBindings(data);
    renderHeroCards(data);
    renderMarquee(data);
    renderPhilosophySteps(data);
    renderServices(data);
    renderValues(data);
    renderVentures(data);
    renderPortfolio(data);
    renderBenefits(data);
    renderFaq(data);
    renderBranches(data);
    renderCustomSections(data);
    renderSocialIcons(data);
    setupScrollReveals();

    if (typeof window.updateActiveNavFromScroll === 'function') {
      window.updateActiveNavFromScroll();
    }
  }

  async function loadContent() {
    setupScrollReveals();
    // 1. Live database / API content (Supabase / SQLite) takes priority so visitors see admin updates everywhere
    try {
      const apiRes = await fetch('/api/public/site-content?t=' + Date.now(), { cache: 'no-store' });
      if (apiRes.ok) {
        const payload = await apiRes.json();
        if (payload && payload.exists && payload.content && typeof payload.content === 'object') {
          migrateCachedData(payload.content);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload.content));
          } catch (_) {}
          applyContent(payload.content);
          return payload.content;
        }
      }
    } catch (_) {
      // Fallback gracefully when running purely static or offline
    }

    // 2. Local browser preview cache fallback
    try {
      const localRaw = localStorage.getItem(STORAGE_KEY);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (parsed && typeof parsed === 'object') {
          migrateCachedData(parsed);
          applyContent(parsed);
          return parsed;
        }
      }
    } catch (_) {
      // Ignore storage parse error and fall back to JSON file
    }

    // 3. Static repository JSON defaults
    try {
      const res = await fetch('data/site-content.json?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        applyContent(json);
        return json;
      }
    } catch (_) {
      // Static HTML defaults remain intact
    }
    return null;
  }

  window.EFAZONE_CMS = { STORAGE_KEY, loadContent, applyContent, setupScrollReveals };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadContent);
  } else {
    loadContent();
  }
})();
