// The deeper outside checks. The rule they are held to: report only what the
// content proves, never a status code alone, so a host that answers every
// address with its normal page is never accused of leaking.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPOSURE_CHECK, LINKS_CHECK, ACCESS_CHECK, CERT_CHECK, isEnvFile, envNames, accessIssues } from '../lib/checks/deeper.mjs';
import { internalLinks } from '../lib/fetchSite.mjs';

const r = (status, body, url = 'https://a.example/x') => ({ status, body, url, finalUrl: url });
const shell = '<!doctype html><html><head></head><body><div id="root"></div></body></html>';

test('a host that serves its page for /.env is not a leak', () => {
  const out = EXPOSURE_CHECK.run({ exposure: { envFile: r(200, shell), gitFile: r(200, shell) } });
  assert.equal(out.items.length, 0);
});

test('a real .env file is red, and the report names settings, never values', () => {
  const body = 'VITE_SUPABASE_URL=https://x.supabase.co\nOPENAI_API_KEY=sk-secret-value\n# comment\n';
  assert.ok(isEnvFile(r(200, body)));
  const out = EXPOSURE_CHECK.run({ exposure: { envFile: r(200, body, 'https://a.example/.env'), gitFile: r(404, '') } });
  assert.equal(out.items[0].id, 'exposed-env');
  assert.equal(out.items[0].level, 'red');
  assert.ok(!JSON.stringify(out).includes('sk-secret-value'), 'a secret value is never repeated');
  assert.deepEqual(envNames(body), ['VITE_SUPABASE_URL', 'OPENAI_API_KEY']);
  assert.equal(isEnvFile(r(200, 'ONE=1')), false, 'one line is not enough evidence');
});

test('a real git config is red; a 404 is quiet and counted as fine', () => {
  assert.equal(EXPOSURE_CHECK.run({ exposure: { envFile: r(404, ''), gitFile: r(200, '[core]\n\trepositoryformatversion = 0\n') } }).items[0].id, 'exposed-git');
  const fine = EXPOSURE_CHECK.run({ exposure: { envFile: r(404, 'Not found'), gitFile: r(404, 'Not found') } });
  assert.equal(fine.items.length, 0);
  assert.equal(fine.safe.length, 1);
});

test('a source map is worth knowing, not an alarm', () => {
  const out = EXPOSURE_CHECK.run({ exposure: { sourceMap: r(200, '{"version":3,"sources":[]}'), mapUrl: 'https://a.example/assets/i.js.map' } });
  assert.equal(out.items[0].level, 'info');
});

test('only same-site links are followed, and only real errors count', () => {
  const html = '<a href="/pricing">P</a><a href="#top">T</a><a href="mailto:a@b.c">M</a><a href="https://other.example/x">O</a><a href="/pricing">P again</a><a href=\'/about\'>A</a>';
  assert.deepEqual(internalLinks(html, 'https://a.example/'), ['https://a.example/pricing', 'https://a.example/about']);
  const out = LINKS_CHECK.run({ linkChecks: [{ url: 'https://a.example/pricing', status: 200 }, { url: 'https://a.example/old', status: 404 }, { url: 'https://a.example/x', status: 403 }, { url: 'https://a.example/y', status: null, error: 'timeout' }] });
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].list.length, 1, 'a 403 bot wall or a timeout is not a broken link');
});

test('accessibility basics read the page, and an empty app shell says nothing', () => {
  const a = accessIssues('<img src="a.png"><img src="b.png" alt=""><label for="e">Email</label><input id="e"><input name="q" placeholder="Search"><input type="hidden"><button>Go</button>');
  assert.deepEqual(a, { images: 2, noAlt: 1, inputs: 2, unlabelled: 1 });
  assert.equal(ACCESS_CHECK.run({ html: shell }).items.length, 0);
});

test('a certificate close to expiry is amber; a healthy one is fine', () => {
  const soon = new Date(Date.now() + 5 * 864e5).toISOString();
  const later = new Date(Date.now() + 60 * 864e5).toISOString();
  assert.equal(CERT_CHECK.run({ certUntil: soon }).items[0].level, 'amber');
  assert.equal(CERT_CHECK.run({ certUntil: later }).items.length, 0);
  assert.equal(CERT_CHECK.run({}).items.length, 0);
});

test('a site that turns automated visitors away is never called broken', async () => {
  const { turnedAway } = await import('../lib/scan.mjs');
  assert.equal(turnedAway({ status: 403, html: 'Forbidden' }), true);
  assert.equal(turnedAway({ status: 503, html: '<title>Just a moment...</title>' }), true);
  assert.equal(turnedAway({ status: 503, html: 'Service Unavailable' }), false, 'a real outage is still reported');
  assert.equal(turnedAway({ status: 404, html: 'Not found' }), false);
  const { DEEP_LINK_CHECK } = await import('../lib/checks/deepLinks.mjs');
  const out = DEEP_LINK_CHECK.run({ probe: { status: 403, body: 'Forbidden' }, html: '<div id="root"></div><script src="/a.js"></script>', assets: [], status: 200 });
  assert.equal(out.items.length, 0);
});

test('a server-rendered app with its own not-found page is not called broken', async () => {
  const { DEEP_LINK_CHECK } = await import('../lib/checks/deepLinks.mjs');
  const home = '<html><head><link rel="stylesheet" href="/assets/root-a1b2c3d4.css"></head><body><div id="root"></div><script type="module">import("/assets/entry-9f8e7d6c.js")</script></body></html>';
  const own404 = '<html><head><link rel="stylesheet" href="/assets/root-a1b2c3d4.css"></head><body><h1>Not found</h1></body></html>';
  const generic404 = '<html><body><h1>Page not found</h1><p>Looks like you followed a broken link.</p></body></html>';
  const site = { html: home, assets: [], inline: ['import("/assets/entry-9f8e7d6c.js")'], status: 200 };
  assert.equal(DEEP_LINK_CHECK.run({ ...site, probe: { status: 404, body: own404, url: 'https://a.example/x' } }).items.length, 0);
  assert.equal(DEEP_LINK_CHECK.run({ ...site, probe: { status: 404, body: generic404, url: 'https://a.example/x' } }).items[0].id, 'deep-links');
});
