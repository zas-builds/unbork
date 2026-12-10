// Unborked guides: one per finding, written for the owner's own setup.
//
// A guide is the fix from fixes.mjs (already checked wording), turned into a
// task with a title, the setup it was written for, steps that name the right
// place on the owner's host where we know it, the prompt, and a plain line on
// how the re-check confirms it. Host-specific steps are only added where the
// host's own documentation was read; everywhere else the steps stay general
// rather than guessing at a screen we have not seen.

import { fixFor } from './fixes.mjs';
import { setupLine, MANAGED_HOSTS } from './host.mjs';

const KEY_IDS = new Set(['supabase-service-role', 'supabase-secret', 'stripe-secret', 'stripe-test-secret', 'openai', 'openai-project', 'anthropic', 'openrouter', 'groq', 'xai', 'perplexity', 'replicate', 'huggingface', 'gemini', 'github-token', 'aws-access-key-id', 'sendgrid', 'resend', 'private-key-block', 'supabase-unknown-role']);

// What each item is called on the checklist: a job, not a symptom.
const TASKS = {
  'server-error': ['Get your home page loading again', 10],
  'not-found': ['Point your live address at the app', 10],
  'missing-script': ['Fix the files your page cannot find', 10],
  'nothing-to-render': ['Publish the built app, not the source', 10],
  'placeholder-settings': ['Fill in the settings left as placeholders', 15],
  'local-address': ['Stop the app calling a local address', 10],
  'deep-links': ['Make every page survive a refresh', 5],
  'no-https': ['Turn on a secure connection', 5],
  'headers': ['Add three security settings', 5],
  'no-privacy-policy': ['Add a privacy policy', 15],
  'tracking-without-consent': ['Ask before tracking visitors', 20],
  'tracking-cookie-on-arrival': ['Stop setting tracking cookies on arrival', 15],
  'payment-pages-missing': ['Add the pages payment providers ask for', 20],
  'ccpa-optout-missing': ['Add the US opt-out link', 15],
  'no-terms': ['Add terms of service', 15],
  'noindex': ['Let search engines list your site', 5],
  'robots-blocks-all': ['Unblock search engines in robots.txt', 5],
  'search-snippet': ['Give Google a real title and description', 10],
  'share-preview': ['Make shared links look like your app', 15],
  'canonical-elsewhere': ['Point search engines at your real address', 10],
  'ai-cant-read': ['Make your pages readable by AI search', 20],
  'shared-address': ['Move to your own domain', 30],
  'search-extras': ['Add a sitemap, favicon and language tag', 10],
  'supabase-default-email': ['Send sign-up emails from a real provider', 20],
  'no-email-setup': ['Set up email for your domain', 20],
  'spf-multiple': ['Merge your two SPF records into one', 10],
  'spf-allows-anyone': ['Stop anyone sending email as you', 5],
  'no-spf': ['Add SPF and DKIM records', 15],
  'no-dmarc': ['Add a DMARC record', 5],
  'exposed-env': ['Take your settings file off the public site', 10],
  'exposed-git': ['Take your code history off the public site', 10],
  'source-maps': ['Stop publishing your source code maps', 5],
  'broken-links': ['Fix the links that go nowhere', 10],
  'images-no-alt': ['Describe your images for screen readers', 10],
  'inputs-no-label': ['Label your form fields', 10],
  'ssl-expiring': ['Renew your security certificate', 15],
  'no-viewport': ['Make your app fit phone screens', 10],
  'mixed-content': ['Load every file over a secure connection', 10],
  'stripe-test-mode': ['Switch your checkout to live payments', 30],
  'placeholder-text': ['Replace the dummy text', 10],
  'heavy-code': ['Make your first screen load faster', 30],
};

const CONFIRM = {
  key: 'The re-check reads every JavaScript file your site sends and confirms the key is no longer in any of them.',
  headers: 'The re-check reads the settings your host sends with your home page.',
  'deep-links': 'The re-check opens a page inside your app directly, the way a refresh does, and confirms it loads.',
  legal: 'The re-check looks for a link to the page on your site and checks it opens.',
  findable: 'The re-check reads your page title, description and share tags again, and loads your share picture.',
  email: 'The re-check looks up your domain’s email records again.',
  works: 'The re-check loads your page and its files again.',
  exposure: 'The re-check asks for the same address again and confirms nothing is served there.',
  links: 'The re-check follows the links on your home page again.',
  access: 'The re-check reads your home page again for images and form fields.',
  cert: 'The re-check reads your certificate’s expiry date again.',
  default: 'The re-check runs the same test that found it.',
};

function kindOf(item) {
  if (KEY_IDS.has(item.id)) return 'key';
  if (item.id === 'headers') return 'headers';
  if (item.id === 'deep-links') return 'deep-links';
  if (['exposed-env', 'exposed-git', 'source-maps'].includes(item.id)) return 'exposure';
  if (item.id === 'broken-links') return 'links';
  if (item.id === 'images-no-alt' || item.id === 'inputs-no-label') return 'access';
  if (item.id === 'ssl-expiring') return 'cert';
  return item.area || 'default';
}

function hostSteps(item, setup) {
  const host = setup && setup.host;
  const kind = kindOf(item);
  if (kind === 'key') {
    if (host === 'netlify') return ['Add the new key in Netlify under Site configuration, then Environment variables, and mark it as a secret. The server function reads it from there.'];
    if (host === 'vercel') return ['Add the new key in Vercel under your project’s Settings, then Environment Variables. The server function reads it from there.'];
    if (setup && setup.builder === 'lovable') return ['When Lovable asks for the new key, add it as a secret where it tells you. Never paste it into the chat.'];
    return [];
  }
  if (kind === 'deep-links' && host === 'netlify') {
    return ['Ask your builder to add a file named _redirects to your public folder containing the one line: /* /index.html 200'];
  }
  if (kind === 'headers' && host === 'netlify') {
    return ['Ask your builder to add a file named _headers to your public folder with exactly these lines:\n/*\n  Strict-Transport-Security: max-age=31536000\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff'];
  }
  return [];
}

// The guide for one finding. Returns null when there is no fix to guide.
export function guideFor(item, setup) {
  const fix = fixFor(item.id);
  if (!fix) return null;
  const [task, minutes] = TASKS[item.id] || (KEY_IDS.has(item.id) ? ['Cancel the exposed key and keep the new one on the server', 20] : [item.headline, null]);
  const kind = kindOf(item);
  let steps = [...fix.steps];
  const extra = hostSteps(item, setup);
  if (extra.length) {
    // Put the host-specific step right before the last step, which is always
    // "publish and check again" or similar.
    steps.splice(Math.max(steps.length - 1, 0), 0, ...extra);
  }
  let note = null;
  if (kind === 'headers' && setup && MANAGED_HOSTS.has(setup.host)) {
    note = 'On this hosting we could find no setting that lets you add these. They become possible when you publish on your own domain through a host like Netlify or Vercel. This item is recommended, not required.';
  }
  return {
    task,
    minutes,
    setup: setupLine(setup),
    steps,
    prompt: fix.prompt || null,
    confirm: CONFIRM[kind] || CONFIRM.default,
    note,
  };
}
