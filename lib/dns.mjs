// Reads the public email settings of a domain from DNS: who may send mail as
// it (SPF), what receivers should do with fakes (DMARC), where its mail goes
// (MX) and a handful of common signing keys (DKIM).
//
// DNS answers are public by design; reading them sends nothing to the site
// itself. Every lookup is capped in time, and a lookup that fails is recorded
// as "unknown", never as "missing", so a slow resolver cannot produce a false
// alarm.

import { Resolver } from 'node:dns/promises';

// Common DKIM selector names. Many senders (Amazon SES, for one) use random
// selectors that cannot be guessed, so not finding one proves nothing.
export const DKIM_SELECTORS = ['google', 'selector1', 'selector2', 'resend', 'default', 'k1', 's1', 's2', 'mail', 'dkim', 'zoho', 'pm'];

export function defaultResolver({ timeoutMs = 2000 } = {}) {
  const r = new Resolver({ timeout: timeoutMs, tries: 1 });
  return {
    txt: async (name) => (await r.resolveTxt(name)).map((chunks) => chunks.join('')),
    mx: async (name) => (await r.resolveMx(name)).map((m) => m.exchange),
  };
}

const NOT_FOUND = new Set(['ENODATA', 'ENOTFOUND', 'NXDOMAIN', 'ENONAME']);

async function ask(fn, name) {
  try {
    return { ok: true, values: await fn(name) };
  } catch (err) {
    const code = err && err.code;
    if (NOT_FOUND.has(code)) return { ok: true, values: [] };
    return { ok: false, values: [], error: code || 'error' };
  }
}

export async function lookupEmailDns(domain, resolver, { deadlineMs = 3000 } = {}) {
  const run = (async () => {
    const [txt, dmarc, mx, ...dkim] = await Promise.all([
      ask(resolver.txt, domain),
      ask(resolver.txt, `_dmarc.${domain}`),
      ask(resolver.mx, domain),
      ...DKIM_SELECTORS.map((s) => ask(resolver.txt, `${s}._domainkey.${domain}`)),
    ]);
    const spf = txt.values.filter((v) => /^v=spf1(\s|$)/i.test(v.trim()));
    const dmarcRecs = dmarc.values.filter((v) => /^v=DMARC1/i.test(v.trim()));
    const dkimFound = DKIM_SELECTORS.filter((s, i) => dkim[i].values.some((v) => /v=DKIM1|(^|;)\s*p=/i.test(v)));
    return {
      domain,
      known: txt.ok && dmarc.ok && mx.ok,
      spf,
      dmarc: dmarcRecs,
      mx: mx.values,
      dkim: dkimFound,
    };
  })();
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ domain, known: false, timedOut: true, spf: [], dmarc: [], mx: [], dkim: [] }), deadlineMs);
  });
  try { return await Promise.race([run, timeout]); } finally { clearTimeout(timer); }
}
