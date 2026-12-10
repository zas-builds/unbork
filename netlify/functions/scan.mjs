// Netlify Function (v2: default export, Request in, Response out), served at
// /api/scan. All the work lives in ../../lib so it can be tested without a
// network or a deploy; this file only deals with HTTP.

import { runScan } from '../../lib/scan.mjs';
import { recordScanQuietly, checksToday } from '../../lib/counter.mjs';
import { isUnlocked } from '../../lib/unlocks.mjs';
import { paymentsConfig, paymentsReady, currencyFor, priceFor } from '../../lib/payments.mjs';
import { previewUnlocked } from '../../lib/preview.mjs';
import { aiConfig, writeSummary } from '../../lib/ai.mjs';

// Netlify enforces this before the function runs, on every plan:
// docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/
export const config = {
  path: '/api/scan',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

// Past this many checks in a day, reports still arrive in full but the short
// written verdict is the plain one, not an AI one. The AI account's own
// monthly spending limit sits behind this as a hard stop.
export const AI_VERDICTS_PER_DAY = 300;

const SECURITY = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...SECURITY },
});

// A whole report is a few kilobytes of plain English. ?view=summary returns
// just the verdict and the names of what was found, which is what counting
// across many sites needs. It strips information out, never adds any.
function summarise(report) {
  return {
    ok: true,
    url: report.url,
    status: report.status,
    verdict: report.verdict,
    found: report.items.map((i) => ({ id: i.id, level: i.level })),
    scripts: report.scripts,
    emailLookup: report.emailLookup,
    ms: report.ms,
  };
}

export default async function handler(request, context) {
  let target = null;
  let view = '';
  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    target = params.get('url');
    view = params.get('view') || '';
  } else if (request.method === 'POST') {
    const type = request.headers.get('content-type') || '';
    if (!/application\/json/i.test(type)) return json({ ok: false, error: 'Send JSON.' }, 415);
    const raw = await request.text();
    if (raw.length > 4096) return json({ ok: false, error: 'That is too long to be a web address.' }, 413);
    try {
      const body = JSON.parse(raw);
      target = body && typeof body.url === 'string' ? body.url : null;
    } catch { target = null; }
  } else {
    return json({ ok: false, error: 'Use GET or POST.' }, 405);
  }

  if (!target) return json({ ok: false, error: 'Please paste your site address.' }, 400);
  if (target.length > 2048) return json({ ok: false, error: 'That is too long to be a web address.' }, 400);

  // Has this address been paid for in the last seven days? The question is
  // asked of a store of one-way hashes, so answering it does not require
  // keeping anybody's address. Nothing is read at all while payments are off.
  const settings = paymentsConfig(process.env);
  const onSale = paymentsReady(settings) && settings.international;
  const paid = onSale ? await isUnlocked(target, settings.pepper) : false;

  try {
    const owner = previewUnlocked(request);
    const report = await runScan(target, { includeFixes: paid || owner });
    if (report.ok && report.full) {
      report.full.packReady = paid || owner;
      report.full.onSale = onSale;
      const country = context && context.geo && context.geo.country ? context.geo.country.code : '';
      const price = onSale ? priceFor(currencyFor(country, settings)) : null;
      report.full.price = price ? price.label : null;
    }
    // One number per day, nothing about the site or the visitor. See
    // lib/counter.mjs. Summary scans are ours: nothing on the site asks for
    // that view, so counting them would only flatter us.
    // The written verdict: a few seconds of Claude, only for a real visitor's
    // report, and never a reason for the report itself to fail.
    const ai = aiConfig();
    const today = report.ok && ai.on && view !== 'summary' ? await checksToday() : null;
    if (report.ok && ai.on && view !== 'summary' && today !== null && today < AI_VERDICTS_PER_DAY) {
      const summary = await writeSummary(report, ai).catch(() => null);
      if (summary) report.ai = summary;
    }
    if (view !== 'summary') await recordScanQuietly(report.ok ? 'ok' : 'failed');
    if (view === 'summary' && report.ok) return json(summarise(report));
    return json(report, report.ok ? 200 : 400);
  } catch (err) {
    await recordScanQuietly('failed');
    // Never leak internals: the message is for the person, not a developer.
    return json({ ok: false, error: 'Something went wrong at our end while checking your site. Please try again.' }, 500);
  }
}
