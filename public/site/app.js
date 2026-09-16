/* ============================================================================
   WAHJ — APPLICATION
   Hash router + views + interaction layer. Mafesh framework, mafesh build step.
   El routes mat-masa 1:1 lel structure fel brief, fa el porting le Next.js
   howa move file-per-route: kol view taht aslan pure render function
   beta3et el data layer.
   ========================================================================== */
(function () {
  'use strict';

  const D = window.WAHJ_DATA;
  const V = window.WAHJ_VISUALS;
  const REDUCED = V.REDUCED;
  const { COMPANY, SERVICES, CAPABILITIES, NAV, MEGA, CLIENTS, PROJECTS, CATEGORIES, PROCESS, TEAM, TESTIMONIALS } = D;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svc = (id) => SERVICES.find((s) => s.id === id);
  const proj = (slug) => PROJECTS.find((p) => p.slug === slug);

  /* ------------------------------------------------------------- icons */
  const I = {
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10.5l6-3.2v9.4l-6-3.2z"/></svg>',
    motion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.4v3M12 18.6v3M2.4 12h3M18.6 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1"/></svg>',
    cube: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12 2.6l8.4 4.7v9.4L12 21.4 3.6 16.7V7.3z"/><path d="M3.6 7.3L12 12l8.4-4.7M12 12v9.4"/></svg>',
    mesh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12 2.8l9 5.2-9 5.2-9-5.2z"/><path d="M3 12l9 5.2 9-5.2M3 15.8l9 5.2 9-5.2"/></svg>',
    stage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9.5 20v-5h5v5"/></svg>',
    booth: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="3" y="5" width="18" height="14" rx="1.4"/><path d="M3 9h18M9 19V9"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 21V7l6-3v17M14 21V11l6-3v13M2.5 21h19"/><path d="M7 9.5v0M7 13v0M17 13v0M17 16.5v0"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8L21 21"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M15.5 4.5l4 4L8 20H4v-4z"/><path d="M13.4 6.6l4 4"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12 3l2.1 5.6L20 10.7l-5.9 2.1L12 18.4l-2.1-5.6L4 10.7l5.9-2.1z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4.5 12.6l5 5L19.5 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9 7.5l8 4.5-8 4.5z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };
  const SVC_ICON = {
    'video-editing': I.video, 'motion-graphics': I.motion, '3d-visuals': I.cube,
    '3d-modeling': I.mesh, 'events': I.stage, 'booths': I.booth, 'real-estate': I.building
  };
  const PROC_ICON = [I.search, I.pen, I.spark, I.check];

  /* =========================================================== FRAGMENTS */

  const visualSlot = (visual, media, key, cls) =>
    `<div class="cine" data-visual="${esc(visual)}" data-key="${esc(key || visual)}"${
      media && (media.src || media.video) ? ` data-src="${esc(media.src || '')}" data-video="${esc(media.video || '')}"` : ''
    }${cls ? ` data-cls="${esc(cls)}"` : ''}></div>`;

  function headlineLines(lines) {
    return `<span class="reveal-lines">${lines.map((l) => `<span class="ln"><span>${l}</span></span>`).join('')}</span>`;
  }

  /* Editorial layout engine.
     El portfolio lazm omr ma tkoon equal grid, bas lazm kaman omr ma tseeb
     7ofr lamma el filter by-ghayyar 3adad el items. Kol pattern taht by-gma3
     row kamel 12 columns (el pattern 'lg' + 'md' + 'md' by-malle rowyn, w
     el card el kabira 3amel span 3alehom el etnein), fa ay tol lel list
     by-atsab nazif w la tazal by-dawwar 7agm w aspect ratios mot-tanawo3. */
  const PATTERNS = [
    ['lg', 'md', 'md'],   /* 7×2 hero + etnein 5-wide mat-3akomeen ganbo */
    ['half', 'half'],     /* 6 + 6 */
    ['sm', 'sm', 'sm'],   /* 4 + 4 + 4 */
    ['wide', 'md']        /* 7 + 5 */
  ];
  const TAIL = { 1: ['full'], 2: ['half', 'half'], 3: ['sm', 'sm', 'sm'] };

  function assignLayout(list) {
    const out = [];
    let i = 0, p = 0;
    while (i < list.length) {
      const remaining = list.length - i;
      const pat = remaining <= 3 ? (TAIL[remaining] || PATTERNS[0]) : PATTERNS[p % PATTERNS.length];
      pat.forEach((span) => { if (i < list.length) out.push({ p: list[i++], span }); });
      p++;
    }
    return out;
  }

  function workCard(p, i, span) {
    const media = { src: p.thumbnail, video: '' };
    const label = p.client ? `${esc(p.client)} — ${esc(p.title)}` : esc(p.title);
    return `
      <a class="work-card" data-span="${esc(span || p.span)}" href="#/work/${esc(p.slug)}"
         data-cat="${esc(p.category)}" data-view style="--i:${i}"
         aria-label="${label} — ${esc(p.category)}">
        <div class="work-media">
          ${visualSlot(p.visual, media, p.slug)}
          <div class="work-scrim"></div>
          <div class="work-meta">
            <h3>${label}</h3>
            <div class="cat">${esc(p.category)}</div>
          </div>
        </div>
      </a>`;
  }

  const workGridHTML = (list) =>
    assignLayout(list).map((x, i) => workCard(x.p, i, x.span)).join('');

  const placeholderNote = (text) => `<span class="placeholder-note">${esc(text)}</span>`;

  /* Pasa wa7da beta3et el client logo strip. El marquee by-render-aha marratein;
     el noskha el tania aria-hidden 3ashan el screen readers yesma3o el list marra wa7da. */
  function trustSet(duplicate) {
    const L = window.WAHJ_LOGOS || {};
    return `<div class="trust-set"${duplicate ? ' aria-hidden="true"' : ''}>` +
      CLIENTS.map((c) => {
        const art = c.logoKey && L[c.logoKey];
        if (art) {
          /* el hr by-7afaz 3ala el optical scaling elly mat-baksa fel artwork: el
             lockup el mat-3akom by-fdal atwal men el wordmark el 3ared bedal ma
             kol mark y-koon mat-dasoos lel tol wa7da. */
          const hr = art.hr || 1;
          return `<div class="trust-mark"><img src="${art.src}" alt="${duplicate ? '' : esc(art.name)}"` +
                 ` width="${art.w}" height="${art.h}" style="height:calc(var(--mark-h) * ${hr.toFixed(4)})"` +
                 ` loading="eager" decoding="async"></div>`;
        }
        return `<div class="trust-mark"><span>${esc(c.name)}</span></div>`;
      }).join('') + `</div>`;
  }

  function ctaBlock() {
    return `
    <section class="cta">
      ${visualSlot('signature', {}, 'cta')}
      <div class="cta-scrim"></div>
      <div class="cta-body"><div class="wrap">
        <h2 class="h-lg rv">${headlineLines(['Let’s Create Something', 'Amazing Together.'])}</h2>
        <p class="lede rv rv-d1" style="margin-top:1.6rem">Tell us what you are making. We will tell you how we would build it.</p>
        <div class="rv rv-d2" style="margin-top:2.4rem">
          <a class="btn btn-solid" href="#/contact" data-cta>Get In Touch <i>↗</i></a>
        </div>
      </div></div>
    </section>`;
  }

  /* ================================================================ HOME */
  function viewHome() {
    const featured = PROJECTS.slice(0, 5);
    const homeSvc = SERVICES.slice(0, 4);
    return `
    <section class="hero" id="hero">
      <div class="hero-visual">${visualSlot('signature', {}, 'hero')}</div>
      <div class="hero-ar">وَهْج</div>
      <div class="hero-inner"><div class="wrap">
        <h1>${headlineLines(['We Create', 'Visuals That', 'Leave a <em>Mark.</em>'])}</h1>
        <p class="lede hero-sub rv rv-d2">${esc(COMPANY.intro)}</p>
        <div class="hero-actions rv rv-d3">
          <a class="btn-circle" href="#/work" data-cta><span class="ring"><i>↗</i></span> View Our Work</a>
          <a class="btn" href="#/contact" data-cta>Let’s Talk <i>↗</i></a>
        </div>
        <div class="hero-index rv rv-d4">
          <span class="mono">01</span><span class="rail"></span><span class="mono">04</span>
        </div>
      </div></div>
    </section>

    <section class="trust">
      <div class="wrap">
        <div class="trust-label">Trusted by innovative brands</div>
        <div class="trust-track">
          <div class="trust-rail">${trustSet()}${trustSet(true)}</div>
        </div>
      </div>
    </section>

    <section class="sec" id="services"><div class="wrap">
      <div class="sec-head">
        <div><div class="eyebrow rv">What we do</div><h2 class="h-lg rv rv-d1" style="margin-top:1.1rem">What We Do</h2></div>
        <div class="sec-head-side rv rv-d2">
          <p class="lede">End-to-end visual solutions<br>that bring your ideas to life.</p>
          <a class="btn" href="#/services">All Services <i>↗</i></a>
        </div>
      </div>
      <div class="svc-grid">
        ${homeSvc.map((s, i) => `
          <a class="svc-card rv rv-d${Math.min(i + 1, 4)}" href="#/services/${esc(s.id)}">
            <div class="svc-prev">${visualSlot(s.visual, {}, 'svc-' + s.id)}</div>
            <div class="svc-num">${esc(s.num)}</div>
            <div class="svc-ico">${SVC_ICON[s.id]}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.short)}</p>
            <div class="svc-go"><i style="font-style:normal">↗</i></div>
          </a>`).join('')}
      </div>
    </div></section>

    <section class="sec" id="work" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><div class="eyebrow rv">Selected work</div><h2 class="h-lg rv rv-d1" style="margin-top:1.1rem">Our Work</h2></div>
        <p class="lede rv rv-d2">A selection of projects we’re<br>proud to bring to life.</p>
      </div>
      <div class="work-grid" id="homeWork">${workGridHTML(featured)}</div>
      <div class="work-swipe"><span>Swipe</span>${I.arrow.replace('<svg', '<svg style="width:16px;height:16px;color:var(--ink-4)"')}</div>
      <div class="rv" style="margin-top:2rem"><a class="btn" href="#/work">View All Projects <i>↗</i></a></div>
    </div></section>

    <section class="sec" id="about" style="padding-top:0"><div class="wrap">
      <div class="about-grid">
        <div class="stack">
          <div class="eyebrow rv">About</div>
          <h2 class="h-lg rv rv-d1">About WAHJ</h2>
          <p class="lede rv rv-d2">${esc(COMPANY.whoWeAre[0])}</p>
          <p class="lede rv rv-d2" style="color:var(--ink-3)">${esc(COMPANY.whoWeAre[1])}</p>
          <div class="rv rv-d3"><a class="btn" href="#/about">More About Us <i>↗</i></a></div>
        </div>
        <div class="about-visual rv rv-d2">${visualSlot('cgi', {}, 'about')}</div>
      </div>
    </div></section>

    <section class="sec" id="process" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><div class="eyebrow rv">How we work</div><h2 class="h-lg rv rv-d1" style="margin-top:1.1rem">Our Process</h2></div>
        <p class="lede rv rv-d2">Simple steps,<br>exceptional results.</p>
      </div>
      <div class="proc" id="procGrid">
        ${PROCESS.map((s, i) => `
          <div class="proc-step">
            <div class="proc-badge">${PROC_ICON[i]}</div>
            <div class="proc-num">${esc(s.num)}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.desc)}</p>
          </div>`).join('')}
      </div>
    </div></section>

    <section class="events" id="eventsSection">
      ${visualSlot('stage', {}, 'events')}
      <div class="events-scrim"></div>
      <div class="events-body"><div class="wrap">
        <div class="eyebrow rv">Live &amp; large-scale</div>
        <h2 class="h-lg rv rv-d1" style="margin-top:1.1rem;max-width:14ch">${esc(svc('events').title)}</h2>
        <p class="lede rv rv-d2" style="margin-top:1.4rem">${esc(svc('events').lede)}</p>
        <div class="tagrow rv rv-d3">${svc('events').capabilities.slice(0, 5).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
        <div class="rv rv-d3" style="margin-top:2.2rem"><a class="btn" href="#/services/events">Explore Events <i>↗</i></a></div>
      </div></div>
    </section>

    <section class="sec"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">What Clients Say</h2></div>
      ${testimonialBlock()}
    </div></section>

    ${ctaBlock()}`;
  }

  function testimonialBlock() {
    if (!TESTIMONIALS.placeholder && TESTIMONIALS.items.length) {
      const t = TESTIMONIALS.items[0];
      return `<div class="testi rv"><p class="h-md" style="font-weight:400">“${esc(t.quote)}”</p>
        <div style="margin-top:1.6rem" class="mono">${esc(t.name)} — ${esc(t.role)}, ${esc(t.company)}</div></div>`;
    }
    return `
      <div class="testi rv">
        <div class="testi-empty">
          <div class="mark">“</div>
          <p class="lede" style="max-width:46ch">Client testimonials will appear here once supplied.</p>
          <p style="color:var(--ink-4);font-size:.86rem;max-width:52ch">
            We have deliberately not written quotes on behalf of stc, SAUDIA, Qiddiya, AlUla or
            Dr. Sulaiman Al Habib. Send real approved quotes and they drop straight into the content model.
          </p>
          ${placeholderNote('Placeholder — no invented testimonials')}
        </div>
      </div>`;
  }

  /* ================================================================ WORK */
  function viewWork(cat) {
    return `
    <section class="phead"><div class="wrap">
      <div class="eyebrow rv">Portfolio</div>
      <div class="sec-head" style="margin-bottom:0">
        <h1 class="h-xl rv rv-d1">${headlineLines(['Our Work'])}</h1>
        <p class="lede rv rv-d2">A selection of projects we’re<br>proud to bring to life.</p>
      </div>
    </div></section>
    <section style="padding-bottom:clamp(4rem,10vh,7rem)"><div class="wrap">
      <div class="filters rv" id="filters">
        ${CATEGORIES.map((c) => `<button type="button" data-f="${esc(c)}"${c === (cat || 'All') ? ' class="on"' : ''}>${esc(c)}</button>`).join('')}
      </div>
      <div class="work-grid" id="workGrid"></div>
      <div class="work-swipe"><span>Swipe</span></div>
      <p class="mono" id="workCount" style="margin-top:2rem"></p>
    </div></section>
    ${ctaBlock()}`;
  }

  function renderWorkGrid(cat) {
    const grid = $('#workGrid');
    if (!grid) return;
    const list = cat && cat !== 'All' ? PROJECTS.filter((p) => p.category === cat) : PROJECTS;
    grid.innerHTML = workGridHTML(list);
    $$('.work-card', grid).forEach((c, i) => {
      c.classList.add('enter');
      c.style.animationDelay = (i * 55) + 'ms';
    });
    const n = $('#workCount');
    if (n) n.textContent = `${list.length} project${list.length === 1 ? '' : 's'} — placeholder set, ready for real WAHJ work`;
    mountVisuals(grid);
  }

  /* ====================================================== PROJECT DETAIL */
  function viewProject(slug) {
    const p = proj(slug);
    if (!p) return view404();
    const idx = PROJECTS.indexOf(p);
    const next = PROJECTS[(idx + 1) % PROJECTS.length];
    const related = PROJECTS.filter((x) => x.service === p.service && x.slug !== p.slug).slice(0, 3);
    const isVideo = p.layout === 'video';
    const galCls = p.layout === 'portrait' ? 'three' : 'two';

    return `
    <section class="phead"><div class="wrap">
      <a class="pback" href="#/work"><span>←</span> Back to Work</a>
      <div class="sec-head" style="margin-top:1.8rem;margin-bottom:0;align-items:flex-end">
        <div>
          <h1 class="h-lg rv">${headlineLines([(p.client ? esc(p.client) + ' | ' : '') + esc(p.title)])}</h1>
          <div class="mono rv rv-d1" style="margin-top:.9rem">${esc(p.category)}</div>
        </div>
      </div>
    </div></section>

    <section><div class="wrap">
      <div class="pj-hero rv" style="aspect-ratio:${isVideo ? '16/9' : p.layout === 'portrait' ? '4/5' : '16/10'}">
        ${visualSlot(p.visual, { src: p.heroMedia, video: p.video }, p.slug + '-hero')}
        ${isVideo ? `<div class="pj-play" data-play><span>${I.play}</span></div>` : ''}
      </div>
    </div></section>

    <section class="sec"><div class="wrap">
      <div class="pj-info">
        <dl class="pj-facts rv">
          <div><dt>Client</dt><dd>${p.client ? esc(p.client) : '<span style="color:var(--ink-4)">Not supplied</span>'}</dd></div>
          <div><dt>Year</dt><dd>${p.year ? esc(p.year) : '<span style="color:var(--ink-4)">Not supplied</span>'}</dd></div>
          <div><dt>Services</dt><dd>${p.services.map(esc).join('<br>')}</dd></div>
          ${p.tags.length ? `<div><dt>Tags</dt><dd>${p.tags.map(esc).join(', ')}</dd></div>` : ''}
        </dl>
        <div class="stack rv rv-d1">
          <div class="eyebrow">Summary</div>
          <p class="lede" style="max-width:60ch">${esc(p.description)}</p>
          ${p.placeholder ? placeholderNote('Placeholder case study') : ''}
        </div>
      </div>
    </div></section>

    ${p.layout === 'compare' ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">Concept → Reality</h2><p class="lede rv rv-d1">Drag to compare the 3D concept with the built booth.</p></div>
      <div class="compare rv rv-d1" id="compare">
        <div class="side a">${visualSlot('cgi', { src: p.compare && p.compare.concept }, p.slug + '-concept')}</div>
        <div class="side b" id="compareB">${visualSlot('booth', { src: p.compare && p.compare.reality }, p.slug + '-reality')}</div>
        <div class="bar" id="compareBar"></div>
        <button class="knob" id="compareKnob" aria-label="Compare concept and reality">↔</button>
        <div class="tag l">${esc((p.compare && p.compare.conceptLabel) || 'Concept')}</div>
        <div class="tag r">${esc((p.compare && p.compare.realityLabel) || 'Reality')}</div>
      </div>
    </div></section>` : ''}

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <h2 class="h-md rv">Gallery</h2>
        ${p.gallery.length > 1 ? `<div class="mono rv rv-d1"><span id="galNow">01</span> / ${String(p.gallery.length).padStart(2, '0')}</div>` : ''}
      </div>
      ${p.gallery.length ? `
      <div class="gal-slider rv rv-d1" id="galSlider" tabindex="0" style="aspect-ratio:${p.layout === 'portrait' ? '4/5' : '16/9'}">
        <div class="gal-track" id="galTrack">
          ${p.gallery.map((src, i) => {
            const vid = /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src);
            return `
            <div class="gal-slide">
              <div class="gal-media">
                ${vid
                  ? `<video src="${esc(src)}" muted loop playsinline preload="metadata" data-gal-video="${i}"></video>`
                  : `<img src="${esc(src)}" alt="${esc(p.title)} — still ${i + 1}" loading="lazy" decoding="async">`}
              </div>
            </div>`;
          }).join('')}
        </div>
        ${p.gallery.length > 1 ? `
        <button class="gal-nav gal-prev" id="galPrev" aria-label="Previous slide">${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M15 5l-7 7 7 7"/></svg>'}</button>
        <button class="gal-nav gal-next" id="galNext" aria-label="Next slide">${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M9 5l7 7-7 7"/></svg>'}</button>
        <div class="gal-dots" id="galDots" role="tablist">
          ${p.gallery.map((_, i) => `<button class="gal-dot${i === 0 ? ' on' : ''}" data-gal-dot="${i}" aria-label="Go to slide ${i + 1}"></button>`).join('')}
        </div>` : ''}
      </div>
      ` : `<div>${placeholderNote('Gallery placeholder — add stills & videos from the CMS (project.gallery)')}</div>`}
    </div></section>

    ${related.length ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">Related Projects</h2></div>
      <div class="work-grid" id="relatedGrid">${workGridHTML(related)}</div>
    </div></section>` : ''}

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="pj-next">
        <div><div class="mono">Next project</div><h3 class="h-md" style="margin-top:.6rem">${next.client ? esc(next.client) + ' | ' : ''}${esc(next.title)}</h3></div>
        <a class="btn-circle" href="#/work/${esc(next.slug)}" data-cta><span class="ring"><i>↗</i></span> View Next</a>
      </div>
    </div></section>

    ${ctaBlock()}`;
  }

  /* ============================================================ SERVICES */
  function viewServices() {
    return `
    <section class="phead"><div class="wrap">
      <div class="eyebrow rv">Capabilities</div>
      <div class="sec-head" style="margin-bottom:0">
        <h1 class="h-xl rv rv-d1">${headlineLines(['Services'])}</h1>
        <p class="lede rv rv-d2">End-to-end visual solutions<br>that bring your ideas to life.</p>
      </div>
    </div></section>

    <section style="padding-bottom:clamp(3rem,8vh,5rem)"><div class="wrap">
      <div class="svc-grid">
        ${SERVICES.map((s, i) => `
          <a class="svc-card rv rv-d${Math.min(i % 4 + 1, 4)}" href="#/services/${esc(s.id)}">
            <div class="svc-prev">${visualSlot(s.visual, {}, 'svcx-' + s.id)}</div>
            <div class="svc-num">${esc(s.num)}</div>
            <div class="svc-ico">${SVC_ICON[s.id]}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.short)}</p>
            <div class="svc-go"><i style="font-style:normal">↗</i></div>
          </a>`).join('')}
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><div class="eyebrow rv">Also</div><h2 class="h-md rv rv-d1" style="margin-top:1rem">Additional Capabilities</h2></div>
        <p class="lede rv rv-d2">From the WAHJ company profile.</p>
      </div>
      <div class="cap-grid rv">
        ${CAPABILITIES.map((c, i) => `<div><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(c.title)}</span></div>`).join('')}
      </div>
    </div></section>

    ${ctaBlock()}`;
  }

  function viewService(id) {
    const s = svc(id);
    if (!s) return view404();
    const work = PROJECTS.filter((p) => p.service === s.id);
    const isModeling = s.id === '3d-modeling';
    const isBooths = s.id === 'booths';
    const isEvents = s.id === 'events';
    const isRealEstate = s.id === 'real-estate';

    return `
    <section class="svc-hero">
      ${visualSlot(s.visual, { src: s.media.hero }, 'svchero-' + s.id)}
      <div class="svc-hero-scrim"></div>
      <div class="svc-hero-body"><div class="wrap">
        <a class="pback" href="#/services" style="margin-bottom:1.6rem"><span>←</span> All Services</a>
        <h1 class="rv">${headlineLines(s.titleLines.map(esc))}</h1>
        <p class="lede rv rv-d2" style="margin-top:1.8rem;max-width:46ch">${esc(s.lede)}</p>
      </div></div>
    </section>

    <section class="sec"><div class="wrap">
      <div class="two-col">
        <div class="stack">
          <div class="eyebrow rv">What we create</div>
          <h2 class="h-md rv rv-d1">${esc(s.short)}</h2>
        </div>
        <div class="stack rv rv-d2">
          <p class="lede">${esc(s.lede)}</p>
          <p class="lede" style="color:var(--ink-3)">Every project runs through the same four stages — Discover, Plan, Create, Deliver — so the work is predictable even when the ideas are not.</p>
        </div>
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">Capabilities</h2></div>
      <div class="cap-grid rv rv-d1">
        ${s.capabilities.map((c, i) => `<div><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(c)}</span></div>`).join('')}
      </div>
    </div></section>

    ${isModeling ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><h2 class="h-md rv">Wireframe → Final Render</h2></div>
        <p class="lede rv rv-d1">The same asset, through every stage of the build.</p>
      </div>
      <div class="stages rv rv-d1" id="stages">
        ${s.stages.map((st, i) => `
          <div class="stage-cell" data-stage="${i}">
            <div class="frame"><canvas data-stagecanvas="${i}"></canvas></div>
            <div class="lab"><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(st)}</span></div>
          </div>`).join('')}
      </div>
    </div></section>` : ''}

    ${isEvents ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">How an event comes together</h2></div>
      <ul class="list-num rv rv-d1">
        ${s.pillars.map((p, i) => `<li><em>${String(i + 1).padStart(2, '0')}</em><span><strong style="color:var(--ink);font-weight:600">${esc(p.k)}</strong> — ${esc(p.d)}</span></li>`).join('')}
      </ul>
    </div></section>` : ''}

    ${isRealEstate ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><h2 class="h-md rv">What a development film covers</h2></div>
        <p class="lede rv rv-d1">One piece a buyer understands in ninety seconds.</p>
      </div>
      <div class="cap-grid rv rv-d1">
        ${s.coverage.map((c, i) => `<div><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(c)}</span></div>`).join('')}
      </div>
      <div class="ratio rv rv-d2" style="aspect-ratio:21/9;border-radius:6px;overflow:hidden;margin-top:1.6rem">
        ${visualSlot('architecture', { src: s.media.reel }, 'reel-' + s.id)}
      </div>
      <div style="margin-top:1rem">${placeholderNote('Showreel placeholder — set services.media.reel')}</div>
    </div></section>` : ''}

    ${isBooths ? `
    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><h2 class="h-md rv">Concept → Reality</h2></div>
        <p class="lede rv rv-d1">Drag to compare the 3D concept with the built booth.</p>
      </div>
      <div class="compare rv rv-d1" id="compare">
        <div class="side a">${visualSlot('cgi', {}, 'bo-concept')}</div>
        <div class="side b" id="compareB">${visualSlot('booth', {}, 'bo-reality')}</div>
        <div class="bar" id="compareBar"></div>
        <button class="knob" id="compareKnob" aria-label="Compare concept and reality">↔</button>
        <div class="tag l">Concept</div><div class="tag r">Reality</div>
      </div>
    </div></section>` : ''}

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><h2 class="h-md rv">Featured ${esc(s.title)} Work</h2></div>
        <a class="btn rv rv-d1" href="#/work">All Work <i>↗</i></a>
      </div>
      ${work.length
        ? `<div class="work-grid">${workGridHTML(work)}</div>`
        : `<div class="team-empty"><p class="lede">No projects tagged to this service yet.</p>${placeholderNote('Add projects with service: ' + s.id)}</div>`}
    </div></section>

    <section class="cta">
      ${visualSlot(s.visual, {}, 'svccta-' + s.id)}
      <div class="cta-scrim"></div>
      <div class="cta-body"><div class="wrap">
        <h2 class="h-lg rv">${headlineLines(['Have a ' + esc(s.title.split(' ')[0].toLowerCase()) + ' project', 'in mind?'])}</h2>
        <div class="rv rv-d2" style="margin-top:2.4rem"><a class="btn btn-solid" href="#/contact" data-cta>Let’s Talk <i>↗</i></a></div>
      </div></div>
    </section>`;
  }

  /* =============================================================== ABOUT */
  function viewAbout() {
    return `
    <section class="phead"><div class="wrap">
      <div class="eyebrow rv">About</div>
      <h1 class="h-xl rv rv-d1">${headlineLines(['About WAHJ'])}</h1>
    </div></section>

    <section style="padding-bottom:clamp(3rem,8vh,5rem)"><div class="wrap">
      <div class="ratio rv" style="aspect-ratio:21/9;border-radius:6px;overflow:hidden">
        ${visualSlot('signature', {}, 'about-hero')}
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="two-col">
        <div><div class="eyebrow rv">Who we are</div><h2 class="h-lg rv rv-d1" style="margin-top:1.1rem">A studio built<br>around التوهج.</h2></div>
        <div class="stack rv rv-d2">
          ${COMPANY.whoWeAre.map((p) => `<p class="lede">${esc(p)}</p>`).join('')}
        </div>
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="two-col" style="align-items:center">
        <div class="ratio rv" style="aspect-ratio:4/3;border-radius:6px;overflow:hidden">${visualSlot('cgi', {}, 'about-vision')}</div>
        <div class="stack">
          <div class="eyebrow rv">${esc(COMPANY.vision.titleAr)}</div>
          <h2 class="h-md rv rv-d1">${esc(COMPANY.vision.title)}</h2>
          ${COMPANY.vision.body.map((p, i) => `<p class="lede rv rv-d${i + 2}">${esc(p)}</p>`).join('')}
        </div>
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="two-col" style="align-items:center">
        <div class="stack">
          <div class="eyebrow rv">${esc(COMPANY.mission.titleAr)}</div>
          <h2 class="h-md rv rv-d1">${esc(COMPANY.mission.title)}</h2>
          ${COMPANY.mission.body.map((p, i) => `<p class="lede rv rv-d${i + 2}">${esc(p)}</p>`).join('')}
        </div>
        <div class="ratio rv" style="aspect-ratio:4/3;border-radius:6px;overflow:hidden">${visualSlot('stage', {}, 'about-mission')}</div>
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head">
        <div><div class="eyebrow rv">${esc(COMPANY.goals.titleAr)}</div><h2 class="h-lg rv rv-d1" style="margin-top:1.1rem">${esc(COMPANY.goals.title)}</h2></div>
      </div>
      <ul class="list-num rv rv-d1">
        ${COMPANY.goals.items.map((g, i) => `<li><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(g)}</span></li>`).join('')}
      </ul>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">Our Team</h2></div>
      ${TEAM.members.length ? `<div class="svc-grid">${TEAM.members.map((m) => `
        <div class="stack-sm">
          <div class="ratio" style="aspect-ratio:3/4;border-radius:5px;overflow:hidden">${visualSlot('brand', { src: m.photo }, 'team-' + m.name)}</div>
          <h3 style="font-size:1.02rem">${esc(m.name)}</h3>
          <div class="mono">${esc(m.role)}</div>
        </div>`).join('')}</div>`
      : `<div class="team-empty rv">
          <p class="lede">Team profiles will appear here once photos and roles are supplied.</p>
          <p style="color:var(--ink-4);font-size:.86rem;max-width:54ch">No names, roles or portraits were included in the company materials, so none have been invented. The layout is built and waiting for real people.</p>
          ${placeholderNote('Placeholder — no invented team members')}
        </div>`}
    </div></section>

    ${ctaBlock()}`;
  }

  /* ============================================================= PROCESS */
  function viewProcess() {
    const expanded = [
      ['Discovery', 'Brief, context, audience and constraints.'],
      ['Creative Direction', 'The visual language the project will hold to.'],
      ['Planning', 'Scope, schedule and what gets made when.'],
      ['Production', 'Shot, built, modelled, animated.'],
      ['Post Production', 'Edit, grade, sound, finish.'],
      ['Delivery', 'Formatted for every platform it needs to live on.']
    ];
    return `
    <section class="phead"><div class="wrap">
      <div class="eyebrow rv">How we work</div>
      <div class="sec-head" style="margin-bottom:0">
        <h1 class="h-xl rv rv-d1">${headlineLines(['Our Process'])}</h1>
        <p class="lede rv rv-d2">Simple steps,<br>exceptional results.</p>
      </div>
    </div></section>

    <section class="sec" style="padding-top:clamp(2rem,5vh,3rem)"><div class="wrap">
      <div class="proc" id="procGrid">
        ${PROCESS.map((s, i) => `
          <div class="proc-step">
            <div class="proc-badge">${PROC_ICON[i]}</div>
            <div class="proc-num">${esc(s.num)}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.desc)}</p>
          </div>`).join('')}
      </div>
    </div></section>

    <section class="sec" style="padding-top:0"><div class="wrap">
      <div class="sec-head"><h2 class="h-md rv">In more detail</h2></div>
      <ul class="list-num rv rv-d1">
        ${expanded.map(([k, v], i) => `<li><em>${String(i + 1).padStart(2, '0')}</em><span><strong style="color:var(--ink);font-weight:600">${esc(k)}</strong> — ${esc(v)}</span></li>`).join('')}
      </ul>
    </div></section>

    ${ctaBlock()}`;
  }

  /* ============================================================= CONTACT */
  function viewContact() {
    const c = COMPANY.contact;
    return `
    <section class="phead"><div class="wrap">
      <div class="eyebrow rv">Contact</div>
      <h1 class="h-xl rv rv-d1" style="max-width:16ch">${headlineLines(['Let’s Create Something', 'Amazing Together.'])}</h1>
    </div></section>

    <section class="sec" style="padding-top:clamp(1.5rem,4vh,2.5rem)"><div class="wrap">
      <div class="two-col">
        <form class="form rv" id="contactForm" novalidate>
          <div class="field"><label for="f-name">Name</label><input id="f-name" name="name" required autocomplete="name"></div>
          <div class="field"><label for="f-company">Company</label><input id="f-company" name="company" autocomplete="organization"></div>
          <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" required autocomplete="email"></div>
          <div class="field"><label for="f-phone">Phone</label><input id="f-phone" name="phone" type="tel" autocomplete="tel"></div>
          <div class="field"><label for="f-service">Service</label>
            <select id="f-service" name="service">
              ${SERVICES.map((s) => `<option>${esc(s.title)}</option>`).join('')}
              <option>Other</option>
            </select>
          </div>
          <div class="field"><label for="f-type">Project Type</label>
            <select id="f-type" name="projectType">
              <option>New project</option><option>Ongoing work</option><option>Pitch / tender</option><option>Not sure yet</option>
            </select>
          </div>
          <div class="field full"><label for="f-message">Message</label><textarea id="f-message" name="message" required></textarea></div>
          <div class="field full">
            <button class="btn btn-solid" type="submit" data-cta style="justify-self:start">Send Message <i>↗</i></button>
            <p class="form-note" id="formNote" role="status" style="margin-top:.8rem">No form endpoint is wired yet — connect this to your inbox or CRM before launch.</p>
          </div>
        </form>

        <div class="stack rv rv-d1">
          <div class="eyebrow">Details</div>
          ${c.placeholder ? `
            <p class="lede">Contact details were not included in the company materials, so none have been invented.</p>
            <div class="stack-sm" style="margin-top:.6rem">
              <div><div class="mono">Email</div><div style="color:var(--ink-4)">Not supplied</div></div>
              <div><div class="mono">Phone</div><div style="color:var(--ink-4)">Not supplied</div></div>
              <div><div class="mono">Location</div><div class="dim">${esc(c.city)}</div></div>
            </div>
            <div>${placeholderNote('Placeholder — add real contact details')}</div>
          ` : `
            <div class="stack-sm">
              <div><div class="mono">Email</div><a href="mailto:${esc(c.email)}" class="dim">${esc(c.email)}</a></div>
              <div><div class="mono">Phone</div><a href="tel:${esc(c.phone)}" class="dim">${esc(c.phone)}</a></div>
              <div><div class="mono">Location</div><div class="dim">${esc(c.city)}</div></div>
            </div>`}
          <div class="ratio" style="aspect-ratio:4/3;border-radius:6px;overflow:hidden;margin-top:1.2rem">${visualSlot('signature', {}, 'contact')}</div>
        </div>
      </div>
    </div></section>`;
  }

  /* ================================================================= 404 */
  function view404() {
    return `<section class="phead" style="min-height:66vh"><div class="wrap">
      <div class="eyebrow rv">404</div>
      <h1 class="h-xl rv rv-d1">${headlineLines(['Page not found.'])}</h1>
      <p class="lede rv rv-d2" style="margin-top:1.6rem">That page doesn’t exist.</p>
      <div class="rv rv-d3" style="margin-top:2rem"><a class="btn" href="#/">Back Home <i>↗</i></a></div>
    </div></section>`;
  }

  /* ============================================================== ROUTER */
  const ROUTES = [
    { re: /^\/?$/, view: () => viewHome(), title: 'WAHJ' },
    { re: /^\/work$/, view: () => viewWork(), title: 'Work — WAHJ' },
    { re: /^\/work\/([\w-]+)$/, view: (m) => viewProject(m[1]), title: (m) => `${(proj(m[1]) || {}).title || 'Project'} — WAHJ` },
    { re: /^\/services$/, view: () => viewServices(), title: 'Services — WAHJ' },
    { re: /^\/services\/([\w-]+)$/, view: (m) => viewService(m[1]), title: (m) => `${(svc(m[1]) || {}).title || 'Service'} — WAHJ` },
    { re: /^\/about$/, view: () => viewAbout(), title: 'About — WAHJ' },
    { re: /^\/process$/, view: () => viewProcess(), title: 'Process — WAHJ' },
    { re: /^\/contact$/, view: () => viewContact(), title: 'Contact — WAHJ' }
  ];

  function path() {
    const h = location.hash.replace(/^#/, '');
    return h || '/';
  }

  let current = null;
  let busy = false;

  function resolve(p) {
    for (const r of ROUTES) {
      const m = p.match(r.re);
      if (m) return { r, m };
    }
    return null;
  }

  function render() {
    const p = path();
    const hit = resolve(p);
    const main = $('#main');
    if (hit) {
      main.innerHTML = hit.r.view(hit.m);
      document.title = typeof hit.r.title === 'function' ? hit.r.title(hit.m) : hit.r.title;
    } else {
      main.innerHTML = view404();
      document.title = 'Not found — WAHJ';
    }
    afterRender(p);
  }

  function navigate() {
    const p = path();
    if (p === current) return;
    if (busy) return;
    const first = current === null;
    current = p;
    if (first || REDUCED) { render(); window.scrollTo(0, 0); return; }
    busy = true;
    const curtain = $('#curtain'), logo = $('#curtainLogo');
    curtain.classList.remove('out');
    curtain.classList.add('in');
    logo.classList.add('show');
    setTimeout(() => {
      render();
      window.scrollTo(0, 0);
      logo.classList.remove('show');
      curtain.classList.remove('in');
      curtain.classList.add('out');
      setTimeout(() => { busy = false; }, 460);
    }, 480);
  }

  /* ====================================================== AFTER EACH VIEW */
  function afterRender(p) {
    mountVisuals(document);
    observeReveals();
    markNav(p);

    if (p === '/') {
      const hero = $('#hero');
      if (hero) requestAnimationFrame(() => hero.classList.add('in'));
      mountProcess();
      mountEventsParallax();
    }
    if (p === '/process') mountProcess();
    if (p === '/work') {
      renderWorkGrid('All');
      mountFilters();
    }
    if (/^\/work\//.test(p)) mountPlay();
    if ($('#galSlider')) mountGallerySlider();
    if (/^\/services\/3d-modeling$/.test(p)) mountStages();
    if ($('#compare')) mountCompare();
    if (p === '/contact') mountForm();
    closeMenus();
  }

  /* --------------------------------------------------------- visual slots */
  function mountVisuals(root) {
    $$('[data-visual]', root).forEach((el) => {
      if (el.dataset.mounted) return;
      el.dataset.mounted = '1';
      V.renderVisual(el, {
        visual: el.dataset.visual,
        media: { src: el.dataset.src || '', video: el.dataset.video || '' },
        k: el.dataset.key || ''
      });
    });
  }

  /* ------------------------------------------------------------- reveals */
  let revealIO = null;
  function observeReveals() {
    if (revealIO) revealIO.disconnect();
    revealIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    $$('.rv, .reveal-lines').forEach((el) => revealIO.observe(el));
  }

  /* ------------------------------------------------------------ nav state */
  function markNav(p) {
    const base = '#/' + (p.split('/')[1] || '');
    $$('#navLinks a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === base || (base === '#/' && a.getAttribute('href') === '#/')));
  }

  /* ---------------------------------------------------------- work filter */
  function mountFilters() {
    const f = $('#filters');
    if (!f) return;
    f.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      $$('button', f).forEach((x) => x.classList.toggle('on', x === b));
      const grid = $('#workGrid');
      if (REDUCED) { renderWorkGrid(b.dataset.f); return; }
      grid.classList.add('shift');
      setTimeout(() => {
        renderWorkGrid(b.dataset.f);
        $('#workGrid').classList.remove('shift');
      }, 250);
    });
  }

  /* ------------------------------------------------------ process reveal */
  function mountProcess() {
    const grid = $('#procGrid');
    if (!grid) return;
    const steps = $$('.proc-step', grid);
    let done = false;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting || done) return;
        done = true;
        steps.forEach((s, i) => setTimeout(() => s.classList.add('on'), REDUCED ? 0 : i * 210));
        io.disconnect();
      });
    }, { threshold: 0.4 });
    io.observe(grid);
  }

  /* --------------------------------------------------- events scroll zoom */
  function mountEventsParallax() {
    const sec = $('#eventsSection');
    if (!sec || REDUCED) return;
    const target = $('.cine', sec);
    if (!target) return;
    let tick = false;
    const upd = () => {
      tick = false;
      const r = sec.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      if (r.bottom < -80 || r.top > vh + 80) return;
      const prog = 1 - Math.min(Math.max((r.top + r.height * 0.5) / (vh + r.height * 0.5), 0), 1);
      target.style.transform = `scale(${(1 + prog * 0.13).toFixed(4)}) translateY(${(-prog * 22).toFixed(1)}px)`;
    };
    const onScroll = () => { if (!tick) { tick = true; requestAnimationFrame(upd); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    upd();
  }

  /* ------------------------------------------------------- video affordance */
  function mountPlay() {
    const p = $('[data-play]');
    if (!p) return;
    p.addEventListener('click', () => {
      const v = $('video', p.closest('.pj-hero'));
      if (v) { v.paused ? v.play() : v.pause(); }
    });
  }

  /* -------------------------------------------------- concept → reality */
    /* ------------------------------------------------------ gallery slider */
  /* Auto-playing, swipeable media slider lel project gallery.
     Nafs el design language beta3et ba2i el system: borders ra2i3a, el easing
     curve el moshtarak, mono counter, sehom dayera. El videos by-sho3lo w slide
     beta3hom active, w el auto-advance by-estannahom ykhalso. */
  function mountGallerySlider() {
    const root = $('#galSlider');
    if (!root) return;
    const track = $('#galTrack');
    const slides = $$('.gal-slide', root);
    if (!track || slides.length === 0) return;
    const total = slides.length;
    const nowEl = $('#galNow');
    const dots = $$('.gal-dot', root);
    let index = 0;
    let timer = 0;
    let dragging = false;
    let startX = 0;
    let dx = 0;

    const videos = $$('video[data-gal-video]', root);

    function go(i, user) {
      index = (i + total) % total;
      track.style.transform = `translateX(${-index * 100}%)`;
      dots.forEach((d, j) => d.classList.toggle('on', j === index));
      if (nowEl) nowEl.textContent = String(index + 1).padStart(2, '0');
      videos.forEach((v) => {
        const active = Number(v.dataset.galVideo) === index;
        if (active) v.play().catch(() => {});
        else v.pause();
      });
      restart();
    }

    function next() { go(index + 1); }
    function prev() { go(index - 1); }

    function restart() {
      clearInterval(timer);
      timer = 0;
      if (total <= 1) return;
      const activeVideo = videos.find((v) => Number(v.dataset.galVideo) === index);
      // lamma slide beta3 video sha3'ala, khallih takhlas 2abl el advancing
      if (activeVideo && !activeVideo.paused) {
        activeVideo.addEventListener('ended', next, { once: true });
        // safety net: law play() et-fablat, khalli el slider fdal yet7arrek
        timer = setInterval(next, 15000);
        return;
      }
      timer = setInterval(next, 5000);
    }

    $('#galNext')?.addEventListener('click', next);
    $('#galPrev')?.addEventListener('click', prev);
    dots.forEach((d) => d.addEventListener('click', () => go(Number(d.dataset.galDot))));

    root.addEventListener('mouseenter', () => clearInterval(timer));
    root.addEventListener('mouseleave', restart);

    /* swipe / drag */
    root.addEventListener('pointerdown', (e) => {
      if (total <= 1 || e.button !== 0) return;
      // khalli el arrows / dots t3amel m3a clicks beta3ha — drag hena hay-a5od
      // el pointer w hay-bala3 click events beta3hom
      if (e.target.closest('.gal-nav, .gal-dot')) return;
      dragging = true;
      startX = e.clientX;
      dx = 0;
      clearInterval(timer);
      root.classList.add('dragging');
      root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX;
      track.style.transform = `translateX(calc(${-index * 100}% + ${dx}px))`;
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      root.classList.remove('dragging');
      if (Math.abs(dx) > 50) (dx < 0 ? next : prev)();
      else go(index);
      dx = 0;
    }
    root.addEventListener('pointerup', endDrag);
    root.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { next(); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { prev(); e.preventDefault(); }
    });
    root.addEventListener('pointercancel', endDrag);

    document.addEventListener('visibilitychange', () => (document.hidden ? clearInterval(timer) : restart()));

    go(0);
  }

  function mountCompare() {
    const c = $('#compare'), b = $('#compareB'), bar = $('#compareBar'), knob = $('#compareKnob');
    if (!c) return;
    let down = false;
    const set = (pct) => {
      pct = Math.min(96, Math.max(4, pct));
      b.style.clipPath = `inset(0 0 0 ${pct}%)`;
      bar.style.left = pct + '%';
      knob.style.left = pct + '%';
    };
    const fromEvent = (e) => {
      const r = c.getBoundingClientRect();
      const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      set((x / r.width) * 100);
    };
    const start = (e) => { down = true; fromEvent(e); e.preventDefault(); };
    const move = (e) => { if (down) fromEvent(e); };
    const end = () => { down = false; };
    c.addEventListener('pointerdown', start);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    knob.addEventListener('keydown', (e) => {
      const cur = parseFloat(knob.style.left) || 50;
      if (e.key === 'ArrowLeft') { set(cur - 5); e.preventDefault(); }
      if (e.key === 'ArrowRight') { set(cur + 5); e.preventDefault(); }
    });
    set(50);
  }

  /* ------------------------------------------- 3D modeling stage renderer */
  /* Asset wa7da, arb3a treatments. Mesh arb3a sowar mokhtalefa: nafs el
     projected geometry elly by-render wireframe, solid men gher textures,
     materialed, w fe el akher lit + graded. */
  function mountStages() {
    const cells = $$('[data-stagecanvas]');
    if (!cells.length) return;

    /* shakl basit shabeh bel product: block mat-dawar w chamfered fo2i plinth */
    const geo = buildBlock();

    cells.forEach((cv) => {
      const mode = +cv.dataset.stagecanvas;
      const host = cv.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const ctx = cv.getContext('2d');
      let raf = 0, vis = false;

      function size() {
        const r = host.getBoundingClientRect();
        cv.width = Math.max(1, Math.round(r.width * dpr));
        cv.height = Math.max(1, Math.round(r.height * dpr));
        cv.style.width = r.width + 'px';
        cv.style.height = r.height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { w: r.width, h: r.height };
      }
      let dim = size();

      /* clock wa7da moshtarak 3abr kol el arb3a cells — lazm yban nafs el asset
         fel nafs el la7za, mesh arb3a spins mafish benhom 3elaqa */
      function frame(ts) {
        drawBlock(ctx, dim.w, dim.h, geo, mode, ts / 1000);
        raf = vis ? requestAnimationFrame(frame) : 0;
      }
      const io = new IntersectionObserver((e) => {
        e.forEach((en) => {
          if (en.isIntersecting) {
            en.target.closest('.stage-cell').classList.add('on');
            if (!raf && !REDUCED) { vis = true; raf = requestAnimationFrame(frame); }
            if (REDUCED) drawBlock(ctx, dim.w, dim.h, geo, mode, 1.6);
          } else { vis = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
        });
      }, { rootMargin: '80px' });
      io.observe(host);
      drawBlock(ctx, dim.w, dim.h, geo, mode, 1.6);
      window.addEventListener('resize', () => { dim = size(); drawBlock(ctx, dim.w, dim.h, geo, mode, 1.6); }, { passive: true });
    });
  }

  function buildBlock() {
    /* unit block 3andha chamfer, subdivided 3ashan el wireframe ya7od density */
    const verts = [], faces = [];
    const S = 3; /* subdivisions lel edge kolaha */
    const push = (x, y, z) => { verts.push([x, y, z]); return verts.length - 1; };
    const grid = [];
    for (let i = 0; i <= S; i++) {
      grid[i] = [];
      for (let j = 0; j <= S; j++) grid[i][j] = {};
    }
    /* ebni el 6 faces beta3et cube ka subdivided quads */
    const dirs = [
      ['z', 1], ['z', -1], ['x', 1], ['x', -1], ['y', 1], ['y', -1]
    ];
    dirs.forEach(([axis, s]) => {
      const idx = [];
      for (let i = 0; i <= S; i++) {
        idx[i] = [];
        for (let j = 0; j <= S; j++) {
          const u = (i / S) * 2 - 1, v = (j / S) * 2 - 1;
          let p;
          if (axis === 'z') p = [u, v, s];
          else if (axis === 'x') p = [s, u, v];
          else p = [u, s, v];
          /* chamfer: seb el vertices te3dem 3ala sphere shwaya */
          const L = Math.hypot(p[0], p[1], p[2]);
          const k = 0.20;
          p = p.map((c) => c * (1 - k) + (c / L) * k * 1.35);
          p[1] *= 1.18; /* atwal shwaya men el 3ord — by-ban ka product */
          idx[i][j] = push(p[0], p[1], p[2]);
        }
      }
      for (let i = 0; i < S; i++) {
        for (let j = 0; j < S; j++) {
          faces.push([idx[i][j], idx[i + 1][j], idx[i + 1][j + 1], idx[i][j + 1], axis, s]);
        }
      }
    });
    return { verts, faces };
  }

  function drawBlock(ctx, W, H, geo, mode, t) {
    ctx.clearRect(0, 0, W, H);
    /* background lel stage kol wahda: technical lel wireframe, cinematic lel render */
    if (mode === 0) {
      ctx.fillStyle = '#0a0a0c'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1;
      const g = Math.max(18, Math.min(W, H) / 9);
      for (let x = 0; x < W; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (mode === 3) {
      const gr = ctx.createRadialGradient(W * 0.62, H * 0.24, 0, W * 0.62, H * 0.24, Math.max(W, H));
      gr.addColorStop(0, '#1b1f26'); gr.addColorStop(0.4, '#0d0e12'); gr.addColorStop(1, '#060608');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = mode === 1 ? '#0b0b0e' : '#090a0c'; ctx.fillRect(0, 0, W, H);
    }

    const rot = (REDUCED ? 0.7 : t * 0.28);
    const cx = W / 2, cy = H * 0.53, sc = Math.min(W, H) * 0.235;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const tiltC = Math.cos(-0.42), tiltS = Math.sin(-0.42);
    const L = [0.46, 0.72, -0.52];
    const Ln = Math.hypot(L[0], L[1], L[2]);
    const ld = [L[0] / Ln, L[1] / Ln, L[2] / Ln];

    const P = geo.verts.map(([x, y, z]) => {
      let X = x * ca - z * sa, Z = x * sa + z * ca, Y = y;
      const Y2 = Y * tiltC - Z * tiltS, Z2 = Y * tiltS + Z * tiltC;
      const persp = 3.5 / (3.5 + Z2);
      return { x: cx + X * sc * persp, y: cy - Y2 * sc * persp, z: Z2, sx: X, sy: Y2, sz: Z2 };
    });

    /* ground shadow 3ala el render el mkhallas */
    if (mode === 3) {
      const sg = ctx.createRadialGradient(cx, cy + sc * 1.12, 0, cx, cy + sc * 1.12, sc * 1.5);
      sg.addColorStop(0, 'rgba(0,0,0,.72)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.save(); ctx.translate(cx, cy + sc * 1.12); ctx.scale(1, 0.22); ctx.beginPath();
      ctx.arc(0, 0, sc * 1.5, 0, Math.PI * 2); ctx.fillStyle = sg; ctx.fill(); ctx.restore();
    }

    /* El solid convex w mat-masas 3ala el origin, fa el outward normal beta3et
       el face howa bas et-tigaha beta3et el markaz beta3o. Di orientation-proof,
       mokhtalefa 3an el winding-derived normal (el sett faces beta3o el block
       mesh wound-consistent). El faces ba3dein by-et-painto men ba3d → 2orayeb,
       w da by-shil el 7aga lel culling khales. */
    const polys = geo.faces.map((f) => {
      const [a, b, c, d] = f;
      const pa = P[a], pb = P[b], pc = P[c], pd = P[d];
      const zAvg = (pa.z + pb.z + pc.z + pd.z) / 4;
      const mx = (pa.sx + pb.sx + pc.sx + pd.sx) / 4;
      const my = (pa.sy + pb.sy + pc.sy + pd.sy) / 4;
      const mz = (pa.sz + pb.sz + pc.sz + pd.sz) / 4;
      const nl = Math.hypot(mx, my, mz) || 1;
      const n = [mx / nl, my / nl, mz / nl];
      return { pts: [pa, pb, pc, pd], z: zAvg, n, facing: n[2] < 0 };
    }).sort((a, b) => b.z - a.z);

    polys.forEach((p) => {
      ctx.beginPath();
      p.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();

      if (mode === 0) {
        /* wireframe — el back faces a3tam, 3ashan el depth yfdal mafhoom */
        ctx.strokeStyle = p.facing ? 'rgba(190,225,255,.62)' : 'rgba(190,225,255,.13)';
        ctx.lineWidth = p.facing ? 1 : 1;
        ctx.stroke();
        return;
      }

      /* el ld by-waggah lel key light (fokh 3al yameen, shwaya 3al camera) */
      const ndl = Math.max(0, p.n[0] * ld[0] + p.n[1] * ld[1] + p.n[2] * ld[2]);

      if (mode === 1) {
        /* solid men gher textures — clay */
        const v = Math.round(38 + ndl * 92);
        ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = .6; ctx.stroke();
      } else if (mode === 2) {
        /* material — dark polished, tinted, mafish finishing light lesa */
        const base = 10 + ndl * 44;
        ctx.fillStyle = `rgb(${Math.round(base)},${Math.round(base * 1.04)},${Math.round(base * 1.16)})`;
        ctx.fill();
        if (ndl > 0.72) {
          ctx.fillStyle = `rgba(200,228,255,${((ndl - 0.72) * 0.6).toFixed(3)})`;
          ctx.fill();
        }
      } else {
        /* el final render — material + specular + fresnel + rim */
        const base = 8 + ndl * 40;
        ctx.fillStyle = `rgb(${Math.round(base)},${Math.round(base * 1.05)},${Math.round(base * 1.2)})`;
        ctx.fill();
        const spec = Math.pow(ndl, 8) * 0.9;
        if (spec > 0.01) { ctx.fillStyle = `rgba(255,255,255,${spec.toFixed(3)})`; ctx.fill(); }
        const fres = Math.pow(1 - Math.abs(p.n[2]), 3) * 0.4;
        if (fres > 0.01) { ctx.fillStyle = `rgba(190,222,255,${fres.toFixed(3)})`; ctx.fill(); }
      }
    });

    if (mode === 3) {
      /* el grade: bloom + grain, mat-zayen m3a ba2i el finish beta3et el site */
      const bl = ctx.createRadialGradient(W * 0.62, H * 0.26, 0, W * 0.62, H * 0.26, Math.max(W, H) * 0.6);
      bl.addColorStop(0, 'rgba(200,228,255,.07)'); bl.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = bl; ctx.fillRect(0, 0, W, H); ctx.restore();
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
  }

  /* ---------------------------------------------------------------- form */
  function mountForm() {
    const f = $('#contactForm');
    if (!f) return;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const note = $('#formNote');
      const req = ['name', 'email', 'message'];
      const missing = req.filter((k) => !f.elements[k].value.trim());
      if (missing.length) {
        note.textContent = 'Please complete: ' + missing.join(', ') + '.';
        note.style.color = 'var(--warm)';
        f.elements[missing[0]].focus();
        return;
      }
      note.textContent = 'Validated. No endpoint is connected yet — wire this form to your inbox or CRM to receive submissions.';
      note.style.color = 'var(--ink-2)';
    });
  }

  /* ============================================================== SHELL */
  function buildShell() {
    /* nav */
    $('#navLinks').innerHTML = NAV.map((n) => `<li><a href="${esc(n.href)}"${n.mega ? ' data-mega' : ''}>${esc(n.label)}</a></li>`).join('');

    /* mega menu */
    $('#megaInner').innerHTML = MEGA.map((g) => `
      <div class="mega-col">
        <h4>${esc(g.group)}</h4>
        <ul>${g.items.map((id) => {
          const s = svc(id);
          return `<li><a href="#/services/${esc(s.id)}"><em>${esc(s.num)}</em>${esc(s.title)}</a></li>`;
        }).join('')}</ul>
      </div>`).join('') + `
      <div class="mega-col">
        <h4>Additional Capabilities</h4>
        <p class="mega-note">${CAPABILITIES.map((c) => esc(c.title)).join(' · ')}</p>
        <div style="margin-top:1.3rem"><a class="btn" href="#/services">All Services <i>↗</i></a></div>
      </div>`;

    /* mobile menu */
    $('#mobile').innerHTML =
      NAV.map((n) => `<a href="${esc(n.href)}">${esc(n.label)}</a>`).join('') +
      `<div class="mobile-sub">${SERVICES.map((s) => `<a href="#/services/${esc(s.id)}">${esc(s.title)}</a>`).join('')}</div>`;

    /* footer */
    $('#footAbout').textContent = COMPANY.intro;
    $('#footNav').innerHTML = NAV.map((n) => `<li><a href="${esc(n.href)}">${esc(n.label)}</a></li>`).join('');
    $('#footServices').innerHTML = SERVICES.map((s) => `<li><a href="#/services/${esc(s.id)}">${esc(s.title)}</a></li>`).join('');
    const c = COMPANY.contact;
    $('#footContact').innerHTML = c.placeholder
      ? `<div class="fi" style="color:var(--ink-4)">Email — not supplied</div>
         <div class="fi" style="color:var(--ink-4)">Phone — not supplied</div>
         <div class="fi">${esc(c.city)}</div>`
      : `<a class="fi" href="mailto:${esc(c.email)}">${esc(c.email)}</a>
         <a class="fi" href="tel:${esc(c.phone)}">${esc(c.phone)}</a>
         <div class="fi">${esc(c.city)}</div>`;
    $('#footSocial').innerHTML = c.social.map((s) =>
      `<a href="${esc(s.url || '#/contact')}" aria-label="${esc(s.label)}"${s.url ? ' target="_blank" rel="noopener"' : ''}>${esc(s.label[0])}</a>`
    ).join('');
    $('#year').textContent = new Date().getFullYear();
  }

  /* ---------------------------------------------------------- nav scroll */
  function mountNavScroll() {
    const nav = $('#nav');
    const upd = () => nav.classList.toggle('solid', window.scrollY > 24);
    window.addEventListener('scroll', upd, { passive: true });
    upd();
  }

  /* ------------------------------------------------------------- menus */
  function closeMenus() {
    $('#mega').classList.remove('open');
    $('#mega').setAttribute('aria-hidden', 'true');
    $('#mobile').classList.remove('open');
    $('#mobile').setAttribute('aria-hidden', 'true');
    $('#burger').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
    document.body.style.overflow = '';
  }

  function mountMenus() {
    const mega = $('#mega'), nav = $('#nav');
    let over = false;
    const openMega = () => { mega.classList.add('open'); mega.setAttribute('aria-hidden', 'false'); };
    const closeMega = () => { if (!over) { mega.classList.remove('open'); mega.setAttribute('aria-hidden', 'true'); } };

    document.addEventListener('mouseover', (e) => {
      const trigger = e.target.closest('[data-mega]');
      const inMega = e.target.closest('#mega');
      if (trigger || inMega) { over = true; openMega(); }
      else if (over) { over = false; setTimeout(closeMega, 120); }
    });
    nav.addEventListener('focusin', (e) => { if (e.target.closest('[data-mega]')) openMega(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });

    $('#burger').addEventListener('click', () => {
      const m = $('#mobile');
      const open = !m.classList.contains('open');
      m.classList.toggle('open', open);
      m.setAttribute('aria-hidden', String(!open));
      $('#burger').setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('menu-open', open);
      document.body.style.overflow = open ? 'hidden' : '';
    });
    $('#mobile').addEventListener('click', (e) => { if (e.target.closest('a')) closeMenus(); });
  }

  /* ------------------------------------------------------------- cursor */
  function mountCursor() {
    if (REDUCED || window.matchMedia('(hover:none),(pointer:coarse)').matches) return;
    const cur = $('#cursor'), lab = $('#cursorLabel');
    let x = window.innerWidth / 2, y = window.innerHeight / 2, tx = x, ty = y;

    const loop = () => {
      x += (tx - x) * 0.22; y += (ty - y) * 0.22;
      cur.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      requestAnimationFrame(loop);
    };
    loop();

    document.addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; cur.style.opacity = '1'; cur.classList.remove('hide'); });
    document.addEventListener('pointerleave', () => cur.classList.add('hide'));

    const setState = (el) => {
      cur.className = 'cursor';
      if (!el) { lab.textContent = ''; return; }
      if (el.matches('[data-view]')) { cur.classList.add('view'); lab.textContent = 'View Project ↗'; }
      else if (el.matches('[data-play]')) { cur.classList.add('play'); lab.textContent = 'Play'; }
      else if (el.matches('[data-cta]')) { cur.classList.add('cta'); lab.textContent = '↗'; }
      else { cur.classList.add('link'); lab.textContent = ''; }
    };
    const SEL = '[data-view],[data-play],[data-cta],a,button,input,select,textarea';
    document.addEventListener('pointerover', (e) => {
      const el = e.target.closest(SEL);
      setState(el);
    });
    document.addEventListener('pointerout', (e) => {
      if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest(SEL)) setState(null);
    });
  }

  /* ------------------------------------------------------------- loader */
  function mountLoader() {
    const l = $('#loader'), fill = $('#loaderFill');
    const bg = $('#loaderBg');
    let bgInst = null;
    const done = () => {
      l.classList.add('done');
      setTimeout(() => { if (bgInst) bgInst.destroy(); l.remove(); }, 800);
    };
    if (REDUCED) { done(); return; }
    /* el brand key visual wara el mark — nafs el composition beta3et el brand book */
    if (bg && V) bgInst = V.renderVisual(bg, { visual: 'signature', k: 'loader' });
    requestAnimationFrame(() => { fill.style.width = '100%'; });
    const finish = () => setTimeout(done, 220);
    if (document.readyState === 'complete') setTimeout(finish, 780);
    else window.addEventListener('load', () => setTimeout(finish, 620));
    setTimeout(done, 2600); /* hard cap — omr ma n7abes el user wara loader */
  }

  /* ================================================================ BOOT */
  function boot() {
    buildShell();
    mountNavScroll();
    mountMenus();
    mountCursor();
    mountLoader();
    window.addEventListener('hashchange', navigate);
    navigate();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
