// Collects what the checks found into one report for the page.
//
// The checks own their own wording; this file only merges and orders. The
// traffic light is driven by "red" and "amber" alone: an "info" item is
// advice, and advice should never make someone think their app is broken.

import { fixFor } from './fixes.mjs';
import { detectSetup } from './host.mjs';

const ORDER = { red: 0, amber: 1, info: 2 };

// The five areas the report is organised into, in the order they are shown.
// Each check feeds exactly one area.
export const AREAS = [
  { id: 'works', name: 'Works', asks: 'Does it load and hold together for a visitor?', checks: ['page-loads', 'settings-filled', 'deep-links', 'links', 'launch-ready', 'accessibility'] },
  { id: 'safe', name: 'Safe', asks: 'Could a stranger take your data or run up your bills?', checks: ['keys-in-javascript', 'exposure', 'connection', 'certificate'] },
  { id: 'legal', name: 'Legal', asks: 'Are the basics that law and payment providers expect in place?', checks: ['legal-basics'] },
  { id: 'findable', name: 'Findable', asks: 'Can people find it, and does it look like yours when they do?', checks: ['findable'] },
  { id: 'email', name: 'Email', asks: 'Will the emails your app sends actually arrive?', checks: ['email'] },
];
const AREA_OF = Object.fromEntries(AREAS.flatMap((a) => a.checks.map((c) => [c, a.id])));

// includeFixes is only true once someone has paid (or for an owner preview).
// Otherwise the fixes never leave the server: a blurred box on the page must
// not be hiding the real text in the HTML, where anyone could read it.
export function buildReport(site, results, { includeFixes = false } = {}) {
  const items = [], safe = [], notes = [];

  for (const r of results) {
    for (const i of r.items || []) { i.area = AREA_OF[r.id] || 'works'; items.push(i); }
    for (const s of r.safe || []) if (!safe.includes(s)) safe.push(s);
    for (const n of r.notes || []) if (!notes.includes(n)) notes.push(n);
  }

  for (const i of items) {
    if (!i.group) i.group = 'site';
    const fix = fixFor(i.id);
    i.fixReady = Boolean(fix);
    if (includeFixes && fix) i.fix = fix;
  }

  // Stable, so checks keep their declared order inside each level.
  items.sort((a, b) => (ORDER[a.level] ?? 3) - (ORDER[b.level] ?? 3));

  // The traffic light answers "is anything broken, unsafe or legally
  // missing?". Search and email have their own area grades below: an app
  // nobody has found yet is not a broken app.
  const core = items.filter((i) => i.area !== 'findable' && i.area !== 'email');
  const verdict = core.some((i) => i.level === 'red') ? 'red'
    : core.some((i) => i.level === 'amber') ? 'amber' : 'green';

  return {
    ok: true,
    url: site.requestedUrl,
    finalUrl: site.finalUrl,
    siteTitle: (site.head && site.head.title) || '',
    status: site.status,
    checkedAt: new Date().toISOString(),
    ms: site.ms,
    verdict,
    items,
    safe,
    notes,
    checksRun: results.map((r) => r.id),
    setup: detectSetup({ headers: site.headers, html: site.html, finalUrl: site.finalUrl }),
    areas: AREAS.map((a) => {
      const mine = items.filter((i) => i.area === a.id);
      const red = mine.filter((i) => i.level === 'red').length;
      const amber = mine.filter((i) => i.level === 'amber').length;
      const info = mine.filter((i) => i.level === 'info').length;
      return { id: a.id, name: a.name, asks: a.asks, status: red ? 'red' : amber ? 'amber' : 'green', red, amber, info };
    }),
    full: { unlocked: includeFixes, fixes: items.filter((i) => i.fixReady).length },
    scripts: { found: site.scriptsFound, read: site.scriptsFetched },
    emailLookup: site.emailDomain ? { domain: site.emailDomain, known: Boolean(site.dns && site.dns.known) } : null,
  };
}
