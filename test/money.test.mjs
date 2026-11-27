// The pricing and refund pages are promises to a stranger about money, so they
// are held to stricter rules than ordinary copy: one price, stated the same way
// everywhere, a refund window that matches the terms, no claim that anything is
// on sale while it is not, and every competitor figure linked to the page it
// came from.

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
const INR = '&#8377;699';

test('every page states the same price', () => {
  for (const [name, html] of [['pricing', pricing], ['home', home], ['refunds', refunds]]) {
    assert.ok(html.includes(INR), `${name} must show the price`);
    assert.doesNotMatch(html, /\$\d+ (if|outside|elsewhere)|\$19\b/, `${name} still shows a separate dollar price`);
  }
  // No stray older price anywhere.
  for (const html of [pricing, home, refunds]) {
    assert.doesNotMatch(html, /\$9\b|\$19\b|&#8377;799|₹799|&#8377;1,499|₹1,499/, 'an old price is still on the page');
  }
});

test('nothing claims to be on sale while payments are off', () => {
  for (const [name, html] of [['pricing', pricing], ['home', home]]) {
    assert.match(html, /not on sale yet/i, `${name} must say plainly that it is not on sale`);
    assert.doesNotMatch(html, /<button[^>]*class="btn"[^>]*>(Buy|Pay|Unlock)/i, `${name} must not offer a live buy button`);
  }
  assert.match(pricing, /<button class="btn" type="button" disabled>/, 'the buy button stays disabled');
});

test('the refund window is seven days and says so everywhere', () => {
  assert.match(refunds, /within seven days/);
  assert.match(pricing, /seven days/);
  assert.match(refunds, /do not have to give a reason/i);
  // The terms must point at both money pages rather than describing them.
  assert.match(terms, /href="\/pricing"/);
  assert.match(terms, /href="\/refunds"/);
});

test('the public pricing talks about Unbork, not about competitors', () => {
  for (const name of ['Vibe App Scanner', 'Termageddon', 'Termly']) {
    assert.ok(!pricing.includes(name), `pricing still names ${name}`);
    assert.ok(!home.includes(name), `home still names ${name}`);
  }
  assert.match(pricing, /href="\/refunds"/, 'the refund policy is linked from pricing');
  assert.match(home, /href="\/refunds"/, 'and from the home page');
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
  assert.match(app, /'Verdict, written by AI for this site'/);
});
