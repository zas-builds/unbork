// Unborked plans: sign-in keys, the self-checking checklist, limits, and the
// payment that turns into a plan exactly once.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPlan, parseToken, keyMatches, tokenFor, applyReport, planView, chatLeft, addChat, canRecheck, canWritePack, cleanEmail, maskEmail, newRedSince, planFromPayment, savePending, planFromToken, savePlan, CHAT_LIMIT } from '../lib/plans.mjs';
import { memStores } from '../lib/memstore.mjs';
import { detectSetup, setupLine } from '../lib/host.mjs';
import { guideFor } from '../lib/guides.mjs';
import { unlockFromWebhook, planPrice, linkBody } from '../lib/payments.mjs';
import { duePlans } from '../netlify/functions/weekly.mjs';

const item = (id, level, area = 'safe') => ({ id, level, area, headline: `${id} headline`, plain: 'p' });
const report = (items) => ({ ok: true, items, areas: [], checkedAt: new Date().toISOString() });

test('a sign-in token opens only its own plan, and only the key that made it', () => {
  const { plan, key } = newPlan({ address: 'https://a.example', email: 'a@b.co' });
  const t = parseToken(tokenFor(plan, key));
  assert.equal(t.id, plan.id);
  assert.ok(keyMatches(plan, key));
  assert.equal(keyMatches(plan, key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A')), false);
  assert.equal(parseToken('nonsense'), null);
  assert.ok(!JSON.stringify(plan).includes(key), 'the key itself is never stored');
});

test('the checklist ticks itself only when a re-check stops finding the problem', () => {
  let { plan } = newPlan({ address: 'https://a.example', email: 'a@b.co' });
  plan = applyReport(plan, report([item('openai', 'red'), item('search-snippet', 'amber', 'findable'), item('headers', 'info')]), null);
  assert.deepEqual(plan.checklist.map((c) => [c.id, c.status, c.required]), [['openai', 'todo', true], ['search-snippet', 'todo', true], ['headers', 'todo', false]]);
  assert.equal(plan.unborkedAt, null);
  // A failed check changes nothing.
  assert.deepEqual(applyReport(plan, { ok: false }, null).checklist, plan.checklist);
  plan = applyReport(plan, report([item('search-snippet', 'amber', 'findable'), item('headers', 'info')]), null);
  assert.equal(plan.checklist.find((c) => c.id === 'openai').status, 'done');
  assert.equal(plan.unborkedAt, null, 'one required item is still open');
  plan = applyReport(plan, report([item('headers', 'info')]), null);
  assert.ok(plan.unborkedAt, 'every required item confirmed: Unborked, even with a recommended one open');
  // A problem that comes back reopens, and status is withdrawn.
  plan = applyReport(plan, report([item('openai', 'red'), item('headers', 'info')]), null);
  assert.equal(plan.checklist.find((c) => c.id === 'openai').status, 'todo');
  assert.equal(plan.unborkedAt, null);
  // A brand new problem is added.
  plan = applyReport(plan, report([item('openai', 'red'), item('no-dmarc', 'amber', 'email')]), null);
  assert.ok(plan.checklist.some((c) => c.id === 'no-dmarc'));
});

test('chat, re-check and pack limits hold', () => {
  let { plan } = newPlan({ address: 'https://a.example', email: 'a@b.co' });
  assert.equal(chatLeft(plan), CHAT_LIMIT.unborked);
  for (let i = 0; i < 100; i++) plan = addChat(plan, 'q', 'a');
  assert.equal(chatLeft(plan), 0);
  assert.ok(plan.chat.messages.length <= 40, 'only recent messages are kept');
  const now = new Date();
  assert.equal(canRecheck({ ...plan, lastCheck: now.toISOString() }, now), false);
  assert.equal(canRecheck({ ...plan, lastCheck: new Date(now - 61_000).toISOString() }, now), true);
  assert.equal(canWritePack({ ...plan, packAt: new Date(now - 6 * 864e5).toISOString() }, now), false);
  assert.equal(canWritePack({ ...plan, packAt: new Date(now - 7 * 864e5).toISOString() }, now), true);
});

test('the dashboard view never carries the key hash or the full email', () => {
  const { plan } = newPlan({ address: 'https://a.example', email: 'meera@example.com' });
  const view = planView(plan);
  assert.equal(view.keyHash, undefined);
  assert.equal(view.email, maskEmail('meera@example.com'));
  assert.ok(!JSON.stringify(view).includes('meera@'));
});

test('emails are checked before anything is stored', () => {
  assert.equal(cleanEmail(' Meera@Example.com '), 'meera@example.com');
  assert.equal(cleanEmail('not an email'), null);
  assert.equal(cleanEmail('a@b'), null);
});

test('a payment becomes one plan, however many times it arrives', async () => {
  const store = memStores()('unbork-plans');
  const reference = 'a'.repeat(24) + 'b'.repeat(8);
  await savePending(store, reference, { tier: 'unborked', address: 'https://a.example', email: 'a@b.co' });
  const viaWebhook = await planFromPayment(store, { reference, paymentId: 'pay_ABCDEFGH12', secret: 'x'.repeat(32), mintToken: false });
  assert.ok(viaWebhook.plan && viaWebhook.token === null, 'the webhook never mints a sign-in key');
  const viaReturn = await planFromPayment(store, { reference, paymentId: 'pay_ABCDEFGH12', secret: 'x'.repeat(32) });
  assert.equal(viaReturn.plan.id, viaWebhook.plan.id, 'same plan, not a second one');
  assert.ok(await planFromToken(store, viaReturn.token));
  const plans = (await store.list({ prefix: 'plan:' })).blobs;
  assert.equal(plans.length, 1);
  // A Launch payment has no pending Unborked record and makes no plan.
  assert.equal(await planFromPayment(store, { reference: 'c'.repeat(32), paymentId: 'pay_ZZZZZZZZ99', secret: 'x'.repeat(32) }), null);
});

test('an old plan stops opening 30 days after it ends', async () => {
  const store = memStores()('unbork-plans');
  const made = newPlan({ address: 'https://a.example', email: 'a@b.co', now: new Date('2026-01-01') });
  await savePlan(store, made.plan);
  assert.ok(await planFromToken(store, tokenFor(made.plan, made.key), new Date('2026-02-15')));
  assert.equal(await planFromToken(store, tokenFor(made.plan, made.key), new Date('2026-03-05')), null);
});

test('the webhook accepts each plan price and nothing else', () => {
  const body = (amount, currency = 'USD') => ({ event: 'payment_link.paid', payload: { payment_link: { entity: { reference_id: 'a'.repeat(32), status: 'paid', currency, amount, amount_paid: amount } }, payment: { entity: { id: 'pay_ABCDEFGH12' } } } });
  assert.equal(unlockFromWebhook(body(899)).tier, 'unborked');
  assert.equal(unlockFromWebhook(body(69900, 'INR')).why, 'wrong-amount', 'the withdrawn Launch price buys nothing');
  assert.equal(unlockFromWebhook(body(899, 'INR')).why, 'wrong-amount', 'rupees are not dollars');
  assert.equal(unlockFromWebhook(body(100)).why, 'wrong-amount');
  assert.equal(planPrice('unborked').amount, 899);
  assert.equal(planPrice('launch'), null);
  assert.match(linkBody({ amount: 899, currency: 'USD', reference: 'r', callbackUrl: 'https://x', tier: 'unborked' }).description, /Unborked/);
});

test('the host and builder are read from evidence, never guessed', () => {
  assert.equal(detectSetup({ headers: { server: 'Netlify' }, finalUrl: 'https://rota.example' }).host, 'netlify');
  assert.equal(detectSetup({ headers: { 'x-vercel-id': 'bom1::abc' }, finalUrl: 'https://rota.example' }).host, 'vercel');
  assert.equal(detectSetup({ finalUrl: 'https://rota.lovable.app' }).host, 'lovable');
  assert.equal(detectSetup({ html: '<script src="/x.js"></script><!-- lovable-tagger -->', finalUrl: 'https://a.example' }).builder, 'lovable');
  const none = detectSetup({ headers: { server: 'nginx' }, html: '<p>hi</p>', finalUrl: 'https://a.example' });
  assert.equal(none.host, null); assert.equal(none.builder, null);
  assert.equal(setupLine(none), null);
});

test('guides name the right place on a known host, and stay general otherwise', () => {
  const netlify = guideFor(item('headers', 'info'), { host: 'netlify', hostName: 'Netlify' });
  assert.ok(netlify.steps.some((s) => s.includes('_headers')));
  const lovable = guideFor(item('headers', 'info'), { host: 'lovable', hostName: 'Lovable' });
  assert.match(lovable.note, /recommended, not required/);
  const plain = guideFor(item('openai', 'red'), null);
  assert.ok(plain.steps[0].includes('stolen'));
  assert.ok(plain.confirm);
  assert.equal(guideFor(item('no-such-thing', 'red'), null), null);
});

test('weekly checks go to the plans waiting longest, and alert only on new red problems', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const p = (id, last, ends = '2027-01-01') => ({ id, report: {}, lastCheck: last, expiresAt: ends, createdAt: last });
  const due = duePlans([p('a', '2026-12-01'), p('b', '2026-12-18'), p('c', '2026-11-25'), p('d', '2026-11-01', '2026-12-01')], now);
  assert.deepEqual(due.map((x) => x.id), ['c', 'a']);
  assert.deepEqual(newRedSince({ items: [item('x', 'red')] }, { items: [item('x', 'red'), item('y', 'red'), item('z', 'amber')] }).map((i) => i.id), ['y']);
});
