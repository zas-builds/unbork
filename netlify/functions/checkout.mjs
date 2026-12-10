// Start a payment for Unborked, the one paid plan. Served at /api/checkout.
//
// The address and the buyer's email are kept in a pending record (needed to
// make the plan once the payment lands); Razorpay only gets a one-way hash of
// the address. The server sets the amount; the page cannot.
//
// The owner's preview key can open an Unborked plan without paying, so the
// dashboard can be tested before payments are switched on.

import { paymentsConfig, paymentsReady, planPrice, createPaymentLink } from '../../lib/payments.mjs';
import { addressKey, referenceFor, canonicalAddress } from '../../lib/unlocks.mjs';
import { normaliseUrl } from '../../lib/url.mjs';
import { json, readJson } from '../../lib/http.mjs';
import { openPlans, savePending, cleanEmail, newPlan, savePlan, tokenFor, addToEmailIndex } from '../../lib/plans.mjs';
import { previewUnlocked } from '../../lib/preview.mjs';

export const config = {
  path: '/api/checkout',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

export default async function handler(request) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST.' }, 405);
  const { body, error } = await readJson(request, 4096);
  if (error) return error;

  const tier = 'unborked';
  const checked = normaliseUrl(typeof body.url === 'string' ? body.url : '');
  if (checked.error) return json({ ok: false, error: checked.error }, 400);
  const email = cleanEmail(body.email);
  if (!email) return json({ ok: false, error: 'Add the email address your sign-in link should go to.' }, 400);
  const settings = paymentsConfig(process.env);

  if (previewUnlocked(request)) {
    const store = await openPlans();
    if (!store) return json({ ok: false, error: 'Plans are not available right now.' }, 503);
    const { address } = canonicalAddress(checked.url);
    const made = newPlan({ tier, address: address || checked.url, email, paymentRef: 'preview' });
    await savePlan(store, made.plan);
    if (settings.pepper.length >= 32) await addToEmailIndex(store, email, made.plan.id, settings.pepper);
    return json({ ok: true, dashboard: `/dashboard#k=${tokenFor(made.plan, made.key)}` });
  }

  if (!paymentsReady(settings) || !settings.international) return json({ ok: false, error: 'Paid plans are not on sale yet. Nothing has been charged.' }, 503);
  const { key, error: keyError } = addressKey(checked.url, settings.pepper);
  if (keyError) return json({ ok: false, error: 'Paid plans are not on sale yet. Nothing has been charged.' }, 503);

  const price = planPrice(tier);
  const reference = referenceFor(key);
  const store = await openPlans();
  if (!store) return json({ ok: false, error: 'We could not start the payment. Nothing has been charged. Try again in a minute.' }, 503);
  const { address } = canonicalAddress(checked.url);
  await savePending(store, reference, { tier, address: address || checked.url, email });

  const origin = new URL(request.url).origin;
  const link = await createPaymentLink(settings, { amount: price.amount, currency: price.currency, reference, tier, callbackUrl: `${origin}/api/unlock` });
  if (!link.ok) return json({ ok: false, error: 'We could not start the payment. Nothing has been charged. Please try again in a minute.' }, 502);
  return json({ ok: true, payUrl: link.payUrl, price: price.label });
}
