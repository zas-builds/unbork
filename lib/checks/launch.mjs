// Launch-readiness checks added 10 Dec: the things that make a working app
// look broken or unfinished to a real visitor, read from what the scan already
// fetched (the page and its JavaScript). No extra requests.
//
// Same calibration rule as everywhere else: report only on clear evidence in
// what came back, and keep anything that might be harmless at "worth knowing".

const bodies = (site) => [
  ...(site.inline || []).map((t) => String(t || '')),
  ...(site.assets || []).filter((a) => a && !a.error && a.body).map((a) => a.body),
];

// <meta name="viewport" ...>: without it phones draw the page at desktop width
// and shrink it, so text is tiny and buttons are hard to tap.
export function hasViewport(html) {
  return /<meta\b[^>]*\bname\s*=\s*["']?viewport\b/i.test(String(html || ''));
}

// Files the page itself loads over plain http while the page is https.
// Browsers block scripts and styles loaded that way, and warn about images.
export function insecureAssets(html, pageUrl) {
  let https = false;
  try { https = new URL(pageUrl).protocol === 'https:'; } catch { return []; }
  if (!https) return [];
  const out = new Set();
  const body = String(html || '');
  const tagRe = /<(script|img|iframe|source|video|audio|link)\b[^>]*>/gi;
  let m;
  while ((m = tagRe.exec(body)) !== null) {
    const tag = m[0];
    if (m[1].toLowerCase() === 'link' && !/\brel\s*=\s*["']?(stylesheet|preload|modulepreload|icon)\b/i.test(tag)) continue;
    const attr = /\b(?:src|href)\s*=\s*["'](http:\/\/[^"'\s]+)["']/i.exec(tag);
    if (!attr) continue;
    const u = attr[1];
    if (/^http:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u)) continue; // the local-address check owns these
    out.add(u);
    if (out.size >= 6) break;
  }
  return [...out];
}

export function stripeMode(texts) {
  const all = texts.join('\n');
  return { test: /\bpk_test_[A-Za-z0-9]{10,}/.test(all), live: /\bpk_live_[A-Za-z0-9]{10,}/.test(all) };
}

const LOREM = /\blorem ipsum dolor\b/i;

export function codeBytes(site) {
  return (site.assets || []).filter((a) => a && !a.error).reduce((n, a) => n + (a.bytes || 0), 0);
}
const mb = (b) => (b / 1e6).toFixed(1);
const size = (b) => (b >= 100_000 ? `${mb(b)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);

export const LAUNCH_CHECK = {
  id: 'launch-ready',
  run(site) {
    const items = [], safe = [], notes = [];
    const html = String(site.html || '');
    const isPage = /<(html|head|body)\b/i.test(html.slice(0, 5000));

    if (isPage && !hasViewport(html)) {
      items.push({
        id: 'no-viewport',
        level: 'amber',
        headline: 'On phones your app shows as a shrunken desktop page',
        plain: 'Your page does not tell phones how wide to draw it, so they draw it at desktop width and shrink it to fit. Text comes out tiny and buttons are hard to tap. Most first visits come from a phone.',
        where: ['No viewport setting in the page head'],
      });
    } else if (isPage) {
      safe.push('Your page tells phones to draw it at their own width.');
    }

    const insecure = insecureAssets(html, site.finalUrl);
    if (insecure.length) {
      items.push({
        id: 'mixed-content',
        level: 'amber',
        headline: insecure.length === 1 ? 'A file on your page loads over an insecure connection' : `${insecure.length} files on your page load over an insecure connection`,
        plain: 'Your page is secure (https), but it asks for these files over plain http. Browsers block scripts and styles loaded that way, so parts of your app can silently fail, and images show a “not secure” warning.',
        list: insecure,
      });
    }

    const stripe = stripeMode(bodies(site));
    if (stripe.test && !stripe.live) {
      items.push({
        id: 'stripe-test-mode',
        level: 'amber',
        headline: 'Your checkout is still in test mode',
        plain: 'Your live app uses a Stripe test key. Test mode only accepts Stripe’s test card numbers, so a real customer’s card will be declined and you will not be paid. If you are still testing on purpose, ignore this until launch.',
        where: ['A Stripe key starting pk_test_ in your published code'],
      });
    } else if (stripe.live) {
      safe.push('Your checkout uses a live Stripe key, so real cards can pay.');
    }

    const loremInPage = LOREM.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ''));
    const loremInCode = !loremInPage && bodies(site).some((t) => LOREM.test(t));
    if (loremInPage || loremInCode) {
      items.push({
        id: 'placeholder-text',
        level: loremInPage ? 'amber' : 'info',
        headline: loremInPage ? 'Dummy text is showing on your page' : 'Your app still contains dummy text',
        plain: loremInPage
          ? 'Your page shows “Lorem ipsum”, the filler text templates use before the real words are written. To a visitor it is the clearest sign that an app is unfinished.'
          : 'Your published code contains “Lorem ipsum”, the filler text templates use. It may be on a page we did not open. Search your app for it before you launch.',
      });
    }

    const bytes = codeBytes(site);
    if (bytes >= 2_500_000) {
      items.push({
        id: 'heavy-code',
        level: bytes >= 5_000_000 ? 'amber' : 'info',
        headline: `Your home page loads ${mb(bytes)} MB of code before it shows anything`,
        plain: 'A phone has to download and run all of this before your app appears, so on mobile data the first screen can take several seconds and some visitors leave first. Most of it is usually libraries the first screen does not need yet.',
        where: [`${site.scriptsFetched || 0} JavaScript files read, ${mb(bytes)} MB before compression${site.scriptsFound > (site.scriptsFetched || 0) ? ', and more we did not open' : ''}`],
      });
    } else if (bytes > 0) {
      safe.push(`Your home page loads a reasonable amount of code (${size(bytes)} before compression).`);
    }

    return { id: 'launch-ready', items, safe, notes };
  },
};
