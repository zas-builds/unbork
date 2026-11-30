// The launch pack: the AI-written half of the paid report. Served at /api/pack.
//
// Only for an address that has been paid for (or the owner's preview key),
// and only while the AI switch is on. The browser sends the address, the two
// or three lines the owner wrote about their app, and the headlines of the
// findings it was just shown. We read the live page's head again ourselves,
// so the title and description the pack works from are the site's own.
//
// Nothing about the pack is stored: it goes back to the browser and is gone.
// The only thing written is a count on the payment record (see unlocks.mjs).

import { safeFetch } from '../../lib/safeFetch.mjs';
import { normaliseUrl } from '../../lib/url.mjs';
import { readHead } from '../../lib/meta.mjs';
import { unlockRecord, packsLeft, countPack, MAX_PACKS } from '../../lib/unlocks.mjs';
import { paymentsConfig, paymentsReady } from '../../lib/payments.mjs';
import { previewUnlocked } from '../../lib/preview.mjs';
import { aiConfig, writePack } from '../../lib/ai.mjs';

export const config = {
  path: '/api/pack',
  rateLimit: { windowLimit: 4, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" },
});

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

async function liveHead(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await safeFetch(url, { signal: ctrl.signal, headers: { accept: 'text/html' } });
    const html = (await res.text()).slice(0, 300_000);
    return readHead(html);
  } catch {
    return readHead('');
  } finally { clearTimeout(t); }
}

export default async function handler(request) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST.' }, 405);
  if (!/application\/json/i.test(request.headers.get('content-type') || '')) return json({ ok: false, error: 'Send JSON.' }, 415);
  const raw = await request.text();
  if (raw.length > 8000) return json({ ok: false, error: 'That is more than we need. Keep each answer to a few lines.' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Send JSON.' }, 400); }

  const { url, error } = normaliseUrl(str(body.url, 2048));
  if (error) return json({ ok: false, error }, 400);
  const about = str(body.about, 400).trim();
  if (about.length < 10) return json({ ok: false, error: 'Tell us in a sentence what your app does, so the pack is about your app and not a guess.' }, 400);

  const ai = aiConfig();
  if (!ai.on) return json({ ok: false, error: 'The launch pack is not switched on yet. Nothing has been charged for it.' }, 503);

  const settings = paymentsConfig(process.env);
  const owner = previewUnlocked(request);
  const found = !owner && paymentsReady(settings) ? await unlockRecord(url, settings.pepper) : null;
  if (!found && !owner) return json({ ok: false, error: 'The launch pack comes with a paid plan for this address.' }, 402);
  // One payment covers the pack and a couple of rewrites, not an open tap.
  if (found && packsLeft(found.record) <= 0) return json({ ok: false, error: `Your pack has been written ${MAX_PACKS} times for this payment, which is the most one payment covers. Everything it wrote is still yours to use.` }, 429);

  const findings = Array.isArray(body.findings) ? body.findings.slice(0, 25).map((f) => ({
    area: str(f && f.area, 12), level: str(f && f.level, 6), headline: str(f && f.headline, 160),
  })) : [];

  const head = await liveHead(url);
  const pack = await writePack({ head, url, about, audience: str(body.audience, 300), market: str(body.market, 120), findings }, ai).catch(() => null);
  if (!pack) return json({ ok: false, error: 'We could not write your pack just now. This attempt does not count towards your limit. Try again in a minute.' }, 502);
  if (found) await countPack(found);
  return json({ ok: true, pack, left: found ? Math.max(0, packsLeft(found.record) - 1) : null });
}
