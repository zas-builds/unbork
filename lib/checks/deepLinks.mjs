// Check: does a link inside the app survive a refresh or a share?
//
// A single-page app draws every page with JavaScript loaded from one address.
// The host has to answer every unknown path with that same app shell. If it
// answers "not found" instead, the home page works but every other page
// breaks the moment someone refreshes it or opens a shared link. This is one
// of the most common complaints from people who build with Lovable or Bolt
// and then host the result somewhere that does not have the rewrite rule.

import { singlePageApp, looksLikeSameApp } from '../shell.mjs';

// Do two pages load the same stylesheet or script files? Hashed build files
// (for example /assets/index-a1b2c3.css) are unique to one app's build.
export function sharesAssets(a, b) {
  const refs = (html) => new Set([...String(html || '').matchAll(/(?:href|src)\s*=\s*["']([^"']+\.(?:css|js|mjs)(?:\?[^"']*)?)["']/gi)].map((m) => m[1]));
  const x = refs(a), y = refs(b);
  for (const r of x) if (y.has(r) && /[-.][a-z0-9]{6,}\./i.test(r)) return true;
  return false;
}

export const DEEP_LINK_CHECK = {
  id: 'deep-links',
  run(site) {
    const items = [], safe = [], notes = [];
    const probe = site.probe;

    if (!probe || probe.error || [401, 403, 429].includes(probe.status)) {
      notes.push('We could not test what happens when someone refreshes a page inside your app, so that is not part of this report.');
      return { id: 'deep-links', level: 'green', items, safe, notes };
    }

    const spa = singlePageApp(site);
    const servesApp = probe.status === 200 && looksLikeSameApp(probe.body, site.html);

    if (servesApp) {
      safe.push('Links inside your app keep working when someone refreshes the page or opens a link you shared.');
      return { id: 'deep-links', level: 'green', items, safe, notes };
    }

    if (!spa.isSpa) {
      if (probe.status === 404) {
        safe.push('An address that does not exist on your site answers with a proper “not found” page. That is what should happen, as long as the pages inside your app still open when you type their address straight into the bar.');
      } else {
        notes.push(`An address that does not exist on your site answers with ${probe.status} rather than “not found”. That is unusual but it is not a fault we can be sure about from outside.`);
      }
      return { id: 'deep-links', level: 'green', items, safe, notes };
    }

    // A server-rendered app answers an unknown address with its own styled
    // "not found" page, built from the same files as the home page. That is
    // correct: real pages inside it still work. Only a host's generic error
    // page, without the app, means refreshing a page breaks.
    if (probe.status === 404 && (looksLikeSameApp(probe.body, site.html) || sharesAssets(probe.body, site.html))) {
      safe.push('An address that does not exist gets your app’s own “not found” page, which means your app handles its own pages.');
      return { id: 'deep-links', level: 'green', items, safe, notes };
    }

    const what = probe.status === 404 ? 'a “not found” error' : `the code ${probe.status}`;
    items.push({
      id: 'deep-links',
      level: 'red',
      headline: 'Refreshing or sharing any page except your home page shows an error',
      plain: `Your app draws all of its pages with JavaScript, so your host has to hand back the app for every address. Yours hands back ${what} instead. Your home page works, but anyone who refreshes a page inside your app, or opens a link you sent them, sees an error page rather than your app.`,
      where: [probe.url],
    });
    return { id: 'deep-links', level: 'red', items, safe, notes };
  },
};
