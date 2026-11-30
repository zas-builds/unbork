// The weekly re-check for Unborked plans. Runs every hour and re-checks the
// two plans that have waited longest, once each is at least a week past its
// last weekly check, so the work stays well inside a scheduled function's
// time limit. An email goes out only when a new red problem appears.
// Also deletes plans 30 days after they ended.
//
// Off unless UNBORK_WEEKLY=on.

import { openPlans, readPlan, savePlan, applyReport, newRedSince, isActive, KEEP_AFTER_DAYS } from '../../lib/plans.mjs';
import { runScan } from '../../lib/scan.mjs';
import { mailConfig, sendMail, alertEmail } from '../../lib/mailer.mjs';

export const config = { schedule: '@hourly' };

const WEEK = 7 * 864e5;
export const PER_RUN = 2;

// Pure: which plans are due, oldest first.
export function duePlans(plans, now = Date.now()) {
  return plans
    .filter((p) => p && isActive(p, new Date(now)) && p.report && now - Date.parse(p.weeklyAt || p.lastCheck || p.createdAt) >= WEEK)
    .sort((a, b) => Date.parse(a.weeklyAt || a.lastCheck || a.createdAt) - Date.parse(b.weeklyAt || b.lastCheck || b.createdAt));
}

export default async function handler() {
  if (String(process.env.UNBORK_WEEKLY || '').toLowerCase() !== 'on') return new Response('off');
  const store = await openPlans();
  if (!store) return new Response('no store');
  const { blobs } = await store.list({ prefix: 'plan:' });
  const now = Date.now();
  const plans = [];
  for (const b of blobs.slice(0, 500)) {
    const plan = await readPlan(store, b.key.slice(5));
    if (!plan) continue;
    if (Date.parse(plan.expiresAt) + KEEP_AFTER_DAYS * 864e5 < now) { await store.delete(b.key); continue; }
    plans.push(plan);
  }
  const mail = mailConfig();
  const origin = process.env.URL || '';
  for (const plan of duePlans(plans, now).slice(0, PER_RUN)) {
    const report = await runScan(plan.address, { includeFixes: true }).catch(() => null);
    if (!report || !report.ok) { await savePlan(store, { ...plan, weeklyAt: new Date().toISOString() }); continue; }
    const fresh = newRedSince(plan.report, report);
    const next = { ...applyReport(plan, report, report.setup), weeklyAt: new Date().toISOString() };
    await savePlan(store, next);
    if (fresh.length && mail.on && plan.email && origin) await sendMail(mail, { to: plan.email, ...alertEmail(`${origin}/signin`, plan.address, fresh) });
  }
  return new Response('ok');
}
