// The deeper outside checks: files that should never be public, links that
// go nowhere, accessibility basics, and the certificate's expiry.
//
// The calibration rule applies (decisions, 17 Nov): a false alarm is worse
// than silence for someone who cannot read code. So every finding here needs
// evidence in the content that came back, not just a status code. A host
// that answers every address with its normal page returns 200 for /.env too;
// that is not a leak, and is never reported as one.

const looksHtml = (body) => /<(!doctype|html|head|body|script|div)\b/i.test(String(body || '').slice(0, 600));

// A real .env file: at least two NAME=value lines and no HTML.
export function isEnvFile(r) {
  if (!r || r.error || r.status !== 200 || !r.body || looksHtml(r.body)) return false;
  const lines = r.body.split(/\r?\n/).filter((l) => /^\s*(export\s+)?[A-Z][A-Z0-9_]{2,}\s*=/.test(l));
  return lines.length >= 2;
}
// A real git config file.
export function isGitConfig(r) {
  return Boolean(r && !r.error && r.status === 200 && r.body && !looksHtml(r.body) && /^\s*\[core\]/m.test(r.body));
}
export function isSourceMap(r) {
  return Boolean(r && !r.error && r.status === 200 && r.body && /^\s*\{\s*"version"\s*:\s*3/.test(r.body));
}
// Names only, never values: enough to show it is real without repeating a secret.
export function envNames(body) {
  return String(body || '').split(/\r?\n/).map((l) => /^\s*(?:export\s+)?([A-Z][A-Z0-9_]{2,})\s*=/.exec(l)).filter(Boolean).map((m) => m[1]).slice(0, 8);
}

export const EXPOSURE_CHECK = {
  id: 'exposure',
  run(site) {
    const items = [], safe = [], notes = [];
    const ex = site.exposure || {};
    if (isEnvFile(ex.envFile)) {
      items.push({
        id: 'exposed-env',
        level: 'red',
        headline: 'Your settings file is public',
        plain: 'Anyone can download the .env file from your site. It is where apps keep settings and, often, secret keys. Treat every secret in it as stolen.',
        list: [`Settings it names (values not shown here): ${envNames(ex.envFile.body).join(', ')}`],
        where: [ex.envFile.finalUrl || ex.envFile.url],
      });
    }
    if (isGitConfig(ex.gitFile)) {
      items.push({
        id: 'exposed-git',
        level: 'red',
        headline: 'Your code history is public',
        plain: 'Your site serves the hidden .git folder that holds your code’s history. With it, anyone can rebuild your source code, including any secret ever committed to it.',
        where: [ex.gitFile.finalUrl || ex.gitFile.url],
      });
    }
    if (isSourceMap(ex.sourceMap)) {
      items.push({
        id: 'source-maps',
        level: 'info',
        headline: 'Your original source code can be read',
        plain: 'Your site publishes source maps, files that let anyone read your app’s original code with its comments. It is not a leak on its own, but it makes any mistake in your code easier to find. Most apps turn them off for the live site.',
        where: [ex.mapUrl],
      });
    }
    if (ex.envFile && !ex.envFile.error && !isEnvFile(ex.envFile) && ex.gitFile && !ex.gitFile.error && !isGitConfig(ex.gitFile)) {
      safe.push('Your settings file (.env) and code history (.git) are not served to the public.');
    }
    return { id: 'exposure', items, safe, notes };
  },
};

export const CERT_CHECK = {
  id: 'certificate',
  run(site) {
    const items = [], safe = [], notes = [];
    if (!site.certUntil) return { id: 'certificate', items, safe, notes };
    const days = Math.floor((Date.parse(site.certUntil) - Date.now()) / 864e5);
    if (days < 14) {
      items.push({
        id: 'ssl-expiring',
        level: days < 0 ? 'red' : 'amber',
        headline: days < 0 ? 'Your security certificate has run out' : `Your security certificate runs out in ${days === 1 ? '1 day' : `${days} days`}`,
        plain: 'When it runs out, browsers show visitors a full-page warning instead of your site. Most hosts renew it automatically; if yours has not, something is stopping it.',
        where: [`Valid until ${site.certUntil.slice(0, 10)}`],
      });
    } else {
      safe.push(`Your security certificate is valid until ${site.certUntil.slice(0, 10)}.`);
    }
    return { id: 'certificate', items, safe, notes };
  },
};

export const LINKS_CHECK = {
  id: 'links',
  run(site) {
    const items = [], safe = [], notes = [];
    const checked = (site.linkChecks || []).filter((l) => !l.error && l.status);
    const broken = checked.filter((l) => l.status === 404 || l.status === 410 || l.status >= 500);
    if (broken.length) {
      items.push({
        id: 'broken-links',
        level: 'amber',
        headline: broken.length === 1 ? 'A link on your home page goes nowhere' : `${broken.length} links on your home page go nowhere`,
        plain: 'Visitors who click these get an error page instead of what they wanted. It is one of the quickest ways to look unfinished.',
        list: broken.map((l) => `${l.url} (${l.status === 404 || l.status === 410 ? 'not found' : 'server error'})`),
      });
    } else if (checked.length) {
      safe.push(`The ${checked.length === 1 ? 'link' : `${checked.length} links`} we followed from your home page all work.`);
    }
    return { id: 'links', items, safe, notes };
  },
};

// Accessibility basics we can read from the page itself. A page drawn by
// JavaScript has nothing to read here, and says nothing.
export function accessIssues(html) {
  const body = String(html || '');
  const imgs = body.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((t) => !/\balt\s*=/.test(t)).length;
  const labelled = new Set([...body.matchAll(/<label\b[^>]*\bfor\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]));
  const inputs = (body.match(/<(input|textarea|select)\b[^>]*>/gi) || [])
    .filter((t) => !/\btype\s*=\s*["']?(hidden|submit|button|reset|image)\b/i.test(t));
  const unlabelled = inputs.filter((t) => {
    if (/\baria-label(ledby)?\s*=/i.test(t) || /\btitle\s*=/i.test(t)) return false;
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(t);
    return !(id && labelled.has(id[1]));
  }).length;
  return { images: imgs.length, noAlt, inputs: inputs.length, unlabelled };
}

export const ACCESS_CHECK = {
  id: 'accessibility',
  run(site) {
    const items = [], safe = [], notes = [];
    const a = accessIssues(site.html);
    if (a.noAlt) {
      items.push({
        id: 'images-no-alt',
        level: 'info',
        headline: a.noAlt === 1 ? 'An image has no description' : `${a.noAlt} images have no description`,
        plain: 'Screen readers read out an image’s description (its alt text) to people who cannot see it, and search engines use it too. Without one, the image is skipped or read as a file name.',
      });
    }
    if (a.unlabelled) {
      items.push({
        id: 'inputs-no-label',
        level: 'info',
        headline: a.unlabelled === 1 ? 'A form field has no label' : `${a.unlabelled} form fields have no label`,
        plain: 'A field without a label is announced as just “edit text” to someone using a screen reader, so they cannot tell what to type. A placeholder is not a label: it disappears as soon as they start typing.',
      });
    }
    if (!a.noAlt && !a.unlabelled && (a.images || a.inputs)) safe.push('Every image on your home page has a description, and every form field has a label.');
    return { id: 'accessibility', items, safe, notes };
  },
};
