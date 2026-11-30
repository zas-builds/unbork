// Where a site is published and what built it, from what its host sends.
//
// Guides are only useful if they say where to click on *your* host, so the
// report records the setup it could see. Every answer here comes from a
// header, an address or a marker in the page. When nothing clear is there the
// answer is null, and the guide falls back to steps that work anywhere. We
// never guess a builder from the look of a page.

const HOSTS = [
  { id: 'lovable', name: 'Lovable', test: (h, host) => /\.lovable\.app$/i.test(host) },
  { id: 'netlify', name: 'Netlify', test: (h, host) => /netlify/i.test(h.server || '') || Boolean(h['x-nf-request-id']) || /\.netlify\.app$/i.test(host) },
  { id: 'vercel', name: 'Vercel', test: (h, host) => /vercel/i.test(h.server || '') || Boolean(h['x-vercel-id']) || /\.vercel\.app$/i.test(host) },
  { id: 'cloudflare', name: 'Cloudflare Pages', test: (h, host) => /\.pages\.dev$/i.test(host) },
  { id: 'firebase', name: 'Firebase Hosting', test: (h, host) => /\.(web\.app|firebaseapp\.com)$/i.test(host) },
  { id: 'github', name: 'GitHub Pages', test: (h, host) => /github\.io$/i.test(host) || /^github\.com$/i.test(h.server || '') },
  { id: 'replit', name: 'Replit', test: (h, host) => /\.(replit\.app|repl\.co)$/i.test(host) },
  { id: 'render', name: 'Render', test: (h, host) => /\.onrender\.com$/i.test(host) || Boolean(h['x-render-origin-server']) },
  { id: 'railway', name: 'Railway', test: (h, host) => /\.up\.railway\.app$/i.test(host) || /railway/i.test(h.server || '') },
];

const BUILDERS = [
  { id: 'lovable', name: 'Lovable', test: (html) => /lovable-tagger|\/__l5e\/|id=["']lovable-badge|lovable generated project|lovable\.dev\/opengraph-image/i.test(html) },
  { id: 'framer', name: 'Framer', test: (html) => /framerusercontent\.com|data-framer-/i.test(html) },
  { id: 'webflow', name: 'Webflow', test: (html) => /data-wf-site=|webflow\.com\/css|assets\.website-files\.com/i.test(html) },
  { id: 'wordpress', name: 'WordPress', test: (html) => /\/wp-content\/|\/wp-includes\//i.test(html) },
];

// Hosting that the owner of a builder site does not control directly. On
// these, some fixes (headers, redirects) cannot be made by the owner at all.
export const MANAGED_HOSTS = new Set(['lovable']);

export function detectSetup({ headers = {}, html = '', finalUrl = '' } = {}) {
  let host = '';
  try { host = new URL(finalUrl).hostname; } catch { /* left blank */ }
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[String(k).toLowerCase()] = String(v);
  const hostHit = HOSTS.find((x) => x.test(h, host));
  const builderHit = BUILDERS.find((x) => x.test(String(html || '').slice(0, 400_000)));
  return {
    host: hostHit ? hostHit.id : null,
    hostName: hostHit ? hostHit.name : null,
    builder: builderHit ? builderHit.id : null,
    builderName: builderHit ? builderHit.name : null,
  };
}

// One plain line for the top of a guide, or null when we saw nothing clear.
export function setupLine(setup) {
  if (!setup) return null;
  const b = setup.builderName, h = setup.hostName;
  if (b && h && b !== h) return `built with ${b}, published on ${h}`;
  if (h) return `published on ${h}`;
  if (b) return `built with ${b}`;
  return null;
}
