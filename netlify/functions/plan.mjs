// An Unborked plan: read it, re-check the site, or write a fresh launch pack.
// Served at /api/plan. The sign-in token travels in the x-unbork-plan header,
// never in the address, so it does not end up in logs.

import { json, readJson, planToken } from '../../lib/http.mjs';
import { openPlans, planFromToken, planView, applyReport, savePlan, canRecheck, isActive, canWritePack, PACK_GAP_DAYS } from '../../lib/plans.mjs';
import { runScan } from '../../lib/scan.mjs';
import { aiConfig, writePack } from '../../lib/ai.mjs';
import { readHead } from '../../lib/meta.mjs';

export const config = {
  path: '/api/plan',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const NOT_FOUND = 'That sign-in link is not valid any more. Ask for a new one on the sign-in page.';

export default async function handler(request) {
  const store = await openPlans();
  if (!store) return json({ ok: false, error: 'Plans are not available right now. Try again in a minute.' }, 503);
  let plan = await planFromToken(store, planToken(request));
  if (!plan) return json({ ok: false, error: NOT_FOUND }, 401);

  if (request.method === 'GET') {
    // The first time a plan is opened it has no report yet: check the site.
    if (!plan.report && isActive(plan)) {
      const report = await runScan(plan.address, { includeFixes: true, allowLocal: process.env.UNBORK_DEV_LOCAL === '1' && !process.env.NETLIFY }).catch(() => null);
      if (report && report.ok) { plan = applyReport(plan, report, report.setup); await savePlan(store, plan); }
    }
    return json({ ok: true, plan: planView(plan) });
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'Use GET or POST.' }, 405);

  const { body, error } = await readJson(request, 4000);
  if (error) return error;
  if (!isActive(plan)) return json({ ok: false, error: 'This plan has ended. Your checklist stays readable for 30 days.', plan: planView(plan) }, 403);

  if (body.action === 'recheck') {
    if (!canRecheck(plan)) return json({ ok: false, error: 'Checked a moment ago. Give it a minute, then try again.', plan: planView(plan) }, 429);
    const report = await runScan(plan.address, { includeFixes: true, allowLocal: process.env.UNBORK_DEV_LOCAL === '1' && !process.env.NETLIFY }).catch(() => null);
    if (!report || !report.ok) return json({ ok: false, error: (report && report.error) || 'We could not reach your site just now. Nothing on your checklist has changed.', plan: planView(plan) }, 502);
    plan = applyReport(plan, report, report.setup);
    await savePlan(store, plan);
    return json({ ok: true, plan: planView(plan) });
  }

  if (body.action === 'pack') {
    const ai = aiConfig();
    if (!ai.on) return json({ ok: false, error: 'The launch pack is not switched on yet.' }, 503);
    if (!canWritePack(plan)) return json({ ok: false, error: `Your plan writes a fresh pack once every ${PACK_GAP_DAYS} days. Your current pack is below.`, plan: planView(plan) }, 429);
    const about = String(body.about || '').trim().slice(0, 400);
    if (about.length < 10) return json({ ok: false, error: 'Tell us in a sentence what your app does.' }, 400);
    const head = readHead('');
    head.title = (plan.report && plan.report.siteTitle) || '';
    const findings = ((plan.report && plan.report.items) || []).filter((i) => i.level !== 'info').slice(0, 25).map((i) => ({ area: i.area, level: i.level, headline: i.headline }));
    const pack = await writePack({ head, url: plan.address, about, audience: String(body.audience || '').slice(0, 300), market: String(body.market || '').slice(0, 120), findings }, ai).catch(() => null);
    if (!pack) return json({ ok: false, error: 'We could not write your pack just now. This attempt does not count. Try again in a minute.' }, 502);
    plan = { ...plan, pack, packAt: new Date().toISOString(), packAbout: { about, audience: String(body.audience || '').slice(0, 300), market: String(body.market || '').slice(0, 120) } };
    await savePlan(store, plan);
    return json({ ok: true, plan: planView(plan) });
  }

  return json({ ok: false, error: 'Unknown action.' }, 400);
}
