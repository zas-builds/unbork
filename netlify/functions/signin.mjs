// Ask for a fresh sign-in link by email. Served at /api/signin.
//
// The answer is the same whether or not the email has a plan, so the page
// cannot be used to find out who is a customer.

import { json, readJson } from '../../lib/http.mjs';
import { openPlans, cleanEmail, plansForEmail, readPlan, rotateKey, KEEP_AFTER_DAYS } from '../../lib/plans.mjs';
import { mailConfig, sendMail, signInEmail } from '../../lib/mailer.mjs';
import { paymentsConfig } from '../../lib/payments.mjs';

export const config = {
  path: '/api/signin',
  rateLimit: { windowLimit: 3, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const SENT = 'If that email has an Unborked plan, a sign-in link is on its way. It replaces any link you had before. Check your spam folder if it does not arrive within a few minutes.';

export default async function handler(request) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST.' }, 405);
  const mail = mailConfig();
  if (!mail.on) return json({ ok: false, error: 'Sign-in by email is not switched on yet. Use the link from your payment page.' }, 503);
  const { body, error } = await readJson(request, 1000);
  if (error) return error;
  const email = cleanEmail(body.email);
  if (!email) return json({ ok: false, error: 'That does not look like an email address.' }, 400);
  const secret = paymentsConfig(process.env).pepper;
  const store = await openPlans();
  if (!store || secret.length < 32) return json({ ok: false, error: 'Sign-in is not available right now. Try again in a minute.' }, 503);

  const origin = new URL(request.url).origin;
  const ids = await plansForEmail(store, email, secret);
  const now = Date.now();
  for (const id of ids.slice(-3)) {
    const plan = await readPlan(store, id);
    if (!plan || plan.email !== email) continue;
    if (Date.parse(plan.expiresAt) + KEEP_AFTER_DAYS * 864e5 < now) continue;
    const { token } = await rotateKey(store, plan);
    const msg = signInEmail(`${origin}/dashboard#k=${token}`, plan.address);
    await sendMail(mail, { to: email, ...msg });
  }
  return json({ ok: true, message: SENT });
}
