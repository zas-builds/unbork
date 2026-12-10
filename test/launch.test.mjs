// Launch-readiness checks (10 Dec). Each one must stay quiet on a normal,
// healthy page and speak only on clear evidence.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_CHECK, hasViewport, insecureAssets, stripeMode } from '../lib/checks/launch.mjs';
import { guideFor } from '../lib/guides.mjs';

const good = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>App</title></head><body><div id="root"></div></body></html>';
const site = (over = {}) => ({ html: good, finalUrl: 'https://a.example/', inline: [], assets: [{ url: 'https://a.example/app.js', body: 'console.log(1)', bytes: 400_000 }], scriptsFound: 1, scriptsFetched: 1, ...over });
const ids = (out) => out.items.map((i) => i.id);

test('a healthy page raises nothing and lists what is fine', () => {
  const out = LAUNCH_CHECK.run(site());
  assert.deepEqual(out.items, []);
  assert.ok(out.safe.some((s) => /phones/.test(s)));
  assert.ok(out.safe.some((s) => /0\.4 MB/.test(s)));
});

test('no viewport is amber; a page that is not HTML says nothing', () => {
  assert.equal(hasViewport(good), true);
  const out = LAUNCH_CHECK.run(site({ html: '<html><head><title>x</title></head><body></body></html>' }));
  assert.deepEqual(ids(out), ['no-viewport']);
  assert.equal(out.items[0].level, 'amber');
  assert.deepEqual(LAUNCH_CHECK.run(site({ html: '{"ok":true}' })).items, []);
});

test('http files on an https page are listed; links, localhost and http pages are not', () => {
  const html = '<html><head><meta name="viewport" content="x"><script src="http://cdn.example/a.js"></script><link rel="stylesheet" href="http://cdn.example/s.css"><link rel="canonical" href="http://a.example/"></head><body><a href="http://elsewhere.example">x</a><img src="http://localhost:3000/i.png"></body></html>';
  assert.deepEqual(insecureAssets(html, 'https://a.example/'), ['http://cdn.example/a.js', 'http://cdn.example/s.css']);
  assert.deepEqual(insecureAssets(html, 'http://a.example/'), []);
  assert.deepEqual(ids(LAUNCH_CHECK.run(site({ html }))), ['mixed-content']);
});

test('a Stripe test key alone is amber; test and live together are fine', () => {
  const t = 'pk_test_' + 'a'.repeat(24), l = 'pk_live_' + 'b'.repeat(24);
  assert.deepEqual(stripeMode([t]), { test: true, live: false });
  const out = LAUNCH_CHECK.run(site({ assets: [{ body: `var k="${t}"`, bytes: 10 }] }));
  assert.deepEqual(ids(out), ['stripe-test-mode']);
  assert.ok(!JSON.stringify(out).includes(t), 'the key itself is never repeated');
  assert.deepEqual(LAUNCH_CHECK.run(site({ assets: [{ body: `${t} ${l}`, bytes: 10 }] })).items, []);
});

test('lorem ipsum on the page is amber, only in code is worth knowing', () => {
  const html = good.replace('<div id="root"></div>', '<p>Lorem ipsum dolor sit amet</p>');
  assert.equal(LAUNCH_CHECK.run(site({ html })).items[0].level, 'amber');
  const code = LAUNCH_CHECK.run(site({ assets: [{ body: '"Lorem ipsum dolor sit"', bytes: 10 }] }));
  assert.equal(code.items[0].id, 'placeholder-text');
  assert.equal(code.items[0].level, 'info');
});

test('heavy code: worth knowing from 2.5 MB, amber from 5 MB, never a failed file', () => {
  const big = (b) => LAUNCH_CHECK.run(site({ assets: [{ body: 'x', bytes: b }, { error: 'timeout', bytes: 9e9 }] })).items;
  assert.deepEqual(big(2_000_000), []);
  assert.equal(big(3_000_000)[0].level, 'info');
  assert.equal(big(6_000_000)[0].level, 'amber');
  assert.match(big(6_000_000)[0].headline, /6\.0 MB/);
});

test('every new finding has a guide with a task name', () => {
  for (const id of ['no-viewport', 'mixed-content', 'stripe-test-mode', 'placeholder-text', 'heavy-code']) {
    const g = guideFor({ id, area: 'works', headline: 'h' }, null);
    assert.ok(g && g.task && g.task !== 'h' && g.steps.length >= 2 && g.prompt, id);
  }
});
