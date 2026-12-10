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
  // The report, drawn as a document: one verdict, one list of what to fix,
  // the small stuff folded, what passed. Each fact appears once.
  // ---------------------------------------------------------------------
  const LEVEL = { red: 'Fix now', amber: 'Fix soon', info: 'Worth knowing' };
  const TAG = { red: 't-red', amber: 't-amber', info: 't-info', green: 't-green' };
  const STATUS = { red: 'Fix now', amber: 'Fix soon', green: 'Clear' };
  const tag = (level) => h('span', { class: `s-tag ${TAG[level] || 't-info'}`, text: LEVEL[level] || 'Worth knowing' });
  const dateOnly = (iso) => { try { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };
  const hostOf = (u) => { try { return new URL(u).hostname; } catch { return String(u || ''); } };

  function verdictLine(r) {
    const red = r.items.filter((i) => i.level === 'red').length;
    const amber = r.items.filter((i) => i.level === 'amber').length;
    if (red && amber) return `${plural(red, 'thing', 'things')} to fix today, ${amber} more this week.`;
    if (red) return `${plural(red, 'thing', 'things')} to fix today.`;
    if (amber) return `${plural(amber, 'thing', 'things')} to fix before you launch.`;
    return 'Nothing to fix. Ready for real people.';
  }

  // When the AI verdict is off or failed, a plain one built from the report.
  function plainVerdict(r) {
    const first = r.items.find((i) => i.level === 'red') || r.items.find((i) => i.level === 'amber');
    if (!first) return 'Nothing visible from outside needs fixing. The notes below are worth a look before you launch.';
    return `Start here: ${first.headline.replace(/\.$/, '')}.`;
  }

  function fix(f) {
    const block = h('div', { class: 'di-fix' }, h('h5', { text: 'How to fix it' }));
    if (Array.isArray(f.steps) && f.steps.length) block.append(h('ol', { class: 'fix-steps' }, f.steps.map((t) => h('li', { text: t }))));
    if (typeof f.prompt === 'string' && f.prompt.trim()) {
      block.append(h('details', { class: 'di-prompt' },
        h('summary', { text: 'Prompt to paste into your AI builder' }),
        h('pre', { class: 'prompt' }, h('code', { text: f.prompt })),
        copyButton(f.prompt, 'Copy the prompt')));
    }
    return block;
  }

  // How the site looks in Google or in a shared link, drawn from its own tags.
  function preview(p) {
    if (!p || typeof p !== 'object') return null;
    const host = hostOf(p.url);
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

  // Where it was found and the official rule: supporting detail, folded.
  function evidence(i) {
    const where = (i.where || []).filter(Boolean);
    const keys = i.keys || [];
    const rules = (i.sources || []).map((s) => {
      let link = null;
      try { const u = new URL(s.url); if (u.protocol === 'https:') link = h('a', { href: u.toString(), target: '_blank', rel: 'noopener noreferrer', text: 'Official source' }); } catch { /* skip a bad link */ }
      return h('li', {}, h('b', { text: `${s.law}: ` }), s.says, ' ', link);
    });
    const guide = typeof i.guide === 'string' && /^\/guides\/[a-z0-9-]+$/.test(i.guide) ? h('li', {}, h('a', { href: i.guide, text: 'Read our guide to this' })) : null;
    if (!where.length && !keys.length && !rules.length && !guide) return null;
    return h('details', { class: 'di-src' }, h('summary', { text: 'Where we found it' }),
      h('ul', {}, where.map((w) => h('li', { text: w })), keys.map((k) => h('li', { text: `Key starts ${k}` })), rules, guide));
  }

  const lockLine = () => h('p', { class: 'di-lock' }, lockIcon(), 'How to fix each one, step by step for your setup, comes with Unborked.');

  function docItem(i, n, { paid, areaName }) {
    return h('article', { class: `di lv-${i.level}`, id: `f-${i.id}` },
      h('div', { class: 'di-head' }, h('span', { class: 'di-n', text: String(n) }),
        h('div', {}, h('p', { class: 'di-meta' }, tag(i.level), h('span', { text: areaName || '' })), h('h4', { text: i.headline }))),
      h('div', { class: 'di-body' },
        h('p', { class: 'di-plain', text: i.plain }),
        preview(i.preview),
        Array.isArray(i.list) && i.list.length ? h('ul', { class: 'di-list' }, i.list.map((t) => h('li', { text: t }))) : null,
        paid && i.fix ? fix(i.fix) : null,
        evidence(i)));
  }

  function docNote(i, { paid, areaName }) {
    return h('li', {}, h('details', {},
      h('summary', {}, h('span', { class: 'dn-t', text: i.headline }), h('span', { class: 'dn-a', text: areaName || '' })),
      h('div', { class: 'dn-body' }, h('p', { text: i.plain }), preview(i.preview),
        Array.isArray(i.list) && i.list.length ? h('ul', { class: 'di-list' }, i.list.map((t) => h('li', { text: t }))) : null,
        paid && i.fix ? fix(i.fix) : null, evidence(i))));
  }

  // opts: { paid: show fixes; fixes: false hides fix and lock lines (the
  // dashboard, where the checklist holds the fixes); label: plan name }
  function renderDoc(r, opts = {}) {
    const areas = Array.isArray(r.areas) ? r.areas : [];
    const name = Object.fromEntries(areas.map((a) => [a.id, a.name]));
    const serious = r.items.filter((i) => i.level !== 'info');
    const notes = r.items.filter((i) => i.level === 'info');
    const paid = Boolean(opts.paid);
    const itemOpts = (i) => ({ paid: opts.fixes === false ? true : paid, areaName: name[i.area] });
    const strip = (i) => (opts.fixes === false ? { ...i, fix: null, fixReady: false } : i);
    const verdictText = r.ai && r.ai.text ? r.ai.text : plainVerdict(r);
    const setup = r.setup && (r.setup.hostName || r.setup.builderName) ? [r.setup.builderName && `built with ${r.setup.builderName}`, r.setup.hostName && `on ${r.setup.hostName}`].filter(Boolean).join(', ') : '';

    return h('div', { class: 'paper' },
      h('header', { class: 'doc-top' },
        h('span', { class: 'doc-brand', text: 'unbork' }),
        h('span', { class: 'doc-kind', text: opts.label || 'Free report' }),
        h('span', { class: 'doc-date', text: dateOnly(r.checkedAt) })),
      h('p', { class: 'doc-site' }, h('code', { text: hostOf(r.finalUrl || r.url) }), setup ? h('span', { text: ` · ${setup}` }) : null),
      h('h2', { class: 'doc-verdict', tabindex: '-1', id: opts.titleId || null, text: verdictLine(r) }),
      h('p', { class: 'doc-summary' }, verdictText, r.ai && r.ai.text ? h('span', { class: 'doc-ai', text: ' Written by AI from the findings below.' }) : null),
      h('ul', { class: 'doc-areas', 'aria-label': 'Areas checked' }, areas.map((a) => h('li', { class: `st-${a.status}` }, h('i', { 'aria-hidden': 'true' }), h('b', { text: a.name }), h('span', { text: STATUS[a.status] })))),

      serious.length ? h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: `Fix these (${serious.length})` }),
        !paid && opts.fixes !== false && serious.some((i) => i.fixReady) ? lockLine() : null,
        serious.map((i, n) => docItem(strip(i), n + 1, itemOpts(i)))) : null,

      notes.length ? h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: `Worth knowing (${notes.length})` }),
        h('p', { class: 'doc-hint' }, 'Not urgent.', h('span', { class: 'screen-only', text: ' Tap any line for the detail.' })),
        h('ul', { class: 'doc-notes' }, notes.map((i) => docNote(strip(i), itemOpts(i))))) : null,

      r.safe && r.safe.length ? h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: `Passed (${r.safe.length})` }),
        h('ul', { class: 'doc-pass' }, r.safe.map((t) => h('li', { text: t })))) : null,

      r.notes && r.notes.length ? h('section', { class: 'doc-sec doc-limits' },
        h('h3', { class: 'doc-h', text: 'What a check from outside cannot see' }),
        h('ul', {}, r.notes.map((t) => h('li', { text: t })))) : null,

      h('footer', { class: 'doc-foot' }, h('span', { text: opts.footNote || `Checked ${when(r.checkedAt)}` }), h('span', { text: 'unbork' })));
  }

  // The report on the home page: actions, then the document.
  function renderReport(r, opts = {}) {
    const save = h('button', { class: 'btn ghost', type: 'button', text: 'Save as PDF' });
    save.addEventListener('click', () => window.print());
    const again = h('button', { class: 'btn ghost', type: 'button', text: 'Check another site' });
    again.addEventListener('click', () => { const input = $('#url'); if (input) { input.value = ''; input.focus(); } window.scrollTo({ top: 0 }); });
    return h('div', { class: 'rpt' }, h('div', { class: 'r-actions' }, save, again), renderDoc(r, { ...opts, titleId: 'report-title' }));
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
    const about = h('textarea', { name: 'about', required: true, maxlength: '400', placeholder: 'A habit tracker with one list and one tap per habit.' });
    const audience = h('input', { name: 'audience', maxlength: '300', placeholder: 'People who gave up on complicated habit apps' });
    const market = h('input', { name: 'market', maxlength: '120', placeholder: 'US, UK and India' });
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

      const reportTab = p.report ? renderDoc(p.report, { fixes: false, label: 'Latest report' }) : h('p', { class: 'muted', text: 'Your first report appears here after the first check.' });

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
    yes: 'Payment received. Your plan is opening.',
    late: 'Payment received. Your plan takes a few seconds to register. Check your email for the sign-in link.',
    no: 'The payment was not completed, so nothing has been charged.',
    bad: 'We could not confirm that payment. If money has left your account, write to us with the payment reference and we will put it right.',
    off: 'Paid plans are not on sale yet, so nothing has been charged.',
  };

  function buyBlock(r) {
    const full = r.full || {};
    const url = r.url || r.finalUrl;
    const n = (r.items || []).filter((i) => i.fixReady).length;
    const say = h('p', { class: 'buy-error', role: 'status' });
    const onSale = Boolean(full.onSale);
    const testing = Boolean(previewKey());
    const open = onSale || testing;
    const email = h('input', { type: 'email', class: 'buy-email', placeholder: 'you@example.com', 'aria-label': 'Email for your sign-in link', autocomplete: 'email' });
    const label = !open ? 'Not on sale yet' : onSale ? 'Get Unborked, $8.99' : 'Open a test plan';
    const btn = h('button', { class: 'btn primary', type: 'button', text: label, disabled: open ? null : true });
    btn.addEventListener('click', async () => {
      say.textContent = '';
      if (!email.value.trim()) { say.textContent = 'Add the email your sign-in link should go to.'; email.focus(); return; }
      btn.disabled = true; btn.textContent = 'Opening…';
      store.set('unbork:address', url);
      try {
        const headers = { 'content-type': 'application/json' };
        if (previewKey()) headers['x-unbork-preview'] = previewKey();
        const res = await fetch('/api/checkout', { method: 'POST', headers, body: JSON.stringify({ url, plan: 'unborked', email: email.value }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok && typeof data.payUrl === 'string' && data.payUrl.startsWith('https://')) { location.assign(data.payUrl); return; }
        if (data && data.ok && typeof data.dashboard === 'string' && data.dashboard.startsWith('/dashboard#k=')) { location.assign(data.dashboard); return; }
        say.textContent = (data && data.error) || 'We could not start the payment. Nothing has been charged.';
      } catch { say.textContent = 'We could not reach the payment page. Nothing has been charged.'; }
      btn.disabled = false; btn.textContent = label;
    });
    return h('div', { class: 'unlock buy' },
      h('div', { class: 'buy-intro' },
        h('h3', { text: n ? `Fix ${n === 1 ? 'it' : `all ${n}`}, step by step.` : 'Keep it that way.' }),
        h('p', { text: 'Unborked turns this report into a checklist with a guide for each item, ticks each one off when a re-check confirms it, and finds people asking for what you built.' }),
        h('p', { class: 'fine' }, h('a', { href: '/sample', text: 'See a sample' }), ' · ', h('a', { href: '/pricing', text: 'What’s included' }))),
      h('div', { class: 'buy-card' },
        h('p', { class: 'buy-name' }, h('b', { text: 'Unborked' }), h('span', { text: '$8.99 for 30 days' })),
        h('ul', {}, ['A guide for every item, for how your app is built', 'A checklist that ticks itself when a fix is confirmed', 'People asking for your app, and your launch posts', 'Weekly re-checks and 50 questions to the AI'].map((t) => h('li', { text: t }))),
        open ? email : null, btn, h('p', { class: 'fine', text: 'One site. Does not renew by itself.' })),
      say);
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
        out.replaceChildren(h('div', { class: 'wrap' }, renderReport(data), buyBlock(data)));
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
  // The Unborked sample as a document: where the plan stands, the checklist
  // with one guide open, the launch pack, and what runs every week.
  function renderUnborkedDoc(p) {
    const list = p.checklist || [];
    const req = p.required || 0;
    const pct = req ? Math.round((p.done / req) * 100) : 100;
    const items = Object.fromEntries(((p.report && p.report.items) || []).map((i) => [i.id, i]));
    const firstTodo = list.find((c) => c.status !== 'done');
    const pack = p.pack || {};
    const leads = (pack.people && pack.people.leads) || [];
    const fill = h('span', { class: 'bar-fill' }); fill.style.width = `${pct}%`;
    const dayN = 30 - (p.daysLeft || 0);

    return h('div', { class: 'paper' },
      h('header', { class: 'doc-top' }, h('span', { class: 'doc-brand', text: 'unbork' }), h('span', { class: 'doc-kind', text: 'Unborked report' }), h('span', { class: 'doc-date', text: dateOnly(p.lastCheck) })),
      h('p', { class: 'doc-site' }, h('code', { text: hostOf(p.site) }), h('span', { text: ` · day ${dayN} of 30` })),
      h('h2', { class: 'doc-verdict', text: p.unborkedAt ? 'Unborked. Every required check passes.' : `${p.done} of ${req} must-fix items confirmed.` }),
      h('div', { class: 'progress', role: 'img', 'aria-label': `${p.done} of ${req} confirmed` }, h('div', { class: 'bar-track' }, fill)),
      h('p', { class: 'doc-summary', text: 'Items tick themselves only when a re-check finds the problem gone. When every Fix now and Fix soon item is ticked, your site gets Unborked status, dated.' }),

      h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: `Your checklist (${list.length})` }),
        h('ol', { class: 'checklist' }, list.map((c) => {
          const done = c.status === 'done';
          const g = c.guide || {};
          const why = items[c.id] ? items[c.id].plain : null;
          return h('li', { class: `ck-item${done ? ' is-done' : ''}` }, h('details', { open: c === firstTodo || null },
            h('summary', {},
              h('span', { class: `ck${done ? ' done' : ''}`, 'aria-label': done ? 'Done' : 'To do' }),
              h('span', { class: 'ck-main' }, h('span', { class: 'ck-title', text: g.task || c.headline }),
                h('span', { class: 'ck-status', text: done ? `Confirmed by re-check${c.confirmedAt ? `, ${dateOnly(c.confirmedAt)}` : ''}` : `${c.required ? (c.level === 'red' ? 'Fix now' : 'Fix soon') : 'Recommended'}${g.minutes ? ` · about ${g.minutes} min` : ''}` }))),
            h('div', { class: 'guide' },
              why ? h('p', { class: 'guide-why', text: why }) : null,
              g.setup ? h('p', { class: 'guide-for' }, 'Written for your setup: ', h('strong', { text: g.setup })) : null,
              Array.isArray(g.steps) ? h('ol', { class: 'guide-steps' }, g.steps.map((t) => h('li', { text: t }))) : null,
              g.prompt ? h('details', { class: 'di-prompt' }, h('summary', { text: 'Prompt to paste into your AI builder' }), h('pre', { class: 'prompt' }, h('code', { text: g.prompt }))) : null,
              g.confirm ? h('p', { class: 'guide-check' }, h('strong', { text: 'How we confirm it: ' }), g.confirm) : null)));
        }))),

      h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: 'Your launch pack' }),
        pack.positioning ? h('p', { class: 'pk-line' }, h('b', { text: 'In one line: ' }), pack.positioning) : null,
        h('h4', { class: 'doc-h4', text: `People asking for this right now (${leads.length})` }),
        leads.map((l) => h('div', { class: 'lead' },
          h('p', { class: 'lead-where' }, h('strong', { text: l.where }), h('span', { class: 'muted', text: ' · in your pack, a link to the real thread' })),
          h('p', { class: 'lead-ask', text: `“${l.asks}”` }),
          h('p', { class: 'lead-reply' }, h('b', { text: 'Reply to start from: ' }), l.reply))),
        pack.search ? h('div', {}, h('h4', { class: 'doc-h4', text: 'Your Google listing, rewritten' }),
          preview({ type: 'search', url: p.site, title: pack.search.title, description: pack.search.description })) : null,
        Array.isArray(pack.plan) && pack.plan.length ? h('div', {}, h('h4', { class: 'doc-h4', text: 'Your 14-day plan' }),
          h('table', { class: 'days-t' }, h('tbody', {}, pack.plan.map((d) => h('tr', {}, h('th', { text: d.day }), h('td', { text: d.do })))))) : null,
        h('p', { class: 'doc-hint', text: 'Also in the pack: where to launch, a Product Hunt post, posts for X and Reddit, and listing copy. A fresh pack, with new people asking, every week.' })),

      h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: 'Ask about your report' }),
        h('div', { class: 'chat-eg' }, ((p.chat && p.chat.messages) || []).slice(0, 2).map((m) => h('p', { class: `msg ${m.role === 'user' ? 'me' : 'ai'}`, text: m.text }))),
        h('p', { class: 'doc-hint', text: `${(p.chat && p.chat.limit) || 50} questions per plan, answered with your report and checklist in mind.` })),

      h('section', { class: 'doc-sec' },
        h('h3', { class: 'doc-h', text: 'Every week, without you asking' }),
        h('ul', { class: 'doc-pass weekly' },
          h('li', { text: 'We check your site again and email you only if something new breaks.' }),
          h('li', { text: 'A fresh search for people asking for what you built.' })),
        h('p', { class: 'doc-hint', text: 'The plan lasts 30 days and does not renew by itself.' })),

      h('footer', { class: 'doc-foot' }, h('span', { text: SAMPLE_NOTE }), h('span', { text: 'unbork' })));
  }

  const SAMPLE_NOTE = 'Sample. The habit tracker is made up; the checks, guides and layout are real.';

  async function sample() {
    const freeBox = $('#sample-free'), unbBox = $('#sample-unborked');
    const params = new URLSearchParams(location.search);
    const show = (which) => {
      document.querySelectorAll('[data-show]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.show === which)));
      freeBox.hidden = which !== 'free'; unbBox.hidden = which !== 'unborked';
    };
    try {
      const [r, plan] = await Promise.all([
        fetch('/assets/sample-report.json').then((x) => x.json()),
        fetch('/assets/sample-plan.json').then((x) => x.json()),
      ]);
      const free = { ...r, items: r.items.map((i) => ({ ...i, fix: null })) };
      freeBox.replaceChildren(renderDoc(free, { label: 'Free report', footNote: SAMPLE_NOTE }));
      unbBox.replaceChildren(renderUnborkedDoc(plan));
    } catch {
      freeBox.replaceChildren(h('p', { text: 'The sample did not load. Refresh the page to try again.' }));
    }
    document.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => show(b.dataset.show)));
    if (params.get('doc') === 'unborked') show('unborked');
    // ?print=1 is used to make the downloadable PDFs: every fold opened.
    if (params.get('print') === '1') { document.body.classList.add('printing'); document.querySelectorAll('.paper details').forEach((d) => { d.open = true; }); }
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
