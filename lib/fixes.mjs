// The paid part of a report: for each problem, what to do, in order, and a
// prompt to paste into the tool that built the app (Lovable, Bolt, Cursor or
// similar). Not sent to the page until payment is live.
//
// House rules for every prompt: tell the builder what to change and what not
// to touch, never ask it to paste a secret into chat, and end with a way to
// check the fix worked.

const AI_LEAK = (name, where) => {
  const f = KEY_LEAK(name, where);
  f.steps.splice(1, 0, `Set a monthly spending limit in ${where.split(':')[0]}, so a key that leaks again can only ever cost you that much.`);
  return f;
};

const an = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
const KEY_LEAK = (name, where) => ({
  steps: [
    `Treat the ${name} as stolen: create a new one in ${where} and delete the old one. Hiding the old key does not help, because it has already been published.`,
    'Move every use of the new key into server-side code (a Supabase Edge Function, a Netlify or Vercel function, or your backend), stored as an environment secret.',
    'Publish again, then run Unbork again to confirm the key is gone.',
  ],
  prompt: `My published app exposes ${an(name)} ${name} in its front-end JavaScript. Please:
1. Find every place the front end uses this key and move that logic into a server-side function, reading the key from an environment secret. Do not put the key in any file that is sent to the browser, including .env files with a VITE_, NEXT_PUBLIC_ or REACT_APP_ prefix.
2. Change the front end to call that function instead.
3. Do not ask me to paste the key into this chat. Tell me where to add it as a secret myself.
4. List every file you changed, and confirm no ${name} remains in client-side code.`,
});

export const FIXES = {
  'server-error': {
    steps: ['Open your host’s deploy log and read the last error.', 'Redeploy the last version that worked, then fix forward.', 'Run Unbork again.'],
    prompt: 'My published app returns a 5xx server error on its home page. Here is the end of the deploy log: [paste the last 20 lines]. Explain the cause in plain English, fix it with the smallest change possible, and tell me how to confirm it is fixed.',
  },
  'not-found': {
    steps: ['Check the address is the one your host shows as live.', 'Check the publish folder is set to the build output (often dist or build).', 'Redeploy and run Unbork again.'],
    prompt: 'My app’s live address returns 404 instead of the app. Check the build settings: the build command, and that the publish directory is the build output folder (for Vite it is dist). Tell me exactly which settings to change in my host and why.',
  },
  'missing-script': {
    steps: ['Trigger a fresh deploy so the page and its files come from the same build.', 'Clear any CDN cache your host offers.', 'Run Unbork again.'],
    prompt: 'My live page asks for JavaScript files that return 404, so visitors see a blank page. Check the build output and the base path setting (Vite base, or homepage in package.json) so the page asks for files that exist after deploy. Change only what is needed and tell me how to verify.',
  },
  'nothing-to-render': {
    steps: ['Set your host’s publish folder to the built output, not the project root.', 'Redeploy and run Unbork again.'],
    prompt: 'My live page is an empty shell with no JavaScript loaded. I think the host is publishing the source folder instead of the built one. Tell me the correct build command and publish directory for this project, and anything else needed for the page to load.',
  },
  'supabase-service-role': KEY_LEAK('Supabase service role key', 'Supabase: Project Settings, then API Keys'),
  'supabase-secret': KEY_LEAK('Supabase secret key', 'Supabase: Project Settings, then API Keys'),
  'stripe-secret': KEY_LEAK('Stripe live secret key', 'the Stripe Dashboard: Developers, then API keys'),
  'stripe-test-secret': KEY_LEAK('Stripe test secret key', 'the Stripe Dashboard in test mode: Developers, then API keys'),
  'openai': AI_LEAK('OpenAI API key', 'the OpenAI platform: API keys'),
  'openai-project': AI_LEAK('OpenAI API key', 'the OpenAI platform: API keys'),
  'anthropic': AI_LEAK('Anthropic API key', 'the Claude Console: API keys'),
  'openrouter': AI_LEAK('OpenRouter API key', 'OpenRouter: Keys'),
  'groq': AI_LEAK('Groq API key', 'the Groq console: API Keys'),
  'xai': AI_LEAK('xAI API key', 'the xAI console: API Keys'),
  'perplexity': AI_LEAK('Perplexity API key', 'Perplexity: API settings'),
  'replicate': AI_LEAK('Replicate API token', 'Replicate: API tokens'),
  'huggingface': AI_LEAK('Hugging Face token', 'Hugging Face: Access Tokens'),
  'gemini': AI_LEAK('Google AI (Gemini) key', 'Google AI Studio or Google Cloud: Credentials'),
  'github-token': KEY_LEAK('GitHub access token', 'GitHub: Settings, then Developer settings, then Personal access tokens'),
  'aws-access-key-id': {
    steps: ['In AWS, find which user owns this key and deactivate it.', 'Create a new key and use it only from server-side code, never in the browser.', 'Set an AWS budget alert so an unexpected bill is noticed within hours.', 'Run Unbork again.'],
    prompt: 'My published front end contains an AWS access key ID. Find every place AWS credentials are used in the front end, move those calls into a server-side function that reads credentials from environment secrets, and confirm no AWS key ID or secret remains in client-side code. Do not ask me to paste any key into this chat.',
  },
  'sendgrid': KEY_LEAK('SendGrid API key', 'SendGrid: Settings, then API Keys'),
  'resend': KEY_LEAK('Resend API key', 'Resend: API Keys'),
  'private-key-block': KEY_LEAK('private key', 'whatever service issued it'),
  'supabase-unknown-role': {
    steps: ['Find out which role this key carries in Supabase.', 'If it is anything other than anon, replace it and move its use server-side.'],
    prompt: 'My front end contains a Supabase key whose role is not "anon". Find where it is used, explain what that role can do, and if it bypasses row level security, move that use into a Supabase Edge Function and use the anon or publishable key in the browser.',
  },
  'placeholder-settings': {
    steps: ['Fill in the missing settings in your host’s environment variables.', 'Rebuild and redeploy: these values are baked in at build time.', 'Run Unbork again.'],
    prompt: 'My published app still contains placeholder settings (like YOUR_SUPABASE_URL or undefined) instead of real values. List every environment variable the front end needs, which ones must be set in my host before building, and confirm none of them is a secret that should not be in the browser.',
  },
  'local-address': {
    steps: ['Replace the localhost address with your live API address, set as an environment variable.', 'Redeploy and run Unbork again.'],
    prompt: 'My published front end fetches data from http://localhost. Replace that with an environment variable for the API address, set the right value for production, and tell me where to set it in my host.',
  },
  'deep-links': {
    steps: ['Add a rewrite so every path serves index.html (Netlify: a _redirects file with /* /index.html 200; Vercel: a rewrite in vercel.json).', 'Redeploy, then refresh a page inside the app to check.'],
    prompt: 'My single-page app shows a 404 when someone refreshes a page or opens a shared link. Add the correct fallback rewrite for my host so every path serves index.html with status 200, without breaking real files or API routes. Tell me which host you configured it for and how to test it.',
  },
  'no-https': {
    steps: ['Turn on HTTPS in your host’s domain settings.', 'Turn on "force HTTPS" so http visits redirect.'],
    prompt: 'My site is served over plain http. Tell me the exact steps in my host to issue a certificate and force all traffic to https.',
  },
  'headers': {
    steps: ['Add the missing headers in your host’s headers file (Netlify: _headers; Vercel: vercel.json).', 'Redeploy and run Unbork again.'],
    prompt: 'Add these response headers to every page of my site, using my host’s headers configuration: Strict-Transport-Security: max-age=31536000; includeSubDomains, X-Frame-Options: DENY, X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin. Do not add a Content-Security-Policy without asking me first, as it can break the app.',
  },
  'no-privacy-policy': {
    steps: ['List what your app actually collects and which services receive it (database, analytics, email, payments).', 'Write a privacy policy that says exactly that, at a page like /privacy, and link it in the footer and next to every form.', 'Have someone qualified read it if you handle sensitive data or serve the EU.'],
    prompt: 'Add a Privacy Policy page at /privacy and link it from the footer and from every sign-up or contact form. Before writing it, read the code and list every piece of personal data the app collects, where it is stored, and every third-party service that receives it, and show me that list first so I can correct it. Then write the policy covering: who runs the app and how to contact them, what is collected and why, the legal basis, who receives it, how long it is kept, and how people can access or delete their data. Mark anything you are unsure about as [CHECK] rather than guessing.',
  },
  'tracking-without-consent': {
    steps: ['Add a consent banner with equal "Accept" and "Reject" buttons.', 'Load analytics and advertising scripts only after a visitor accepts.', 'Test in a private window: refuse, then check no tracking cookies appear.'],
    prompt: 'My site loads analytics or advertising scripts before visitors agree. Add a cookie consent banner with Accept and Reject buttons of equal prominence, store the choice, and load these scripts only after Accept: [list the tools]. Remove them from index.html and load them from code that checks the stored choice. Add a "Cookie settings" link in the footer to change the choice later.',
  },
  'tracking-cookie-on-arrival': {
    steps: ['Stop the server or edge code setting the cookie on the first response.', 'Set it only after the visitor accepts cookies.'],
    prompt: 'My server sets a tracking cookie on the first response, before visitors can consent. Find where this cookie is set (server, edge middleware or hosting config), and change it so it is only set after a stored consent choice of Accept.',
  },
  'payment-pages-missing': {
    steps: ['Create the missing pages with your real business details.', 'Link all of them in the footer.', 'For Razorpay, add the links in the Razorpay Dashboard under business website details.'],
    prompt: 'Add these pages to my site and link them in the footer: Terms and Conditions, Cancellation and Refund Policy (with a concrete refund timeline), Privacy Policy, and Contact Us (business name, email, and address). Use placeholders like [BUSINESS NAME] for anything you do not know rather than inventing details, and list the placeholders for me at the end.',
  },
  'ccpa-optout-missing': {
    steps: ['Check whether your business meets the CCPA thresholds.', 'If it does, add a "Do Not Sell or Share My Personal Information" link and honour Global Privacy Control.'],
    prompt: 'Add a footer link titled exactly "Do Not Sell or Share My Personal Information" that opens a page where a visitor can opt out, and stop loading advertising pixels for visitors who opt out or whose browser sends the Global Privacy Control signal.',
  },
  'no-terms': {
    steps: ['Write terms that match how your service actually works.', 'Link them in the footer and at sign-up.'],
    prompt: 'Add a Terms of Service page at /terms and link it from the footer and the sign-up form. Base it on how the app actually works (read the code first), use [CHECK] for anything you are unsure of, and do not invent company details.',
  },
};

// Findable and email. Same house rules: say what to change, never invent
// details, end with a way to check.
Object.assign(FIXES, {
  'noindex': {
    steps: ['Find where "noindex" is set: a robots meta tag in index.html, or an X-Robots-Tag header in your host settings.', 'Remove it from the live site (keep it only on previews if you want).', 'Publish, then ask Google Search Console to inspect the page again.'],
    prompt: 'My live site tells search engines not to index it. Find every place "noindex" is set (a <meta name="robots"> tag, an X-Robots-Tag header in netlify.toml, _headers, vercel.json or similar) and remove it for the production site only. Do not change anything else. List what you changed.',
  },
  'robots-blocks-all': {
    steps: ['Open robots.txt in your project (usually in the public folder).', 'Replace "Disallow: /" with "Allow: /" for User-agent: *.', 'Add a Sitemap: line pointing at your sitemap, then publish.'],
    prompt: 'My robots.txt blocks every crawler with "Disallow: /". Rewrite it to allow all crawlers to index the public site, keep any genuinely private paths (admin, account, API routes) disallowed, and add a Sitemap line pointing at https://[MY DOMAIN]/sitemap.xml. Show me the final file.',
  },
  'search-snippet': {
    steps: ['Write a page title: your app name, then what it does, under 60 characters.', 'Write a description: who it is for and the outcome, under 155 characters.', 'Give every important page its own title and description, then publish.'],
    prompt: 'Replace the placeholder title and description in index.html with real ones for my app, and give every public page its own unique title and meta description. Title: app name plus what it does, under 60 characters. Description: who it is for and what they get, under 155 characters. My app is: [ONE SENTENCE ABOUT YOUR APP AND WHO IT IS FOR]. Do not change the design. List each page with its new title and description.',
  },
  'share-preview': {
    steps: ['Make a 1200 by 630 pixel image with your app name and one line about it.', 'Put it in your public folder and point og:image and twitter:image at its full address.', 'Set og:title and og:description to your own words, publish, then paste your link into a chat to see the card.'],
    prompt: 'Set up link previews for my app. Add og:title, og:description, og:image, og:url, twitter:card (summary_large_image), twitter:title, twitter:description and twitter:image to index.html, replacing any builder defaults. Use the image at /og-image.png (1200x630) which I will upload, and full absolute URLs on my live domain. Remove any twitter:site or author tag that names the app builder instead of me.',
  },
  'canonical-elsewhere': {
    steps: ['Decide which address is your real one.', 'Set the canonical tag on every page to that address.', 'Redirect the other address to it, then publish.'],
    prompt: 'My pages declare a canonical URL on a different domain from the one they are served on. Set the canonical link on every page to its own address on [MY REAL DOMAIN], and tell me how to redirect the other domain to it in my host settings.',
  },
  'ai-cant-read': {
    steps: ['Ask your builder whether it offers pre-rendering or server-side rendering, and turn it on.', 'If not, add a pre-rendering step for your public pages (home, pricing, about).', 'Check by viewing the page source: your headline should be in it.'],
    prompt: 'My site is a single-page app, so crawlers that do not run JavaScript see an empty page. Make the public marketing pages (home, pricing, about, any blog) render their content into the HTML at build time or on the server, using the simplest option this stack supports. Keep the logged-in app as it is. Tell me how to confirm the headline text appears in the page source.',
  },
  'shared-address': {
    steps: ['Buy a domain from any registrar.', 'Connect it in your builder or host (look for Domains or Custom domain).', 'Make it the primary domain so the shared address redirects to it.'],
    prompt: 'I have bought the domain [MY DOMAIN]. Walk me through connecting it to this project as the primary domain, step by step, including the exact DNS records to add, and make sure the old shared address redirects to it and every canonical, sitemap and og:url uses the new domain.',
  },
  'search-extras': {
    steps: ['Add a favicon to your public folder and link it in index.html.', 'Add lang="en" (or your language) to the <html> tag.', 'Generate a sitemap.xml listing your public pages and name it in robots.txt.'],
    prompt: 'Add the basics search engines expect: a favicon linked from index.html, a lang attribute on the <html> tag, and a sitemap.xml listing every public page (generated at build time if pages change), referenced from robots.txt. Do not change the design.',
  },
  'supabase-default-email': {
    steps: ['In Supabase, open Authentication, then Emails, then SMTP Settings.', 'If custom SMTP is off, sign up with an email provider (Resend, Postmark, Brevo or similar) and enter its SMTP details there.', 'Send yourself a sign-up email from a non-team address to confirm it arrives.'],
    prompt: 'My app uses Supabase Auth emails. Check whether the project is set up to use a custom SMTP provider. If it is not, tell me step by step how to connect [EMAIL PROVIDER] in Supabase (Authentication, Emails, SMTP Settings), which DNS records the provider needs on my domain, and how to test delivery to an address outside my team. Do not ask me to paste passwords or keys into this chat.',
  },
  'no-email-setup': {
    steps: ['Choose an email provider for your domain.', 'Add the SPF, DKIM and DMARC records it gives you at your domain registrar.', 'Run Unbork again to confirm.'],
    prompt: 'I want my app to send email from my own domain, [MY DOMAIN], using [EMAIL PROVIDER]. List the exact DNS records I need (SPF, DKIM, DMARC with p=none to start), where to add them, and how to point my app’s emails at this provider.',
  },
  'spf-multiple': {
    steps: ['List every service that sends email as your domain.', 'Merge their SPF rules into one record (one v=spf1 ... ~all line with all the include: parts).', 'Delete the extra record, wait for DNS to update, then run Unbork again.'],
    prompt: 'My domain has more than one SPF TXT record, which makes SPF fail. Here are the records: [PASTE THEM]. Merge them into a single valid SPF record that keeps every sender, stays under 10 DNS lookups, and ends in ~all. Explain each part in one line.',
  },
  'spf-allows-anyone': {
    steps: ['Edit your SPF record at your domain registrar.', 'Change the ending from +all to ~all.', 'Run Unbork again.'],
    prompt: 'My SPF record ends in +all, which lets anyone send as my domain. Here it is: [PASTE IT]. Rewrite it to list only my real senders and end in ~all, and explain what each part does.',
  },
  'no-spf': {
    steps: ['Find out which service sends your email (your email host, plus any app email service).', 'Add the SPF and DKIM records each one gives you.', 'Run Unbork again to confirm.'],
    prompt: 'My domain [MY DOMAIN] receives email but has no SPF record and no DKIM I can find. My email is hosted with [EMAIL HOST] and my app sends through [APP EMAIL SERVICE]. Give me the exact SPF record and DKIM steps for both, and how to check they work.',
  },
  'no-dmarc': {
    steps: ['Add a TXT record named _dmarc at your domain registrar.', 'Start with: v=DMARC1; p=none; rua=mailto:you@yourdomain', 'After a few weeks of clean reports, move to p=quarantine.'],
    prompt: 'Add DMARC to my domain [MY DOMAIN]. Give me the exact TXT record to start in monitoring mode (p=none) with reports to [MY EMAIL], explain what the reports will show, and tell me when it is safe to move to p=quarantine.',
  },
});

// The deeper outside checks, added 30 Nov.
Object.assign(FIXES, {
  'exposed-env': {
    steps: ['Treat every key in the file as stolen: cancel each one with the service that issued it and make a new one.', 'Delete the .env file from your public folder, and make sure your host does not publish it (it belongs outside the folder that gets deployed).', 'Put the new keys in your host’s environment settings, as secrets.', 'Publish again, then run Unbork again to confirm the file is gone.'],
    prompt: 'My live site serves a .env file to anyone who asks for /.env. Find why it ends up in the published output (for example it sits in the public folder, or the build copies it), stop it being deployed, and add it to .gitignore. List every setting it contains by name only, and tell me which ones are secrets I must cancel and replace. Do not ask me to paste any key into this chat.',
  },
  'exposed-git': {
    steps: ['Stop the .git folder being published: deploy only your build output, never the whole project folder.', 'Check your code history for any key ever committed, and cancel and replace those keys.', 'Publish again, then run Unbork again to confirm.'],
    prompt: 'My live site serves the .git folder (for example /.git/config). Change the deploy so only the build output is published, never the project root, and tell me how to confirm /.git is no longer reachable. Then list any secrets that appear anywhere in the repository history by name only, so I can cancel them.',
  },
  'source-maps': {
    steps: ['Turn off source maps for the production build (in Vite, build.sourcemap set to false, which is the default).', 'Publish again and run Unbork again.'],
    prompt: 'My production build publishes JavaScript source maps (.map files). Turn them off for the production build only, keep them for local development, and tell me how to confirm no .map files are deployed.',
  },
  'broken-links': {
    steps: ['Open each link listed in the report and decide where it should go.', 'Fix the address, or remove the link if the page no longer exists.', 'Publish and run Unbork again.'],
    prompt: 'These links on my home page lead to a "not found" or error page: [PASTE THE LIST FROM YOUR REPORT]. For each one, find the link in the code and either point it at the right existing page or remove it. List what you changed.',
  },
  'images-no-alt': {
    steps: ['Give every meaningful image a short description of what it shows.', 'Give purely decorative images an empty description (alt="").', 'Publish and run Unbork again.'],
    prompt: 'Add alt text to every <img> on my public pages. For images that carry meaning, describe what they show in under 125 characters. For purely decorative images, use alt="". Do not change anything else, and list each image with the alt text you gave it.',
  },
  'inputs-no-label': {
    steps: ['Give every form field a visible label, connected to the field.', 'Keep any placeholder text as a hint, not as the only label.', 'Publish and run Unbork again.'],
    prompt: 'Make every form field on my public pages accessible: each input, textarea and select needs a visible <label> connected with for/id (or an aria-label where a visible label truly does not fit). Keep placeholders only as hints. Do not change the design beyond adding labels, and list what you changed.',
  },
  'no-viewport': {
    steps: ['Add the viewport setting to the head of every page: width=device-width, initial-scale=1.', 'Publish, then open your app on your phone to check the text is a normal size.', 'Run Unbork again.'],
    prompt: 'My app has no viewport meta tag, so phones show it as a shrunken desktop page. Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the <head> of index.html (and any other HTML entry pages). Do not disable zooming. Then check the layout at 390px wide and fix anything that overflows sideways. List what you changed.',
  },
  'mixed-content': {
    steps: ['Change each address listed in the report from http:// to https:// (almost every service supports it).', 'If a file has no https version, download it into your own project instead.', 'Publish and run Unbork again.'],
    prompt: 'My site is served over https but loads these files over plain http, so browsers block or warn about them: [PASTE THE LIST FROM YOUR REPORT]. Change each one to its https address, or move the file into the project if no https version exists. Do not change anything else, and list what you changed.',
  },
  'stripe-test-mode': {
    steps: ['In the Stripe Dashboard, finish activating your account so live mode is available.', 'Copy your live publishable key (pk_live_) into your app’s settings, and your live secret key into your server secrets. Never put the secret key in the front end.', 'Recreate your products and prices in live mode: test-mode ones do not carry over.', 'Make one real small payment yourself, refund it, then run Unbork again.'],
    prompt: 'My live app still uses Stripe test keys. Help me switch to live mode safely: 1. Show me every place the Stripe publishable key and price IDs are set. 2. Move them into environment settings so I can set live values without editing code. 3. Make sure the secret key is only read on the server, from a secret. 4. Do not ask me to paste any key into this chat; tell me where to add each one myself. 5. List what I need to recreate in Stripe live mode (products, prices, webhooks).',
  },
  'placeholder-text': {
    steps: ['Search your project for “lorem ipsum”.', 'Replace each one with your own words, or remove the section if you do not need it.', 'Publish and run Unbork again.'],
    prompt: 'Find every place in my app that still contains placeholder “Lorem ipsum” text (pages, components and data files). List each one with the page it appears on, then replace it with short, plain copy that fits my app: [ONE SENTENCE ABOUT YOUR APP AND WHO IT IS FOR]. Do not change the design.',
  },
  'heavy-code': {
    steps: ['Ask your builder to split the code so each page loads only what it needs (lazy loading).', 'Remove libraries you no longer use.', 'Publish and run Unbork again to see the new size.'],
    prompt: 'My home page loads several megabytes of JavaScript before it shows anything. Reduce it without changing how the app looks or works: 1. Lazy-load each route and any heavy component (charts, editors, maps) so it loads only when needed. 2. Remove unused dependencies and imports. 3. Make sure the production build is minified with source maps off. Tell me the bundle size before and after.',
  },
  'ssl-expiring': {
    steps: ['Open your host’s domain settings and look at the certificate status.', 'If renewal failed, check your domain’s DNS still points at your host, then ask the host to renew.', 'Run Unbork again to see the new expiry date.'],
    prompt: 'My site’s security certificate is about to expire (or has expired). Tell me, for my host, where to see the certificate status, the most common reasons automatic renewal fails (for example DNS no longer pointing at the host), and exactly how to fix and renew it.',
  },
});

export function fixFor(id) {
  return FIXES[id] || null;
}
