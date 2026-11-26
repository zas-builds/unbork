import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FINDABLE_CHECK, blocksEverything } from '../lib/checks/findable.mjs';
import { EMAIL_CHECK } from '../lib/checks/email.mjs';
import { readHead } from '../lib/meta.mjs';
import { orgDomain, sharedHost } from '../lib/domains.mjs';
import { lookupEmailDns } from '../lib/dns.mjs';
import { findKeys, KEY_CHECK } from '../lib/checks/keys.mjs';
import { KEYS } from './fixtures.mjs';

// The head Lovable ships every new project with, as published on a real
// lovable.app site on 26 Nov 2026 (the site itself is not named).
const LOVABLE_DEFAULT = `<!doctype html><html lang="en"><head>
<title>Lovable App</title>
<meta name="description" content="Lovable Generated Project">
<meta name="author" content="Lovable">
<meta property="og:title" content="Lovable App">
<meta property="og:description" content="Lovable Generated Project">
<meta property="og:image" content="https://lovable.dev/opengraph-image-p98pqg.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico">
</head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>`;

const TIDY = `<!doctype html><html lang="en"><head>
<title>Rota: shift planning for small cafés</title>
<meta name="description" content="Plan staff shifts in five minutes a week. Built for cafés with under 20 people.">
<meta property="og:title" content="Rota">
<meta property="og:image" content="https://rota.example/og.png">
<link rel="icon" href="/favicon.svg">
<link rel="canonical" href="https://www.rota.example/">
</head><body><main><h1>Rota</h1><p>Plan staff shifts in five minutes a week.</p></main></body></html>`;

const site = (html, extra = {}) => ({
  finalUrl: 'https://rota.example/', status: 200, headers: {}, html,
  head: readHead(html), robots: { text: '' }, ogImage: null, sitemap: { declared: true },
  assets: [], ...extra,
});

test('the head of a page is read without a parser', () => {
  const h = readHead(LOVABLE_DEFAULT);
  assert.equal(h.title, 'Lovable App');
  assert.equal(h.description, 'Lovable Generated Project');
  assert.match(h.ogImage, /lovable\.dev/);
  assert.equal(h.icon, true);
  assert.equal(h.lang, 'en');
});

test('a site still wearing the builder template is told so, with Google and share previews', () => {
  const r = FINDABLE_CHECK.run(site(LOVABLE_DEFAULT, { finalUrl: 'https://myapp.lovable.app/', ogImage: { status: 200, type: 'image/png' } }));
  const ids = r.items.map((i) => i.id);
  assert.ok(ids.includes('search-snippet'));
  assert.ok(ids.includes('share-preview'));
  assert.equal(r.items.find((i) => i.id === 'share-preview').headline, 'Shared links show Lovable’s picture, not yours');
  assert.ok(ids.includes('shared-address'));
  assert.ok(!ids.includes('ai-cant-read'), 'Lovable hosting pre-renders for crawlers, so this must not fire');
  assert.ok(r.items.every((i) => i.level !== 'red'), 'nothing in search is ever red');
});

test('a tidy site on its own domain gets no amber, and www is the same site', () => {
  const r = FINDABLE_CHECK.run(site(TIDY, { ogImage: { status: 200, type: 'image/png' } }));
  assert.deepEqual(r.items.filter((i) => i.level === 'amber'), []);
  assert.ok(r.safe.some((s) => /own title and description/.test(s)));
});

test('noindex in a header or tag, and a robots.txt that blocks all, are reported', () => {
  const byHeader = FINDABLE_CHECK.run(site(TIDY, { headers: { 'x-robots-tag': 'noindex, nofollow' } }));
  assert.ok(byHeader.items.some((i) => i.id === 'noindex'));
  const byTag = FINDABLE_CHECK.run(site(TIDY.replace('<head>', '<head><meta name="robots" content="noindex">')));
  assert.ok(byTag.items.some((i) => i.id === 'noindex'));
  assert.equal(blocksEverything('User-agent: *\nDisallow: /'), true);
  assert.equal(blocksEverything('User-agent: *\nDisallow: /admin'), false);
  assert.equal(blocksEverything('User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow:'), false, 'one bad bot blocked is fine');
  assert.equal(blocksEverything(''), false);
});

test('a canonical tag pointing at another domain is caught; a broken share image too', () => {
  const moved = FINDABLE_CHECK.run(site(TIDY.replace('https://www.rota.example/', 'https://rota-old.lovable.app/'), { ogImage: { status: 404, type: 'text/html' } }));
  assert.ok(moved.items.some((i) => i.id === 'canonical-elsewhere'));
  assert.ok(moved.items.find((i) => i.id === 'share-preview').list.some((t) => /does not load \(it answers 404\)/.test(t)));
});

test('an empty single-page app on another host is flagged for AI crawlers, as advice only', () => {
  const html = TIDY.replace(/<main>[\s\S]*<\/main>/, '<div id="root"></div><script src="/a.js"></script>');
  const r = FINDABLE_CHECK.run(site(html, { finalUrl: 'https://rota.netlify.app/', ogImage: { status: 200, type: 'image/png' } }));
  const ai = r.items.find((i) => i.id === 'ai-cant-read');
  assert.equal(ai.level, 'info');
  assert.ok(ai.sources.length);
});

test('domains: shared hosts and the domain that owns email', () => {
  assert.equal(sharedHost('myapp.lovable.app'), 'lovable.app');
  assert.equal(sharedHost('rota.example'), null);
  assert.equal(orgDomain('www.rota.example'), 'rota.example');
  assert.equal(orgDomain('app.shop.co.uk'), 'shop.co.uk');
  assert.equal(orgDomain('my.startup.co.in'), 'startup.co.in');
  assert.equal(orgDomain('8.8.8.8'), null);
});

const dnsSite = (dns, extra = {}) => ({ finalUrl: 'https://rota.example/', html: '', assets: [], emailDomain: 'rota.example', dns, ...extra });
const DNS = (o) => ({ domain: 'rota.example', known: true, spf: [], dmarc: [], mx: [], dkim: [], ...o });

test('email: two SPF records, a +all and a missing DMARC are each explained', () => {
  const two = EMAIL_CHECK.run(dnsSite(DNS({ mx: ['mx.example'], spf: ['v=spf1 include:a ~all', 'v=spf1 include:b ~all'], dmarc: ['v=DMARC1; p=none'] })));
  assert.deepEqual(two.items.map((i) => i.id), ['spf-multiple']);
  const open = EMAIL_CHECK.run(dnsSite(DNS({ mx: ['mx.example'], spf: ['v=spf1 +all'] })));
  assert.deepEqual(open.items.map((i) => i.id).sort(), ['no-dmarc', 'spf-allows-anyone']);
  const good = EMAIL_CHECK.run(dnsSite(DNS({ mx: ['mx.example'], spf: ['v=spf1 include:_spf.google.com ~all'], dmarc: ['v=DMARC1; p=none'], dkim: ['google'] })));
  assert.deepEqual(good.items, []);
  assert.equal(good.safe.length, 3);
});

test('email: a lookup that failed is never reported as missing settings', () => {
  const r = EMAIL_CHECK.run(dnsSite({ domain: 'rota.example', known: false, spf: [], dmarc: [], mx: [], dkim: [] }));
  assert.deepEqual(r.items, []);
  assert.match(r.notes[0], /could not read the email settings/);
});

test('email: a shared address is not looked up, and Supabase sign-up is advice only', () => {
  const js = 'const s=createClient("https://abc.supabase.co","k");await s.auth.signUp({email,password})';
  const r = EMAIL_CHECK.run({ finalUrl: 'https://rota.lovable.app/', html: '', assets: [{ status: 200, body: js }], emailDomain: null, dns: null });
  assert.deepEqual(r.items.map((i) => [i.id, i.level]), [['supabase-default-email', 'info']]);
  assert.match(r.notes[0], /shared lovable\.app address/);
});

test('DNS lookups: SPF and DMARC are read, a timeout gives "unknown"', async () => {
  const records = {
    'rota.example': ['v=spf1 include:_spf.google.com ~all', 'google-site-verification=x'],
    '_dmarc.rota.example': ['v=DMARC1; p=none'],
    'google._domainkey.rota.example': ['v=DKIM1; k=rsa; p=MIIB'],
  };
  const resolver = {
    txt: async (n) => { if (records[n]) return records[n]; const e = new Error('none'); e.code = 'ENOTFOUND'; throw e; },
    mx: async () => ['aspmx.l.google.com'],
  };
  const d = await lookupEmailDns('rota.example', resolver);
  assert.equal(d.known, true);
  assert.deepEqual(d.spf, ['v=spf1 include:_spf.google.com ~all']);
  assert.deepEqual(d.dkim, ['google']);
  const slow = { txt: () => new Promise(() => {}), mx: () => new Promise(() => {}) };
  const t = await lookupEmailDns('rota.example', slow, { deadlineMs: 50 });
  assert.equal(t.known, false);
});

test('bill risk: a Google key is fine for Firebase but red when it calls Gemini', () => {
  const firebase = KEY_CHECK.run({ finalUrl: 'x', html: `apiKey:"${KEYS.firebase}"`, assets: [], scriptsFound: 0, scriptsFetched: 0 });
  assert.equal(firebase.items.length, 0);
  const gemini = KEY_CHECK.run({ finalUrl: 'x', html: `fetch("https://generativelanguage.googleapis.com/v1beta/models?key=${KEYS.firebase}")`, assets: [], scriptsFound: 0, scriptsFetched: 0 });
  assert.equal(gemini.items[0].level, 'red');
  assert.equal(gemini.items[0].headline, 'Anyone can run up your AI bill');
  const groq = findKeys([{ where: 'a.js', text: `k="gsk_${'FAKE'.repeat(11)}"` }]);
  assert.equal(groq[0].kind, 'groq');
});
