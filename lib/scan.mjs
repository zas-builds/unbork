// One scan, start to finish. Pure apart from the fetch it is given, so the
// tests can run it against fixtures with no network.

import { fetchSite } from './fetchSite.mjs';
import { KEY_CHECK } from './checks/keys.mjs';
import { PAGE_LOADS_CHECK } from './checks/pageLoads.mjs';
import { SETTINGS_CHECK } from './checks/settings.mjs';
import { DEEP_LINK_CHECK } from './checks/deepLinks.mjs';
import { HEADERS_CHECK } from './checks/headers.mjs';
import { LEGAL_CHECK } from './checks/legal.mjs';
import { FINDABLE_CHECK } from './checks/findable.mjs';
import { EMAIL_CHECK } from './checks/email.mjs';
import { EXPOSURE_CHECK, CERT_CHECK, LINKS_CHECK, ACCESS_CHECK } from './checks/deeper.mjs';
import { LAUNCH_CHECK } from './checks/launch.mjs';
import { buildReport } from './report.mjs';

// Order matters: this is the order the cards appear in within each level.
// Can it load at all, is anything leaking, is it wired up, does it hold
// together, then the nice-to-haves.
export const CHECKS = [
  PAGE_LOADS_CHECK,
  KEY_CHECK,
  EXPOSURE_CHECK,
  SETTINGS_CHECK,
  DEEP_LINK_CHECK,
  LINKS_CHECK,
  LAUNCH_CHECK,
  CERT_CHECK,
  LEGAL_CHECK,
  HEADERS_CHECK,
  FINDABLE_CHECK,
  ACCESS_CHECK,
  EMAIL_CHECK,
];

// A site that turns automated visitors away (bot protection) answers us with
// 401, 403 or 429, or a challenge page. That says nothing about what a real
// visitor sees, so it is never reported as a broken site.
export function turnedAway(site) {
  if ([401, 403, 429].includes(site.status)) return true;
  return site.status === 503 && /cf-chl|challenge-platform|just a moment|attention required|ddos protection/i.test(String(site.html || '').slice(0, 20000));
}

export const TURNED_AWAY = (status) => `Your site turned our check away (it answered ${status} to an automated visitor), so we could not see it. That is common for sites behind bot protection, and it does not mean visitors are blocked. If your site opens in your browser, try checking the address your host gave you instead (for example your-app.netlify.app or your-app.vercel.app).`;

export async function runScan(input, opts = {}) {
  const site = await fetchSite(input, opts);
  if (site.ok && turnedAway(site)) return { ok: false, error: TURNED_AWAY(site.status), reason: 'turned-away', url: site.requestedUrl };
  // (dnsImpl in opts lets tests answer DNS without a network.)
  if (!site.ok) return { ok: false, error: site.error, url: site.url || null };
  const results = CHECKS.map((c) => c.run(site));
  return buildReport(site, results, { includeFixes: Boolean(opts.includeFixes) });
}
