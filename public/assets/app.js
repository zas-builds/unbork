// Unbork page script. Builds the report with DOM methods only (never
// innerHTML with anything from the network), so text from a scanned site can
// never run as code on this page.
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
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

  // Header border once the page scrolls.
  const top = $('#top');
  if (top) {
    const onScroll = () => top.classList.toggle('scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }
  const SAMPLE = document.body.dataset.sample === 'yes';

  const form = $('#scan-form'), input = $('#url'), go = $('#go'), err = $('#formerr'), out = $('#report');
  if (input) document.querySelectorAll('[data-focus-bar]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    setTimeout(() => input.focus({ preventScroll: true }), 250);
  }));

  // The address is kept in this browser tab only, so that coming back from
  // the payment page can re-run the same check without us storing anything.
  const REMEMBER = 'unbork:address';
  const remember = (url) => { try { sessionStorage.setItem(REMEMBER, url); } catch { /* private mode */ } };
  const remembered = () => { try { return sessionStorage.getItem(REMEMBER) || ''; } catch { return ''; } };

  const PAID_NOTE = {
    yes: 'Payment received. Here is your full report, with the fix steps and prompts. You can re-check this address free for the next seven days.',
    late: 'Payment received. Your fixes take a few seconds to register. Run the check again and they will be there.',
    no: 'The payment was not completed, so nothing has been charged.',
    bad: 'We could not confirm that payment. If money has left your account, write to us with the payment reference and we will put it right.',
    off: 'The full report is not on sale yet, so nothing has been charged.',
  };

  // The owner's preview key arrives in the address fragment (#preview=...),
  // which browsers never send to any server, and is kept in this tab only.
  const frag = /(?:^#|&)preview=([A-Za-z0-9_-]{24,128})/.exec(location.hash);
  if (frag) { try { sessionStorage.setItem('unbork:preview', frag[1]); } catch { /* private mode */ } history.replaceState(null, '', location.pathname + location.search); }
  const previewKey = () => { try { return sessionStorage.getItem('unbork:preview') || ''; } catch { return ''; } };

  const params = new URLSearchParams(location.search);
  const paid = params.get('paid');
  if (form && paid && PAID_NOTE[paid]) {
    const note = h('div', { class: `paid-note ${paid === 'yes' || paid === 'late' ? 'good' : 'plainly'}`, role: 'status' },
      h('p', { text: PAID_NOTE[paid] }),
      paid === 'bad' ? h('p', {}, h('a', { href: '/refunds#contact', text: 'Contact us' })) : null);
    form.insertAdjacentElement('afterend', note);
    history.replaceState(null, '', location.pathname);
  }

  // A link like /?url=myapp.lovable.app runs the check straight away. Coming
  // back from a payment does the same thing with the address this tab kept.
  const fromLink = params.get('url') || (paid === 'yes' || paid === 'late' ? remembered() : '');
  if (form && fromLink) { input.value = fromLink.slice(0, 2048); setTimeout(() => form.requestSubmit(), 50); }

  if (form) form.addEventListener('submit', async (e) => {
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
      let data = null;
      try { data = await res.json(); } catch { /* handled below */ }
      if (!data) { showError('The checker did not answer properly. Try again in a minute.'); return; }
      if (!data.ok) { showError(data.error || 'We could not check that address.'); return; }
      render(data);
    } catch {
      showError('We could not reach the checker. Check your connection and try again.');
    } finally { busy(false); }
  });

  function busy(on) {
    progress(on);
    form.classList.toggle('busy', on);
    go.disabled = on; go.textContent = on ? 'Checking…' : 'Check it free';
    form.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  function showError(t) { err.textContent = t; err.hidden = false; }

  const LEVEL = { red: 'Fix now', amber: 'Fix soon', info: 'Worth knowing' };
  const TAG = { red: 't-red', amber: 't-amber', info: 't-info', green: 't-green' };
  const STATUS = { red: 'Fix now', amber: 'Fix soon', green: 'Clear' };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // While the check runs, say what it is doing. These are the real steps, in
  // the order the server does them.
  const loading = $('#loading');
  let loadTimer = null;
  function progress(on) {
    clearInterval(loadTimer);
    if (!loading) return;
    if (!on) { loading.hidden = true; return; }
    const steps = ['Opening your site…', 'Reading its code for keys…', 'Checking it survives a refresh…', 'Reading your Google and share previews…', 'Looking up your email settings…', 'Checking the legal basics…', 'Writing your report…'];
    let i = 0;
    loading.textContent = steps[0]; loading.hidden = false;
    loadTimer = setInterval(() => { i = Math.min(i + 1, steps.length - 1); loading.textContent = steps[i]; }, 1400);
  }

  function ghost() {
    const widths = ['82%', '64%', '91%', '48%'];
    return h('div', { class: 'locked' },
      h('div', { class: 'ghost-text', 'aria-hidden': 'true' }, widths.map((w) => { const s = h('span'); s.style.setProperty('--w', w); return s; })),
      h('div', { class: 'over' }, h('span', {}, lockIcon(), 'The fix and a paste-ready prompt, in the full report')));
  }

  function copyButton(text, label = 'Copy') {
    const btn = h('button', { class: 'btn ghost copy', type: 'button', text: label });
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
      catch { btn.textContent = 'Select and copy'; }
      setTimeout(() => { btn.textContent = label; }, 2400);
    });
    return btn;
  }

  // The paid half of a finding. Only ever drawn from a report the server
  // unlocked, so there is never hidden text sitting behind a blur.
  function fix(f) {
    const block = h('div', { class: 'fix' }, h('h5', { text: 'What to do' }));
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

  function finding(i) {
    const body = h('div', { class: 'body' },
      h('div', { class: 'head' }, h('span', { class: `s-tag ${TAG[i.level] || 't-info'}`, text: LEVEL[i.level] || 'Worth knowing' }), h('h4', { text: i.headline })),
      h('p', { class: 'plain', text: i.plain }));
    const pv = preview(i.preview);
    if (pv) body.append(pv);
    if (Array.isArray(i.list) && i.list.length) body.append(h('ul', { class: 'list' }, i.list.map((t) => h('li', { text: t }))));
    for (const s of i.sources || []) {
      let link = null;
      try { const u = new URL(s.url); if (u.protocol === 'https:') link = h('a', { href: u.toString(), target: '_blank', rel: 'noopener noreferrer', text: 'Read the official source' }); } catch { /* skip a bad link */ }
      body.append(h('div', { class: 'law' },
        h('p', {}, h('strong', { text: s.law })),
        h('p', { text: s.says }),
        h('p', { class: 'applies', text: s.applies }),
        link && h('p', {}, link)));
    }
    if (typeof i.guide === 'string' && /^\/guides\/[a-z0-9-]+$/.test(i.guide)) {
      body.append(h('p', { class: 'guide-link' }, h('a', { href: i.guide, text: 'Read the guide to this one' })));
    }
    const where = (i.where || []).filter(Boolean);
    const keys = i.keys || [];
    if (where.length || keys.length) {
      body.append(h('details', {}, h('summary', { text: 'Where we found it' }),
        h('ul', { class: 'where' }, where.map((w) => h('li', { text: w })), keys.map((k) => h('li', { text: `Key starts ${k}` })))));
    }
    const card = h('article', { class: 'finding' }, body);
    if (i.fix && SAMPLE) card.append(h('details', { class: 'fix-fold' }, h('summary', {}, h('span', { class: 'pill', text: 'Launch' }), ' See the fix and the prompt'), fix(i.fix)));
    else if (i.fix) card.append(fix(i.fix));
    else if (i.fixReady && i.level !== 'info') card.append(ghost());
    return card;
  }

  const ICON = (id) => h('span', { class: `ic ic-${id}`, 'aria-hidden': 'true' });

  function areaTiles(areas) {
    return h('ul', { class: 'areas', 'aria-label': 'Areas' }, areas.map((a) =>
      h('li', { class: `a-${a.status}` }, ICON(a.id), h('b', { text: a.name }), h('em', { text: STATUS[a.status] }))));
  }

  function areaSection(a, items) {
    const mine = items.filter((i) => i.area === a.id);
    const serious = mine.filter((i) => i.level !== 'info');
    const advice = mine.filter((i) => i.level === 'info');
    return h('section', { class: 'r-area', id: `area-${a.id}` },
      h('h3', {}, ICON(a.id), a.name, h('span', { class: `s-tag ${TAG[a.status]}`, text: serious.length ? plural(serious.length, 'to fix', 'to fix') : 'Clear' })),
      h('p', { class: 'asks', text: a.asks }),
      serious.length ? serious.map(finding) : h('p', { class: 'clear', text: advice.length ? 'Nothing to fix here. A few things worth knowing below.' : 'Nothing to fix here.' }),
      advice.map(finding));
  }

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

  // Three states: already paid for, on sale, or not on sale yet. The page
  // never decides this for itself; it says what the server told it.
  function unlockBlock(r) {
    const full = r.full || {};
    if (full.sample) return null;
    if (full.unlocked) {
      return h('div', { class: 'unlock paid' },
        h('div', {}, h('h3', { text: 'Your full report is unlocked.' }),
          h('p', { text: 'Every fix above is yours to keep. Re-check this address free for seven days from when you paid, to confirm each fix worked.' })));
    }
    const n = full.fixes || 0;
    const head = h('div', {}, h('h3', { text: n ? `${plural(n, 'fix', 'fixes')} and a launch pack, ready for this site.` : 'A launch pack, ready for this site.' }),
      h('p', { text: 'Every fix as steps and a prompt to paste into your builder. Then your launch pack: people asking for what you built right now, where your users are, every post written, and a 14-day plan.' }));
    if (!full.onSale) {
      return h('div', { class: 'unlock' }, head, h('div', {}, h('button', { class: 'btn', type: 'button', disabled: true, text: 'Not on sale yet' }), h('p', { class: 'fine' }, h('a', { href: '/pricing', text: 'See the plans' }))));
    }
    const label = full.price ? `Unlock for ${full.price}` : 'Unlock the full report';
    const buy = h('button', { class: 'btn light', type: 'button', text: label });
    const sayError = (t) => { const e = h('p', { class: 'buy-error', text: t }); buy.insertAdjacentElement('afterend', e); };
    buy.addEventListener('click', async () => {
      const url = r.url || r.finalUrl;
      buy.disabled = true; buy.textContent = 'Opening the payment page…';
      remember(url);
      try {
        const res = await fetch('/api/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok && typeof data.payUrl === 'string' && data.payUrl.startsWith('https://')) { location.assign(data.payUrl); return; }
        sayError((data && data.error) || 'We could not start the payment. Nothing has been charged.');
      } catch {
        sayError('We could not reach the payment page. Nothing has been charged. Check your connection and try again.');
      }
      buy.disabled = false; buy.textContent = label;
    });
    return h('div', { class: 'unlock' }, head, h('div', {}, buy, h('p', { class: 'fine', text: 'Pay once for this site. No account.' })));
  }

  // ---------- The launch pack ----------
  function copyable(label, text) {
    if (!text) return null;
    return h('div', { class: 'copyable' }, h('span', { class: 'lbl', text: label }), String(text), copyButton(String(text)));
  }
  function packOutput(p) {
    const out = h('div', { class: 'pack-out' });
    const sec = (title, ...kids) => { const k = kids.flat().filter(Boolean); if (k.length) out.append(h('section', {}, h('h4', { text: title }), k)); };
    const people = p.people || {};
    const leads = Array.isArray(people.leads) ? people.leads.filter((l) => l && (/^https:\/\//.test(l.url || '') || (SAMPLE && l.example))) : [];
    if (leads.length) {
      sec(`People asking for this (${leads.length})`,
        h('p', { class: 'muted', text: 'Recent public threads where someone asks for what your app does, found by live search. Open each one before you reply, answer their question first, and post as yourself.' }),
        leads.map((l) => h('div', { class: 'lead' },
          h('p', { class: 'lead-where' }, h('strong', { text: l.where || 'Thread' }), ' · ', l.example ? h('span', { class: 'muted', text: 'In your pack, a link to the real thread' }) : h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow', text: 'Open the thread' })),
          h('p', { text: l.asks || '' }),
          l.fit ? h('p', { class: 'muted', text: `Why it fits: ${l.fit}` }) : null,
          copyable('A reply to start from', l.reply))));
    } else {
      sec('People asking for this',
        h('p', { class: 'muted', text: people.searched ? 'We searched and found no recent threads that truly fit your app. That is common for a new idea. Run these searches each week instead:' : 'The search did not come through this time. Write the pack again to try once more.' }));
    }
    if (Array.isArray(people.watch) && people.watch.length) sec('Search these each week', h('ul', {}, people.watch.map((t) => h('li', { text: t }))));
    sec('In one sentence', copyable('Positioning', p.positioning));
    if (Array.isArray(p.fixFirst)) sec('Fix these first', h('ol', {}, p.fixFirst.map((t) => h('li', { text: t }))));
    if (p.search) sec('For Google', copyable('Page title', p.search.title), copyable('Meta description', p.search.description));
    if (p.share) sec('For shared links', copyable('Preview title', p.share.title), copyable('Preview text', p.share.description), copyable('Preview image idea', p.share.imageIdea));
    if (p.hero) sec('Your first screen', copyable('Headline', p.hero.headline), copyable('Line under it', p.hero.subhead), copyable('Button', p.hero.cta));
    if (p.listing) sec('For directory listings', copyable('Tagline', p.listing.tagline), copyable('Short description', p.listing.short), copyable('Tags', Array.isArray(p.listing.tags) ? p.listing.tags.join(', ') : ''));
    if (Array.isArray(p.places) && p.places.length) sec('Where to launch', h('ul', {}, p.places.map((x) => h('li', {}, h('strong', { text: x.name }), ` ${x.why || ''}`, x.tip ? h('div', { class: 'muted', text: `Tip: ${x.tip}` }) : null))), h('p', { class: 'muted', text: 'Read each community’s rules before you post. Many ban links in the post itself.' }));
    const posts = p.posts || {};
    sec('Launch posts',
      posts.productHunt && copyable('Product Hunt tagline', posts.productHunt.tagline),
      posts.productHunt && copyable('Product Hunt first comment', posts.productHunt.firstComment),
      posts.showHN && copyable('Show HN title', posts.showHN.title),
      posts.showHN && copyable('Show HN text', posts.showHN.text),
      posts.reddit && copyable(`Reddit post${posts.reddit.subreddit ? ` (${posts.reddit.subreddit})` : ''}`, `${posts.reddit.title || ''}\n\n${posts.reddit.body || ''}`),
      Array.isArray(posts.x) ? posts.x.map((t, n) => copyable(`X post ${n + 1}`, t)) : null,
      posts.linkedin && copyable('LinkedIn', posts.linkedin));
    if (Array.isArray(p.searchTerms) && p.searchTerms.length) sec('Find niche communities by searching for', h('ul', {}, p.searchTerms.map((t) => h('li', { text: t }))));
    if (Array.isArray(p.plan) && p.plan.length) sec('Your 14-day plan', h('ol', {}, p.plan.map((d) => h('li', {}, h('strong', { text: `${d.day || ''}: ` }), d.do || ''))));
    if (!p.complete) out.append(h('p', { class: 'muted', text: 'Part of your pack did not come through. Write it again to get the rest.' }));
    return out;
  }
  function packBlock(r) {
    if (r.samplePack) {
      const all = packOutput(r.samplePack);
      const parts = [...all.children];
      const rest = h('details', { class: 'pack-more' }, h('summary', { text: 'See the rest of the pack: positioning, Google and share copy, where to launch, posts and the 14-day plan' }), h('div', { class: 'pack-out' }, parts.slice(2)));
      all.replaceChildren(...parts.slice(0, 2), rest);
      return h('div', { class: 'pack', id: 'pack' }, h('p', { class: 'ai-label', text: 'Launch pack, written by AI for this app' }),
        h('h3', { text: 'Now let’s get it in front of people.' }), all);
    }
    if (!r.full || !r.full.packReady) return null;
    const box = h('div', { class: 'pack', id: 'pack' });
    const about = h('textarea', { name: 'about', required: true, maxlength: '400', placeholder: 'A shift-planning app for small cafés. Staff swap shifts on their phone and the owner approves.' });
    const audience = h('input', { name: 'audience', maxlength: '300', placeholder: 'Café owners with under 20 staff' });
    const market = h('input', { name: 'market', maxlength: '120', placeholder: 'UK and India' });
    const go = h('button', { class: 'btn', type: 'submit', text: 'Write my launch pack' });
    const status = h('p', { class: 'muted', role: 'status' });
    const form = h('form', {},
      h('label', {}, 'What does your app do?', h('span', { text: 'One or two sentences, in your own words.' }), about),
      h('label', {}, 'Who is it for?', audience),
      h('label', {}, 'Where are your users?', market),
      h('div', {}, go), status);
    const out = h('div');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (about.value.trim().length < 10) { status.textContent = 'Tell us in a sentence what your app does.'; about.focus(); return; }
      go.disabled = true; go.textContent = 'Searching and writing… about a minute'; status.textContent = '';
      try {
        const findings = r.items.filter((i) => i.level !== 'info').map((i) => ({ area: i.area, level: i.level, headline: i.headline }));
        const headers = { 'content-type': 'application/json' };
        const pk = (() => { try { return sessionStorage.getItem('unbork:preview') || ''; } catch { return ''; } })();
        if (pk) headers['x-unbork-preview'] = pk;
        const res = await fetch('/api/pack', { method: 'POST', headers, body: JSON.stringify({ url: r.url || r.finalUrl, about: about.value, audience: audience.value, market: market.value, findings }) });
        const data = await res.json().catch(() => null);
        if (data && data.ok && data.pack) {
          out.replaceChildren(packOutput(data.pack));
          form.hidden = true;
          if (typeof data.left === 'number') out.append(h('p', { class: 'muted', text: data.left ? `You can write this pack ${plural(data.left, 'more time', 'more times')} with this payment.` : 'That was the last rewrite this payment covers. Everything above is yours to keep.' }));
        }
        else status.textContent = (data && data.error) || 'We could not write your pack just now. Try again in a minute.';
      } catch { status.textContent = 'We could not reach the server. Check your connection and try again.'; }
      go.disabled = false; go.textContent = 'Write my launch pack';
    });
    box.append(h('p', { class: 'ai-label', text: 'Your launch pack' }),
      h('h3', { text: 'Now let’s get it in front of people.' }),
      h('p', { class: 'muted', text: 'Tell us three things. We read your live site and this report, search public forums for people asking for what you built, and write your launch. It takes about a minute. Nothing you type is stored.' }),
      form, out);
    return box;
  }

  function render(r) {
    const when = new Date(r.checkedAt);
    const areas = Array.isArray(r.areas) ? r.areas : [];
    const clear = areas.filter((a) => a.status === 'green').length;
    const pct = areas.length ? Math.round((clear / areas.length) * 5) * 20 : 0;
    const again = SAMPLE ? h('a', { class: 'btn ghost', href: '/', text: 'Check your own site' }) : h('button', { class: 'btn ghost', type: 'button', text: 'Check another site' });
    if (!SAMPLE) again.addEventListener('click', () => { input.value = ''; input.focus(); window.scrollTo({ top: 0 }); });
    const save = h('button', { class: 'btn ghost', type: 'button', text: 'Save as PDF' });
    save.addEventListener('click', () => window.print());

    const verdictText = r.ai && r.ai.text ? r.ai.text : plainVerdict(r);
    const verdictBox = h('div', { class: 'ai-box' },
      r.ai && r.ai.text ? h('p', { class: 'ai-label', text: 'Verdict, written by AI for this site' }) : h('p', { class: 'ai-label', text: 'Verdict' }),
      h('p', { text: verdictText }));

    out.replaceChildren(h('div', { class: 'wrap' },
      h('div', { class: 'r-head' },
        h('div', { class: 's-top' },
          h('div', { class: `ring p${pct}`, role: 'img', 'aria-label': `${clear} of ${areas.length} areas clear` }, h('b', {}, String(clear), h('small', { text: `/${areas.length}` }))),
          h('div', {}, h('p', { class: 'kicker', text: 'Your report' }),
            h('h2', { tabindex: '-1', id: 'report-title', class: 'r-title', text: verdictLine(r) }),
            h('p', { class: 'muted' }, h('code', { text: r.finalUrl || r.url }), `, ${when.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`))),
        h('div', { class: 'r-actions' }, save, again)),
      areaTiles(areas),
      verdictBox,
      areas.map((a) => areaSection(a, r.items)),
      h('div', { class: 'r-more' },
        r.safe && r.safe.length ? h('details', {}, h('summary', { text: `What is fine (${r.safe.length})` }), h('ul', { class: 'safe-list' }, r.safe.map((t) => h('li', { text: t })))) : null,
        r.notes && r.notes.length ? h('details', {}, h('summary', { text: `What we could not check (${r.notes.length})` }), h('ul', { class: 'note-list' }, r.notes.map((t) => h('li', { text: t })))) : null),
      unlockBlock(r),
      packBlock(r)));
    out.hidden = false;
    if (SAMPLE) return;
    out.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
    $('#report-title').focus({ preventScroll: true });
  }

  // The sample page draws a fixed example report with this same code, so what
  // people see there is exactly what a real report looks like.
  if (SAMPLE && out) {
    fetch('/assets/sample-report.json').then((res) => res.json()).then(render).catch(() => {
      out.replaceChildren(h('div', { class: 'wrap' }, h('p', { text: 'The sample report did not load. Refresh the page to try again.' })));
      out.hidden = false;
    });
  }
})();
