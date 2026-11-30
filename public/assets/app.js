// Unbork page script: the home check, the sample reports, the Unborked
// dashboard and the sign-in page. Everything is built with DOM methods, never
// innerHTML with anything from the network, so text from a scanned site can
// never run as code on this page.
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const PAGE = document.body.dataset.page || 'home';

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const svg = (path) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = path; // fixed markup written here, never data
    return s;
  };
  const lockIcon = () => svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const keep = {
    get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch { /* private mode */ } },
  };
  const when = (iso) => { try { return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const day = (iso) => { try { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); } catch { return ''; } };

  // Header border once the page scrolls.
  const top = $('#top');
  if (top) {
    const onScroll = () => top.classList.toggle('scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  // The owner's preview key arrives in the address fragment (#preview=...),
  // which browsers never send to any server, and is kept in this tab only.
  const frag = /(?:^#|&)preview=([A-Za-z0-9_-]{24,128})/.exec(location.hash);
  if (frag) { store.set('unbork:preview', frag[1]); history.replaceState(null, '', location.pathname + location.search); }
  const previewKey = () => store.get('unbork:preview');

  function copyButton(text, label = 'Copy') {
    const btn = h('button', { class: 'btn ghost copy', type: 'button', text: label });
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
      catch { btn.textContent = 'Select and copy'; }
      setTimeout(() => { btn.textContent = label; }, 2400);
    });
    return btn;
  }

  // Tabs: one row of buttons, one panel showing at a time. Arrow keys move
  // between tabs, as screen reader users expect.
  let tabSeq = 0;
  function tabs(list, { label = 'Sections', className = '' } = {}) {
    const id = `t${++tabSeq}`;
    const bar = h('div', { class: 'tabbar', role: 'tablist', 'aria-label': label });
    const panels = h('div', { class: 'tabpanels' });
    const buttons = [];
    const show = (i, focus) => {
      buttons.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; });
      [...panels.children].forEach((p, j) => { p.hidden = i !== j; });
      if (focus) buttons[i].focus();
    };
    list.filter(Boolean).forEach((t, i) => {
      const b = h('button', { class: 'tab', type: 'button', role: 'tab', id: `${id}-b${i}`, 'aria-controls': `${id}-p${i}` }, t.label, t.count != null ? h('span', { class: 'tab-n', text: String(t.count) }) : null);
      b.addEventListener('click', () => show(i));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); show((i + 1) % buttons.length, true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); show((i - 1 + buttons.length) % buttons.length, true); }
      });
      buttons.push(b); bar.append(b);
      panels.append(h('div', { class: 'tabpanel', role: 'tabpanel', id: `${id}-p${i}`, 'aria-labelledby': `${id}-b${i}` }, t.body));
    });
    show(0);
    const box = h('div', { class: `tabs ${className}` }, bar, panels);
    box.showTab = (i) => show(i);
    return box;
  }

  // ---------------------------------------------------------------------
  // The report
  // ---------------------------------------------------------------------
  const LEVEL = { red: 'Fix now', amber: 'Fix soon', info: 'Worth knowing' };
  const TAG = { red: 't-red', amber: 't-amber', info: 't-info', green: 't-green' };
  const STATUS = { red: 'Fix now', amber: 'Fix soon', green: 'Clear' };
  const ICON = (id) => h('span', { class: `ic ic-${id}`, 'aria-hidden': 'true' });
  const tag = (level) => h('span', { class: `s-tag ${TAG[level] || 't-info'}`, text: LEVEL[level] || 'Worth knowing' });

  function verdictLine(r) {
    const clear = r.areas.filter((a) => a.status === 'green').length;
    const red = r.items.filter((i) => i.level === 'red').length;
    const amber = r.items.filter((i) => i.level === 'amber').length;
    const lead = `${clear} of ${r.areas.length} areas clear.`;
    if (red) return `${lead} ${plural(red, 'thing', 'things')} to fix today.`;
    if (amber) return `${lead} ${plural(amber, 'thing', 'things')} to fix soon.`;
    return `${lead} Nothing to fix.`;
  }

  // When the AI verdict is off or failed, a plain one built from the report.
  function plainVerdict(r) {
    const first = r.items.find((i) => i.level === 'red') || r.items.find((i) => i.level === 'amber');
    if (!first) return 'Nothing visible from outside needs fixing. The notes below are worth a look before you launch.';
    return `Start here: ${first.headline.replace(/\.$/, '')}. Each problem below says why it matters and where we found it.`;
  }

  function ghost() {
    const widths = ['82%', '64%', '91%'];
    return h('div', { class: 'locked' },
      h('div', { class: 'ghost-text', 'aria-hidden': 'true' }, widths.map((w) => { const s = h('span'); s.style.setProperty('--w', w); return s; })),
      h('div', { class: 'over' }, h('span', {}, lockIcon(), 'How to fix it, with a prompt to paste, comes with Launch')));
  }

  function fix(f) {
    const block = h('div', { class: 'fix' }, h('h5', { text: 'How to fix it' }));
    if (Array.isArray(f.steps) && f.steps.length) block.append(h('ol', { class: 'fix-steps' }, f.steps.map((t) => h('li', { text: t }))));
    if (typeof f.prompt === 'string' && f.prompt.trim()) {
      block.append(h('h5', { text: 'Paste this into your builder' }),
        h('pre', { class: 'prompt' }, h('code', { text: f.prompt })),
        copyButton(f.prompt, 'Copy the prompt'));
    }
    return block;
  }

  // How the site looks in Google or in a shared link, drawn from its own tags.
  function preview(p) {
    if (!p || typeof p !== 'object') return null;
    let host = '';
    try { host = new URL(p.url).hostname; } catch { /* left blank */ }
    const or = (t, empty) => t ? h('span', { text: t }) : h('span', { class: 'empty', text: empty });
    if (p.type === 'search') {
      return h('div', { class: 'serp', 'aria-label': 'How your site appears in Google' },
        h('span', { class: 'serp-url', text: host }),
        h('span', { class: 'serp-title' }, or(p.title, 'No title')),
        h('span', { class: 'serp-desc' }, or(p.description, 'No description: Google picks some text from the page')));
    }
    if (p.type === 'share') {
      const img = { ok: ['ok', 'Your picture'], builder: ['builder', 'Your builder’s default picture'], broken: ['', 'Picture does not load'], none: ['', 'No picture'] }[p.image] || ['', 'No picture'];
      return h('div', { class: 'share', 'aria-label': 'How a shared link to your site looks' },
        h('div', { class: `share-img ${img[0]}`, text: img[1] }),
        h('div', { class: 'share-txt' }, h('span', { text: host }), h('b', {}, or(p.title, 'No title')), or(p.description, 'No description')));
    }
    return null;
  }

  function finding(i, opts) {
    const card = h('article', { class: `finding lv-${i.level}`, id: `f-${i.id}` });
    card.append(h('div', { class: 'f-head' }, tag(i.level), h('h4', { text: i.headline })));
    const body = h('div', { class: 'f-body' }, h('p', { class: 'plain', text: i.plain }));
    const pv = preview(i.preview);
    if (pv) body.append(pv);
    if (Array.isArray(i.list) && i.list.length) body.append(h('ul', { class: 'list' }, i.list.map((t) => h('li', { text: t }))));
    card.append(body);

    // Supporting detail, folded: where it was found, and the official rule.
    const more = [];
    const where = (i.where || []).filter(Boolean);
    const keys = i.keys || [];
    if (where.length || keys.length) more.push(h('details', {}, h('summary', { text: 'Where we found it' }), h('ul', { class: 'where' }, where.map((w) => h('li', { text: w })), keys.map((k) => h('li', { text: `Key starts ${k}` })))));
    for (const s of i.sources || []) {
      let link = null;
      try { const u = new URL(s.url); if (u.protocol === 'https:') link = h('a', { href: u.toString(), target: '_blank', rel: 'noopener noreferrer', text: 'Read the official source' }); } catch { /* skip a bad link */ }
      more.push(h('details', {}, h('summary', { text: `The rule: ${s.law}` }), h('div', { class: 'law' }, h('p', { text: s.says }), h('p', { class: 'applies', text: s.applies }), link && h('p', {}, link))));
    }
    if (typeof i.guide === 'string' && /^\/guides\/[a-z0-9-]+$/.test(i.guide)) more.push(h('p', { class: 'guide-link' }, h('a', { href: i.guide, text: 'Read the guide to this one' })));
    if (more.length) card.append(h('div', { class: 'f-more' }, more));

    if (i.fix) card.append(fix(i.fix));
    else if (i.fixReady && i.level !== 'info' && !(opts && opts.noGhost)) card.append(ghost());
    return card;
  }

  function areaTiles(areas) {
    return h('ul', { class: 'areas', 'aria-label': 'Areas' }, areas.map((a) => {
      const n = (a.red || 0) + (a.amber || 0);
      return h('li', {}, h('a', { class: `a-${a.status}`, href: `#area-${a.id}` }, ICON(a.id), h('b', { text: a.name }), h('em', { text: n ? `${STATUS[a.status]} · ${n}` : 'Clear' })));
    }));
  }

  function fixFirst(r) {
    const serious = r.items.filter((i) => i.level !== 'info');
    if (!serious.length) return h('p', { class: 'clear', text: 'Nothing needs fixing. The notes further down are worth a look before you launch.' });
    const name = Object.fromEntries(r.areas.map((a) => [a.id, a.name]));
    return h('ol', { class: 'todo' }, serious.map((i, n) => h('li', {},
      h('a', { href: `#f-${i.id}` }, h('span', { class: 'todo-n', text: String(n + 1) }), h('span', { class: 'todo-t', text: i.headline }), h('span', { class: 'todo-a', text: name[i.area] || '' }), tag(i.level)))));
  }

  function areaSection(a, items, opts) {
    const mine = items.filter((i) => i.area === a.id);
    const serious = mine.filter((i) => i.level !== 'info');
    const advice = mine.filter((i) => i.level === 'info');
    return h('section', { class: 'r-area', id: `area-${a.id}` },
      h('header', { class: 'r-area-head' }, ICON(a.id), h('h3', { text: a.name }), h('span', { class: 'r-area-q', text: a.asks }), h('span', { class: `s-tag ${TAG[a.status]}`, text: serious.length ? plural(serious.length, 'to fix', 'to fix') : 'Clear' })),
      serious.length ? serious.map((i) => finding(i, opts)) : h('p', { class: 'clear', text: 'Nothing to fix here.' }),
      advice.length ? h('details', { class: 'advice' }, h('summary', { text: `${plural(advice.length, 'more thing', 'more things')} worth knowing` }), advice.map((i) => finding(i, opts))) : null);
  }

  // opts: { embedded: no header actions; sample: fixed example }
  function renderReport(r, opts = {}) {
    const areas = Array.isArray(r.areas) ? r.areas : [];
    const clear = areas.filter((a) => a.status === 'green').length;
    const pct = areas.length ? Math.round((clear / areas.length) * 5) * 20 : 0;
    const actions = [];
    if (!opts.embedded) {
      const save = h('button', { class: 'btn ghost', type: 'button', text: 'Save as PDF' });
      save.addEventListener('click', () => window.print());
      actions.push(save);
      if (opts.sample) actions.push(h('a', { class: 'btn ghost', href: '/', text: 'Check your own site' }));
      else {
        const again = h('button', { class: 'btn ghost', type: 'button', text: 'Check another site' });
        again.addEventListener('click', () => { const input = $('#url'); if (input) { input.value = ''; input.focus(); } window.scrollTo({ top: 0 }); });
        actions.push(again);
      }
    }
    const setup = r.setup && (r.setup.hostName || r.setup.builderName) ? [r.setup.builderName && `Built with ${r.setup.builderName}`, r.setup.hostName && `published on ${r.setup.hostName}`].filter(Boolean).join(', ') : '';
    const verdictText = r.ai && r.ai.text ? r.ai.text : plainVerdict(r);

    const head = h('header', { class: 'rpt-head' },
      h('div', { class: `ring p${pct}`, role: 'img', 'aria-label': `${clear} of ${areas.length} areas clear` }, h('b', {}, String(clear), h('small', { text: `/${areas.length}` }))),
      h('div', { class: 'rpt-title' },
        h('p', { class: 'kicker', text: opts.kicker || 'Your report' }),
        h('h2', { tabindex: '-1', class: 'r-title', id: opts.embedded ? null : 'report-title', text: verdictLine(r) }),
        h('p', { class: 'muted rpt-meta' }, h('code', { text: r.finalUrl || r.url }), ` · ${when(r.checkedAt)}`, setup ? ` · ${setup}` : '')),
      actions.length ? h('div', { class: 'r-actions' }, actions) : null);

    const verdict = h('div', { class: 'ai-box' },
      h('p', { class: 'ai-label', text: r.ai && r.ai.text ? 'Verdict, written by AI for this site' : 'Verdict' }),
      h('p', { text: verdictText }));

    const serious = r.items.filter((i) => i.level !== 'info').length;
    return h('div', { class: 'rpt' },
      head,
      areaTiles(areas),
      verdict,
      h('section', { class: 'rpt-sec' }, h('h3', { class: 'rpt-h', text: serious ? `Fix these first (${serious})` : 'Fix these first' }), fixFirst(r)),
      h('section', { class: 'rpt-sec' }, h('h3', { class: 'rpt-h', text: 'Everything we found, by area' }), areas.map((a) => areaSection(a, r.items, opts))),
      h('div', { class: 'r-more' },
        r.safe && r.safe.length ? h('details', {}, h('summary', { text: `What is fine (${r.safe.length})` }), h('ul', { class: 'safe-list' }, r.safe.map((t) => h('li', { text: t })))) : null,
        r.notes && r.notes.length ? h('details', {}, h('summary', { text: `What we could not check (${r.notes.length})` }), h('ul', { class: 'note-list' }, r.notes.map((t) => h('li', { text: t })))) : null));
  }

  // ---------------------------------------------------------------------
  // The launch pack
  // ---------------------------------------------------------------------
  function copyable(label, text) {
    if (!text) return null;
    return h('div', { class: 'copyable' }, h('span', { class: 'lbl', text: label }), String(text), copyButton(String(text)));
  }

  function renderPack(p, { sample } = {}) {
    const people = p.people || {};
    const leads = Array.isArray(people.leads) ? people.leads.filter((l) => l && (/^https:\/\//.test(l.url || '') || (sample && l.example))) : [];
    const sec = (title, ...kids) => { const k = kids.flat().filter(Boolean); return k.length ? h('section', { class: 'pk-sec' }, h('h4', { text: title }), k) : null; };

    const peopleTab = h('div', {},
      leads.length
        ? [h('p', { class: 'muted', text: 'Recent public threads where someone asks for what your app does, found by live search. Read each one before you reply, answer their question first, and post as yourself.' }),
          leads.map((l) => h('div', { class: 'lead' },
            h('p', { class: 'lead-where' }, h('strong', { text: l.where || 'Thread' }), ' · ', l.example ? h('span', { class: 'muted', text: 'In your pack, a link to the real thread' }) : h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow', text: 'Open the thread' })),
            h('p', { class: 'lead-ask', text: l.asks || '' }),
            l.fit ? h('p', { class: 'muted', text: `Why it fits: ${l.fit}` }) : null,
            copyable('A reply to start from', l.reply)))]
        : h('p', { class: 'muted', text: people.searched ? 'We searched and found no recent threads that truly fit your app. That is common for a new idea. Run the searches below each week.' : 'The search did not come through this time. Write the pack again to try once more.' }),
      Array.isArray(people.watch) && people.watch.length ? sec('Search these each week', h('ul', {}, people.watch.map((t) => h('li', { text: t })))) : null);

    const wordsTab = h('div', {},
      sec('In one sentence', copyable('Positioning', p.positioning)),
      p.search && sec('For Google', copyable('Page title', p.search.title), copyable('Meta description', p.search.description)),
      p.share && sec('For shared links', copyable('Preview title', p.share.title), copyable('Preview text', p.share.description), copyable('Preview image idea', p.share.imageIdea)),
      p.hero && sec('Your first screen', copyable('Headline', p.hero.headline), copyable('Line under it', p.hero.subhead), copyable('Button', p.hero.cta)),
      p.listing && sec('For directory listings', copyable('Tagline', p.listing.tagline), copyable('Short description', p.listing.short), copyable('Tags', Array.isArray(p.listing.tags) ? p.listing.tags.join(', ') : '')));

    const whereTab = h('div', {},
      Array.isArray(p.places) && p.places.length ? h('ul', { class: 'places' }, p.places.map((x) => h('li', {}, h('strong', { text: x.name }), h('span', { text: ` ${x.why || ''}` }), x.tip ? h('span', { class: 'muted tip', text: `Tip: ${x.tip}` }) : null))) : null,
      h('p', { class: 'muted', text: 'Read each community’s rules before you post. Many ban links in the post itself.' }),
      Array.isArray(p.searchTerms) && p.searchTerms.length ? sec('Find niche communities by searching for', h('ul', {}, p.searchTerms.map((t) => h('li', { text: t })))) : null);

    const posts = p.posts || {};
    const postsTab = h('div', {},
      posts.productHunt && copyable('Product Hunt tagline', posts.productHunt.tagline),
      posts.productHunt && copyable('Product Hunt first comment', posts.productHunt.firstComment),
      posts.showHN && copyable('Show HN title', posts.showHN.title),
      posts.showHN && copyable('Show HN text', posts.showHN.text),
      posts.reddit && copyable(`Reddit post${posts.reddit.subreddit ? ` (${posts.reddit.subreddit})` : ''}`, `${posts.reddit.title || ''}\n\n${posts.reddit.body || ''}`),
      Array.isArray(posts.x) ? posts.x.map((t, n) => copyable(`X post ${n + 1}`, t)) : null,
      posts.linkedin && copyable('LinkedIn', posts.linkedin));

    const planTab = h('div', {},
      Array.isArray(p.fixFirst) && p.fixFirst.length ? sec('Fix these first', h('ol', {}, p.fixFirst.map((t) => h('li', { text: t })))) : null,
      Array.isArray(p.plan) && p.plan.length ? sec('Day by day', h('ol', { class: 'days' }, p.plan.map((d) => h('li', {}, h('strong', { text: d.day || '' }), h('span', { text: d.do || '' }))))) : null);

    const box = h('div', { class: 'pack-out' }, tabs([
      { label: 'People asking', count: leads.length, body: peopleTab },
      { label: 'Your words', body: wordsTab },
      { label: 'Where to launch', body: whereTab },
      { label: 'Posts', body: postsTab },
      { label: '14-day plan', body: planTab },
    ], { label: 'Launch pack' }));
    if (!p.complete) box.append(h('p', { class: 'muted', text: 'Part of your pack did not come through. Write it again to get the rest.' }));
    return box;
  }

  function packForm({ onSubmit, prefill = {} }) {
    const about = h('textarea', { name: 'about', required: true, maxlength: '400', placeholder: 'A shift-planning app for small cafés. Staff swap shifts on their phone and the owner approves.' });
    const audience = h('input', { name: 'audience', maxlength: '300', placeholder: 'Café owners with under 20 staff' });
    const market = h('input', { name: 'market', maxlength: '120', placeholder: 'UK and India' });
    about.value = prefill.about || ''; audience.value = prefill.audience || ''; market.value = prefill.market || '';
    const go = h('button', { class: 'btn primary', type: 'submit', text: 'Write my launch pack' });
    const status = h('p', { class: 'muted', role: 'status' });
    const form = h('form', { class: 'pack-form' },
      h('label', {}, 'What does your app do?', h('span', { text: 'One or two sentences, in your own words.' }), about),
      h('div', { class: 'pack-row' }, h('label', {}, 'Who is it for?', audience), h('label', {}, 'Where are your users?', market)),
      h('div', {}, go), status);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (about.value.trim().length < 10) { status.textContent = 'Tell us in a sentence what your app does.'; about.focus(); return; }
      go.disabled = true; go.textContent = 'Searching and writing… about a minute'; status.textContent = '';
      const err = await onSubmit({ about: about.value, audience: audience.value, market: market.value });
      if (err) status.textContent = err;
      go.disabled = false; go.textContent = 'Write my launch pack';
    });
    return form;
  }

  // ---------------------------------------------------------------------
  // Chat
  // ---------------------------------------------------------------------
  function chatPanel({ messages = [], left, limit, send, sample }) {
    const list = h('div', { class: 'chat-log', 'aria-live': 'polite' });
    const counter = h('span', { class: 'chat-left' });
    const setLeft = (n) => { counter.textContent = n == null ? '' : `${n} of ${limit} left`; };
    const add = (role, text) => { list.append(h('div', { class: `msg ${role === 'user' ? 'me' : 'ai'}`, text })); list.scrollTop = list.scrollHeight; };
    messages.forEach((m) => add(m.role, m.text));
    if (!messages.length) list.append(h('p', { class: 'muted chat-empty', text: 'Ask anything about your report: what a problem means, how to do a step, or what to post first.' }));
    setLeft(left);
    const input = h('textarea', { rows: '2', maxlength: '1200', placeholder: sample ? 'Chat is switched off in the sample' : 'Ask about your site…', 'aria-label': 'Your question' });
    const btn = h('button', { class: 'btn primary', type: 'submit', text: 'Send' });
    if (sample) { input.disabled = true; btn.disabled = true; }
    const status = h('p', { class: 'muted chat-status', role: 'status' });
    const form = h('form', { class: 'chat-form' }, input, btn);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (q.length < 2 || !send) return;
      const empty = list.querySelector('.chat-empty'); if (empty) empty.remove();
      add('user', q); input.value = ''; btn.disabled = true; status.textContent = 'Thinking…';
      const res = await send(q);
      btn.disabled = false; status.textContent = '';
      if (res.answer) { add('assistant', res.answer); if (res.left != null) setLeft(res.left); }
      else status.textContent = res.error || 'No answer came back. Try again.';
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
    return h('aside', { class: 'chat', 'aria-label': 'Ask about your report' },
      h('div', { class: 'chat-head' }, h('b', { text: 'Ask about your report' }), counter),
      list, form, status);
  }

  // ---------------------------------------------------------------------
  // The Unborked dashboard (also the sample's second report)
  // ---------------------------------------------------------------------
  function checkItem(c, open) {
    const g = c.guide || {};
    const done = c.status === 'done';
    const statusText = done ? `Confirmed by re-check, ${day(c.confirmedAt)}` : c.reopenedAt ? 'Came back on the last check' : g.minutes ? `About ${g.minutes} minutes` : 'To do';
    const body = h('div', { class: 'guide' },
      g.setup ? h('p', { class: 'guide-for' }, 'Written for your setup: ', h('strong', { text: g.setup })) : null,
      g.note ? h('p', { class: 'guide-note', text: g.note }) : null,
      Array.isArray(g.steps) ? h('ol', { class: 'guide-steps' }, g.steps.map((s) => h('li', {}, ...s.split('\n').map((line, i) => (i ? [h('br'), h('code', { text: line })] : line))))) : null,
      g.prompt ? h('div', { class: 'guide-prompt' }, h('p', { class: 'guide-label', text: 'Paste this into your builder' }), h('pre', { class: 'prompt' }, h('code', { text: g.prompt })), copyButton(g.prompt, 'Copy the prompt')) : null,
      g.confirm ? h('p', { class: 'guide-check' }, h('strong', { text: 'How we confirm it: ' }), g.confirm) : null);
    return h('li', { class: `ck-item${done ? ' is-done' : ''}` },
      h('details', { open: open || null },
        h('summary', {},
          h('span', { class: `ck${done ? ' done' : ''}`, 'aria-label': done ? 'Done' : 'To do' }),
          h('span', { class: 'ck-main' }, h('span', { class: 'ck-title', text: g.task || c.headline }), h('span', { class: 'ck-status', text: statusText })),
          h('span', { class: `ck-kind ${c.required ? 'req' : ''}`, text: c.required ? (c.level === 'red' ? 'Fix now' : 'Fix soon') : 'Recommended' })),
        body));
  }

  function renderDashboard(plan, { sample = false, api = null } = {}) {
    const root = h('div', { class: 'dash' });
    const draw = (p) => {
      const list = p.checklist || [];
      const req = p.required || 0;
      const pct = req ? Math.round((p.done / req) * 100) : 100;
      const recheck = h('button', { class: 'btn primary', type: 'button', text: 'Re-check now' });
      const msg = h('p', { class: 'muted dash-msg', role: 'status' });
      if (sample || !p.active) recheck.disabled = true;
      recheck.addEventListener('click', async () => {
        if (!api) return;
        recheck.disabled = true; recheck.textContent = 'Checking your site…'; msg.textContent = '';
        const res = await api('POST', { action: 'recheck' });
        if (res.plan) { draw(res.plan); if (!res.ok) root.querySelector('.dash-msg').textContent = res.error || ''; return; }
        recheck.disabled = false; recheck.textContent = 'Re-check now'; msg.textContent = res.error || 'That did not work. Try again.';
      });

      const head = h('header', { class: 'dash-head' },
        h('div', {},
          h('p', { class: 'kicker' }, 'Unborked', ' · ', h('code', { text: p.site })),
          h('h2', { class: 'r-title', text: p.unborkedAt ? 'Unborked. Every required check passes.' : `${p.done} of ${req} confirmed` }),
          h('p', { class: 'muted', text: [p.active ? `${plural(p.daysLeft, 'day', 'days')} left` : 'Plan ended', p.lastCheck ? `last checked ${when(p.lastCheck)}` : null, p.email ? `sign-in links go to ${p.email}` : null].filter(Boolean).join(' · ') })),
        h('div', { class: 'dash-actions' }, recheck, msg));

      const bar = h('div', { class: 'progress', role: 'img', 'aria-label': `${p.done} of ${req} required items confirmed` },
        h('div', { class: 'bar-track' }, (() => { const f = h('span', { class: 'bar-fill' }); f.style.width = `${pct}%`; return f; })()));

      const status = p.unborkedAt
        ? h('div', { class: 'unb-badge on' }, h('span', { class: 'ck done', 'aria-hidden': 'true' }), h('div', {}, h('b', { text: 'Unborked' }), h('span', { text: `${p.site} passed every Unbork check on ${day(p.unborkedAt)}.` })))
        : h('div', { class: 'unb-badge' }, h('span', { class: 'ck', 'aria-hidden': 'true' }), h('div', {}, h('b', { text: 'Unborked status' }), h('span', { text: `Shows here, with the date, once every item marked Fix now or Fix soon is confirmed.` })));

      const todo = list.filter((c) => c.status !== 'done');
      const done = list.filter((c) => c.status === 'done');
      const firstOpen = todo.length ? todo[0].id : null;
      const checklist = h('div', {},
        todo.length ? h('ol', { class: 'checklist' }, todo.map((c) => checkItem(c, c.id === firstOpen))) : h('p', { class: 'clear', text: 'Nothing left to do. Re-check any time to confirm it stays that way.' }),
        done.length ? h('details', { class: 'done-list' }, h('summary', { text: `Done (${done.length})` }), h('ol', { class: 'checklist' }, done.map((c) => checkItem(c, false)))) : null);

      const reportTab = p.report ? renderReport(p.report, { embedded: true, kicker: 'Latest report', noGhost: true }) : h('p', { class: 'muted', text: 'Your first report appears here after the first check.' });

      let packTab;
      if (p.pack) {
        packTab = h('div', {}, h('p', { class: 'muted', text: p.nextPackAt && !sample ? `Written ${day(p.packAt)}. A fresh pack, with new people asking, from ${day(p.nextPackAt)}.` : 'A fresh pack, with new people asking, once a week.' }), renderPack(p.pack, { sample }));
      } else if (sample) {
        packTab = h('p', { class: 'muted', text: 'The launch pack appears here.' });
      } else {
        packTab = h('div', {}, h('p', { class: 'muted', text: 'Tell us three things and we write your launch: people asking for what you built, where to post, every post, and a 14-day plan. You can write a fresh one every week.' }),
          packForm({ onSubmit: async (v) => { const res = await api('POST', { action: 'pack', ...v }); if (res.plan) { draw(res.plan); return res.ok ? null : res.error; } return res.error || 'We could not write your pack just now.'; } }));
      }

      const main = h('div', { class: 'dash-main' }, tabs([
        { label: 'Checklist', count: todo.length, body: h('div', {}, bar, checklist) },
        { label: 'Report', body: reportTab },
        { label: 'Launch pack', body: packTab },
      ], { label: 'Your plan' }));

      const chat = chatPanel({
        messages: (p.chat && p.chat.messages) || [],
        left: p.chat ? p.chat.limit - p.chat.used : null,
        limit: p.chat ? p.chat.limit : 0,
        sample,
        send: api ? async (q) => { const res = await api('CHAT', { message: q }); return res.ok ? { answer: res.answer, left: res.left } : { error: res.error }; } : null,
      });

      root.replaceChildren(head, status, h('div', { class: 'dash-grid' }, main, chat),
        h('div', { class: 'also-grid' },
          h('div', {}, h('b', { text: 'Weekly check' }), h('p', { text: 'Every week we check your site again and email you only if something new breaks.' })),
          h('div', {}, h('b', { text: 'New people every week' }), h('p', { text: 'Write a fresh launch pack each week for a new search of people asking for your app.' })),
          h('div', {}, h('b', { text: 'Your plan' }), h('p', { text: 'One site for 30 days. Nothing renews by itself, and the checklist stays readable for 30 days after.' }))));
    };
    draw(plan);
    return root;
  }

  // ---------------------------------------------------------------------
  // After a report on the home page: buy, or the paid extras
  // ---------------------------------------------------------------------
  const PAID_NOTE = {
    yes: 'Payment received. Here is your full report, with the fix steps and prompts. You can re-check this address free for the next seven days.',
    late: 'Payment received. Your fixes take a few seconds to register. Run the check again and they will be there.',
    no: 'The payment was not completed, so nothing has been charged.',
    bad: 'We could not confirm that payment. If money has left your account, write to us with the payment reference and we will put it right.',
    off: 'Paid plans are not on sale yet, so nothing has been charged.',
  };

  function buyBlock(r) {
    const full = r.full || {};
    if (full.unlocked && !previewKey()) {
      return h('div', { class: 'unlock paid' }, h('div', {}, h('h3', { text: 'Your fixes are unlocked.' }),
        h('p', { text: 'Every fix above is yours to keep. Re-check this address free for seven days from when you paid, to confirm each fix worked.' })));
    }
    const url = r.url || r.finalUrl;
    const n = full.fixes || 0;
    const say = h('p', { class: 'buy-error', role: 'status' });
    const email = h('input', { type: 'email', class: 'buy-email', placeholder: 'you@example.com', 'aria-label': 'Email for your sign-in link', autocomplete: 'email' });
    const startPay = async (plan, btn, label) => {
      say.textContent = '';
      if (plan === 'unborked' && !email.value.trim()) { say.textContent = 'Add the email your sign-in link should go to.'; email.focus(); return; }
      btn.disabled = true; btn.textContent = 'Opening…';
      store.set('unbork:address', url);
      try {
        const headers = { 'content-type': 'application/json' };
        if (previewKey()) headers['x-unbork-preview'] = previewKey();
        const res = await fetch('/api/checkout', { method: 'POST', headers, body: JSON.stringify({ url, plan, email: email.value }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok && typeof data.payUrl === 'string' && data.payUrl.startsWith('https://')) { location.assign(data.payUrl); return; }
        if (data && data.ok && typeof data.dashboard === 'string' && data.dashboard.startsWith('/dashboard#k=')) { location.assign(data.dashboard); return; }
        say.textContent = (data && data.error) || 'We could not start the payment. Nothing has been charged.';
      } catch { say.textContent = 'We could not reach the payment page. Nothing has been charged.'; }
      btn.disabled = false; btn.textContent = label;
    };
    const onSale = Boolean(full.onSale);
    const testing = Boolean(previewKey());
    const card = (plan, name, price, lines) => {
      const open = onSale || (plan === 'unborked' && testing);
      const label = !open ? 'Not on sale yet' : onSale ? `Get ${name}, ${price}` : 'Open a test plan';
      const btn = h('button', { class: `btn ${plan === 'launch' ? 'ghost' : 'primary'}`, type: 'button', text: label, disabled: open ? null : true });
      btn.addEventListener('click', () => startPay(plan, btn, label));
      return h('div', { class: `buy-card ${plan}` },
        h('p', { class: 'buy-name' }, h('b', { text: name }), h('span', { text: price })),
        h('ul', {}, lines.map((t) => h('li', { text: t }))),
        plan === 'unborked' && open ? email : null,
        btn);
    };
    return h('div', { class: 'unlock buy' },
      h('div', { class: 'buy-intro' }, h('h3', { text: n ? `${plural(n, 'fix', 'fixes')} ready for this site.` : 'Ready to launch this site?' }),
        h('p', { text: 'Pick how much help you want. Both cover this one site.' }),
        h('p', { class: 'fine' }, h('a', { href: '/sample', text: 'See a sample of each' }), ' · ', h('a', { href: '/pricing', text: 'Compare the plans' }))),
      h('div', { class: 'buy-cards' },
        card('launch', 'Launch', '₹699 once', ['How to fix every problem, with a prompt', 'People asking for what you built, and your launch posts', '20 questions to the AI about your report']),
        card('unborked', 'Unborked', '₹1,999 for 30 days', ['Everything in Launch', 'A guide for each fix and a checklist that ticks itself', 'Weekly checks, new people every week, 100 questions'])),
      say);
  }

  function launchExtras(r) {
    if (!(r.full && (r.full.packReady))) return null;
    const box = h('div', { class: 'pack', id: 'pack' });
    const out = h('div');
    const headers = () => { const x = { 'content-type': 'application/json' }; if (previewKey()) x['x-unbork-preview'] = previewKey(); return x; };
    const form = packForm({ onSubmit: async (v) => {
      try {
        const findings = r.items.filter((i) => i.level !== 'info').map((i) => ({ area: i.area, level: i.level, headline: i.headline }));
        const res = await fetch('/api/pack', { method: 'POST', headers: headers(), body: JSON.stringify({ url: r.url || r.finalUrl, ...v, findings }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok && data.pack) {
          out.replaceChildren(renderPack(data.pack));
          if (typeof data.left === 'number') out.append(h('p', { class: 'muted', text: data.left ? `You can write this pack ${plural(data.left, 'more time', 'more times')} with this payment.` : 'That was the last rewrite this payment covers. Everything above is yours to keep.' }));
          form.hidden = true; return null;
        }
        return (data && data.error) || 'We could not write your pack just now. Try again in a minute.';
      } catch { return 'We could not reach the server. Check your connection and try again.'; }
    } });
    const history = [];
    const chat = chatPanel({ messages: [], left: null, limit: 20, send: async (q) => {
      try {
        const findings = r.items.map((i) => ({ area: i.area, level: i.level, headline: i.headline, plain: i.plain }));
        const res = await fetch('/api/chat', { method: 'POST', headers: headers(), body: JSON.stringify({ url: r.url || r.finalUrl, message: q, findings, history }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok) { history.push({ role: 'user', text: q }, { role: 'assistant', text: data.answer }); return { answer: data.answer, left: data.left }; }
        return { error: (data && data.error) || 'No answer came back. Try again.' };
      } catch { return { error: 'We could not reach the server.' }; }
    } });
    box.append(h('p', { class: 'ai-label', text: 'Your launch pack' }), h('h3', { text: 'Now let’s get it in front of people.' }),
      h('p', { class: 'muted', text: 'Tell us three things. We read your live site and this report, search public forums for people asking for what you built, and write your launch. It takes about a minute. Nothing you type is stored.' }),
      form, out);
    return h('div', { class: 'launch-extras' }, box, chat);
  }

  // ---------------------------------------------------------------------
  // Page: home
  // ---------------------------------------------------------------------
  function home() {
    const form = $('#scan-form'), input = $('#url'), go = $('#go'), err = $('#formerr'), out = $('#report'), loading = $('#loading');
    if (!form) return;
    document.querySelectorAll('[data-focus-bar]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      setTimeout(() => input.focus({ preventScroll: true }), 250);
    }));
    const params = new URLSearchParams(location.search);
    const paid = params.get('paid');
    if (paid && PAID_NOTE[paid]) {
      form.insertAdjacentElement('afterend', h('div', { class: `paid-note ${paid === 'yes' || paid === 'late' ? 'good' : ''}`, role: 'status' }, h('p', { text: PAID_NOTE[paid] }),
        paid === 'bad' ? h('p', {}, h('a', { href: '/refunds#contact', text: 'Contact us' })) : null));
      history.replaceState(null, '', location.pathname);
    }
    const fromLink = params.get('url') || (paid === 'yes' || paid === 'late' ? store.get('unbork:address') : '');
    if (fromLink) { input.value = fromLink.slice(0, 2048); setTimeout(() => form.requestSubmit(), 50); }

    let timer = null;
    const progress = (on) => {
      clearInterval(timer);
      if (!loading) return;
      if (!on) { loading.hidden = true; return; }
      const steps = ['Opening your site…', 'Reading its code for keys…', 'Checking it survives a refresh…', 'Looking for files that should not be public…', 'Reading your Google and share previews…', 'Looking up your email settings…', 'Checking the legal basics…', 'Writing your report…'];
      let i = 0; loading.textContent = steps[0]; loading.hidden = false;
      timer = setInterval(() => { i = Math.min(i + 1, steps.length - 1); loading.textContent = steps[i]; }, 1300);
    };
    const busy = (on) => { progress(on); form.classList.toggle('busy', on); go.disabled = on; go.textContent = on ? 'Checking…' : 'Check it free'; form.setAttribute('aria-busy', on ? 'true' : 'false'); };
    const showError = (t) => { err.textContent = t; err.hidden = false; };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = input.value.trim();
      err.hidden = true;
      if (!url) { showError('Paste your live site address first, for example your-app.com'); input.focus(); return; }
      busy(true);
      try {
        const headers = { 'content-type': 'application/json' };
        if (previewKey()) headers['x-unbork-preview'] = previewKey();
        const res = await fetch('/api/scan', { method: 'POST', headers, body: JSON.stringify({ url }) });
        if (res.status === 429) { showError('That is a lot of checks in a short time. Wait a minute and try again.'); return; }
        const data = await res.json().catch(() => null);
        if (!data) { showError('The checker did not answer properly. Try again in a minute.'); return; }
        if (!data.ok) { showError(data.error || 'We could not check that address.'); return; }
        out.replaceChildren(h('div', { class: 'wrap' }, renderReport(data), buyBlock(data), launchExtras(data)));
        out.hidden = false;
        out.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
        const t = $('#report-title'); if (t) t.focus({ preventScroll: true });
      } catch {
        showError('We could not reach the checker. Check your connection and try again.');
      } finally { busy(false); }
    });
  }

  // ---------------------------------------------------------------------
  // Page: sample reports
  // ---------------------------------------------------------------------
  async function sample() {
    const launchBox = $('#sample-launch'), unbBox = $('#sample-unborked');
    try {
      const [r, plan] = await Promise.all([
        fetch('/assets/sample-report.json').then((x) => x.json()),
        fetch('/assets/sample-plan.json').then((x) => x.json()),
      ]);
      launchBox.replaceChildren(renderReport(r, { sample: true, kicker: 'Launch report', noGhost: true }),
        h('div', { class: 'pack' }, h('p', { class: 'ai-label', text: 'Launch pack, written by AI for this app' }), h('h3', { text: 'Now let’s get it in front of people.' }), renderPack(r.samplePack, { sample: true })));
      unbBox.replaceChildren(renderDashboard(plan, { sample: true }));
    } catch {
      launchBox.replaceChildren(h('p', { text: 'The sample did not load. Refresh the page to try again.' }));
    }
    document.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => {
      const which = b.dataset.show;
      document.querySelectorAll('[data-show]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      launchBox.hidden = which !== 'launch'; unbBox.hidden = which !== 'unborked';
    }));
  }

  // ---------------------------------------------------------------------
  // Page: dashboard
  // ---------------------------------------------------------------------
  async function dashboard() {
    const box = $('#dash');
    const m = /(?:^#|&)k=([0-9a-f]{18}\.[A-Za-z0-9_-]{40,64})/.exec(location.hash);
    if (m) { keep.set('unbork:plan', m[1]); history.replaceState(null, '', location.pathname + (location.search.includes('new=1') ? '?new=1' : '')); }
    const token = keep.get('unbork:plan');
    const signout = $('#signout');
    if (signout) signout.addEventListener('click', () => { keep.del('unbork:plan'); location.assign('/signin'); });
    if (!token) { box.replaceChildren(h('div', { class: 'dash-empty' }, h('h2', { text: 'Open your plan' }), h('p', { text: 'Use the link from your payment page or your email. Lost it? Get a new one by email.' }), h('a', { class: 'btn primary', href: '/signin', text: 'Get a sign-in link' }))); return; }
    const api = async (method, body) => {
      try {
        const opts = { method: method === 'CHAT' ? 'POST' : method, headers: { 'x-unbork-plan': token } };
        if (body) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
        const res = await fetch(method === 'CHAT' ? '/api/chat' : '/api/plan', opts);
        const data = await res.json().catch(() => null);
        if (res.status === 401) { keep.del('unbork:plan'); }
        return data || { ok: false, error: 'The server did not answer properly. Try again.' };
      } catch { return { ok: false, error: 'We could not reach the server. Check your connection.' }; }
    };
    box.replaceChildren(h('p', { class: 'muted loading-plan', text: 'Opening your plan and checking your site…' }));
    const res = await api('GET');
    if (!res.ok || !res.plan) {
      box.replaceChildren(h('div', { class: 'dash-empty' }, h('h2', { text: 'We could not open that plan' }), h('p', { text: res.error || 'Try your link again.' }), h('a', { class: 'btn primary', href: '/signin', text: 'Get a new sign-in link' })));
      return;
    }
    const welcome = new URLSearchParams(location.search).get('new') === '1'
      ? h('div', { class: 'paid-note good', role: 'status' }, h('p', { text: 'Payment received. This is your plan. Bookmark this page: on this device it opens straight away. On another device, get a sign-in link by email.' })) : null;
    box.replaceChildren(...[welcome, renderDashboard(res.plan, { api })].filter(Boolean));
  }

  // ---------------------------------------------------------------------
  // Page: sign in
  // ---------------------------------------------------------------------
  function signin() {
    const form = $('#signin-form'), email = $('#signin-email'), say = $('#signin-say');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      say.textContent = 'Sending…';
      try {
        const res = await fetch('/api/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.value }) });
        const data = await res.json().catch(() => null);
        say.textContent = (data && (data.message || data.error)) || 'That did not work. Try again in a minute.';
      } catch { say.textContent = 'We could not reach the server. Check your connection.'; }
    });
  }

  if (PAGE === 'home') home();
  else if (PAGE === 'sample') sample();
  else if (PAGE === 'dashboard') dashboard();
  else if (PAGE === 'signin') signin();
})();
