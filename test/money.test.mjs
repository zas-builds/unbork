// The pricing and cancellation pages are promises to a stranger about money,
// so they are held to stricter rules than ordinary copy: the same prices
// everywhere, payments final and said so in one place, no claim that anything
// is on sale while it is not, and no competitor talk.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pricing = readFileSync('public/pricing.html', 'utf8');
const refunds = readFileSync('public/refunds.html', 'utf8');
const home = readFileSync('public/index.html', 'utf8');
const terms = readFileSync('public/terms.html', 'utf8');
const toml = readFileSync('netlify.toml', 'utf8');

// The decided price, in one place. Changing it here should break every page
// that disagrees, which is the point.
const PRICE = '$8.99';

test('every page states the same price, in dollars only', () => {
  const sample = readFileSync('public/sample.html', 'utf8');
  const app = readFileSync('public/assets/app.js', 'utf8');
  for (const [name, html] of [['pricing', pricing], ['home', home], ['refunds', refunds], ['sample', sample]]) {
    assert.ok(html.includes(PRICE), `${name} must show the price`);
  }
  // No rupee price, and no older price, anywhere a buyer looks.
  for (const [name, text] of [['pricing', pricing], ['home', home], ['refunds', refunds], ['sample', sample], ['terms', terms], ['page script', app]]) {
    assert.doesNotMatch(text, /&#8377;|₹|rupee|\$9\b|\$19\b|\$24\b/i, `${name} still shows an old or rupee price`);
  }
});

test('nothing claims to be on sale while payments are off', () => {
  for (const [name, html] of [['pricing', pricing], ['home', home]]) {
    assert.match(html, /not on sale yet/i, `${name} must say plainly that it is not on sale`);
    assert.doesNotMatch(html, /<button[^>]*class="btn"[^>]*>(Buy|Pay|Unlock)/i, `${name} must not offer a live buy button`);
  }
  assert.match(pricing, /<button class="btn" type="button" disabled>/, 'the buy button stays disabled');
});

test('payments are final, said once on the cancellations page and nowhere in the selling copy', () => {
  assert.match(refunds, /not refundable/);
  // A payment that never unlocked is always put right.
  assert.match(refunds, /return the payment in full/);
  for (const [name, html] of [['home', home], ['pricing', pricing]]) {
    assert.doesNotMatch(html, /refund within|full refund|refundable for|no reason needed/i, `${name} still promises a refund`);
  }
  assert.doesNotMatch(readFileSync('public/assets/app.js', 'utf8'), /refundable|full refund/i, 'the report still promises a refund');
  // The terms point at both money pages rather than describing them.
  assert.match(terms, /href="\/pricing"/);
  assert.match(terms, /href="\/refunds"/);
});

test('two plans, Free and Unborked, priced the same on every page that shows them', () => {
  for (const [name, html] of [['home', home], ['pricing', pricing]]) {
    for (const plan of ['Free check', 'Unborked']) assert.ok(html.includes(`<h3>${plan}</h3>`), `${name} is missing the ${plan} plan`);
    assert.ok(!html.includes('<h3>Launch</h3>'), `${name} still sells the withdrawn Launch plan`);
    assert.ok(html.includes('$8.99<small>for 30 days</small>'), `${name} must show Unborked at $8.99 for 30 days`);
    assert.match(html, /Does not renew by itself/, `${name} must say Unborked does not renew`);
    assert.ok(!html.includes('Grow'), `${name} still names the old Grow plan`);
  }
  assert.match(terms, /id="plans"/);
  assert.match(terms, /up to 50 chat messages/, 'the terms state the chat limit the code enforces');
  assert.match(terms, /not a security certification/, 'Unborked status is never sold as a certificate');
});

test('the selling pages name no AI vendor and carry no self-undermining disclaimers', () => {
  const app = readFileSync('public/assets/app.js', 'utf8');
  for (const [name, text] of [['home', home], ['pricing', pricing], ['report script', app]]) {
    assert.doesNotMatch(text, /Claude|Anthropic/, `${name} names the AI vendor`);
    assert.doesNotMatch(text, /not legal advice|not a security audit/i, `${name} carries a disclaimer that belongs in the terms`);
  }
  // AI involvement is still said plainly.
  assert.match(home, /AI-powered/);
  assert.match(terms, /AI-powered/);
});

test('the design uses no gradients outside the score ring', () => {
  const css = readFileSync('public/assets/site.css', 'utf8');
  const uses = css.match(/(linear|radial)-gradient\(/g) || [];
  assert.equal(uses.length, 0, 'a linear or radial gradient crept back in');
});

test('the public pricing talks about Unbork, not about competitors', () => {
  for (const name of ['Vibe App Scanner', 'Termageddon', 'Termly']) {
    assert.ok(!pricing.includes(name), `pricing still names ${name}`);
    assert.ok(!home.includes(name), `home still names ${name}`);
  }
  assert.match(home, /href="\/refunds"/, 'the cancellations page is linked from the footer');
});

test('nothing is left unfinished except the operator details we are waiting on', () => {
  for (const [name, html] of [['pricing', pricing], ['refunds', refunds]]) {
    assert.doesNotMatch(html, /\[to be decided\]|lorem ipsum|placeholder text/i, `${name} has an unfinished marker`);
  }
  // The yellow placeholders are deliberate and only for the operator details.
  for (const m of refunds.matchAll(/class="todo">([^<]*)/g)) {
    assert.match(m[1], /to be added/, 'a placeholder that is not an operator detail');
  }
  assert.doesNotMatch(pricing, /class="todo"/, 'the pricing page needs no placeholder');
});

test('both pages are served at their clean address', () => {
  for (const path of ['/pricing', '/refunds']) {
    assert.ok(toml.includes(`from = "${path}"`), `${path} has no redirect`);
    assert.ok(toml.includes(`to = "${path}.html"`), `${path} does not point at its file`);
  }
});

test('every report opens with a verdict, even when the AI is off', () => {
  const app = readFileSync('public/assets/app.js', 'utf8');
  // The AI verdict is optional; the page must never show an empty box.
  assert.match(app, /function plainVerdict/);
  assert.match(app, /r\.ai && r\.ai\.text \? r\.ai\.text : plainVerdict\(r\)/);
  // And it is labelled as AI only when it was written by AI.
  assert.match(app, /r\.ai && r\.ai\.text \? h\('span', \{ class: 'doc-ai', text: ' Written by AI/);
});

test('the sample report is real report data, labelled as an example', () => {
  const sample = readFileSync('public/sample.html', 'utf8');
  const data = JSON.parse(readFileSync('public/assets/sample-report.json', 'utf8'));
  assert.match(sample, /data-page="sample"/);
  const plan = JSON.parse(readFileSync('public/assets/sample-plan.json', 'utf8'));
  assert.ok(plan.checklist.every((c) => c.guide && c.guide.steps.length), 'every sample checklist item has a real guide');
  assert.equal(plan.keyHash, undefined);
  assert.match(sample, /made up/i, 'the sample page must say the app is made up');
  assert.equal(data.sample, true);
  assert.ok(data.items.length >= 3 && data.items.every((i) => i.headline && i.plain), 'findings come from the real checks');
  assert.ok(data.items.some((i) => i.fix && i.fix.prompt), 'the paid fixes are shown');
  // Sample leads never link to a thread that does not exist.
  for (const l of data.samplePack.people.leads) assert.ok(l.example && !l.url, 'a sample lead carries a made-up link');
  assert.doesNotMatch(JSON.stringify(data), /127\.0\.0\.1|localhost/, 'the sample leaks the test address');
});
