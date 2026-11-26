// What kind of address a site lives on, and which domain owns its email.
//
// A site on a builder's or host's shared address (something.lovable.app,
// something.netlify.app) has no domain of its own: no email settings to read,
// and no search reputation of its own to build. That is worth saying, and it
// changes what the search and email checks can honestly report.

const SHARED = [
  'lovable.app', 'lovableproject.com', 'netlify.app', 'vercel.app', 'bolt.host',
  'pages.dev', 'workers.dev', 'github.io', 'gitlab.io', 'replit.app', 'repl.co',
  'onrender.com', 'web.app', 'firebaseapp.com', 'framer.website', 'framer.app',
  'webflow.io', 'glitch.me', 'fly.dev', 'up.railway.app', 'railway.app',
  'herokuapp.com', 'surge.sh', 'wixsite.com', 'carrd.co', 'base44.app',
  'windsurf.build', 'stackblitz.io', 'azurestaticapps.net', 'amplifyapp.com',
  'deno.dev', 'val.run', 'softr.app', 'bubbleapps.io', 'durable.co', 'hostingersite.com',
];

// Shared addresses whose own hosting already hands search engines and AI
// crawlers a readable page. Lovable's docs say published apps do:
// docs.lovable.dev/features/seo-aeo, read 26 Nov 2026.
const PRERENDERED = ['lovable.app'];

// Second-level public suffixes common enough to matter. Anything not listed
// falls back to "the last two labels", which is right for .com, .app, .io and
// most country domains.
const TWO_LEVEL = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
  'co.in', 'net.in', 'org.in', 'firm.in', 'gen.in', 'ind.in', 'ac.in', 'edu.in',
  'com.au', 'net.au', 'org.au', 'co.nz', 'org.nz', 'com.br', 'com.mx', 'co.za',
  'com.sg', 'com.my', 'co.jp', 'com.tr', 'com.cn', 'com.hk', 'co.id', 'com.ar',
  'com.co', 'com.pk', 'com.ng', 'co.ke', 'com.eg', 'com.sa', 'com.ph', 'com.vn',
  'co.il', 'co.kr', 'com.tw', 'com.ua', 'com.bd', 'com.np', 'com.lk', 'co.th',
]);

const isIp = (h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':');

export function sharedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return SHARED.find((s) => h === s || h.endsWith(`.${s}`)) || null;
}

export function prerenderedHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return PRERENDERED.some((s) => h === s || h.endsWith(`.${s}`));
}

// The domain whose DNS holds the email settings: example.com for
// www.example.com and app.example.com, example.co.uk for shop.example.co.uk.
export function orgDomain(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!h || isIp(h) || !h.includes('.')) return null;
  const parts = h.split('.');
  const lastTwo = parts.slice(-2).join('.');
  if (parts.length >= 3 && TWO_LEVEL.has(lastTwo)) return parts.slice(-3).join('.');
  return lastTwo;
}
