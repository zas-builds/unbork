// Rebuilds the two sample files shown on /sample from the real code:
//   public/assets/sample-report.json  the free report (fixes included, the
//                                     page decides what each plan shows)
//   public/assets/sample-plan.json    an Unborked plan, nine days in
//
// The findings come from the earlier real scan of a local test app
// (sample-report.json as committed on 30 Nov), plus the Stripe test-mode
// finding produced by the real launch check. Wording, fixes and guides are
// always taken fresh from lib/, so the sample never drifts from what a buyer
// gets. Only the example app's own words (its name, what it does, the
// launch pack and chat) are written here, and they are labelled as made up
// on the page.
//
//   node tools/make-samples.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fixFor } from '../lib/fixes.mjs';
import { guideFor } from '../lib/guides.mjs';
import { LAUNCH_CHECK } from '../lib/checks/launch.mjs';
import { AREAS } from '../lib/report.mjs';
import { checklistFrom, CHAT_LIMIT } from '../lib/plans.mjs';

const SITE = 'https://habit-tracker.example';
const HOST = 'habit-tracker.example';
const CHECKED = '2026-12-09T09:12:00.000Z';
const setup = { host: 'netlify', hostName: 'Netlify', builder: null, builderName: null };

const base = JSON.parse(readFileSync('public/assets/sample-report.json', 'utf8'));

// Keep only the findings that read well as an example, in a sensible order.
const keep = ['openai-project', 'search-snippet', 'share-preview', 'no-privacy-policy', 'headers', 'ai-cant-read', 'search-extras'];
const items = keep.map((id) => base.items.find((i) => i.id === id)).filter(Boolean).map((i) => JSON.parse(JSON.stringify(i)));

const stripe = LAUNCH_CHECK.run({
  html: '<html><head><meta name="viewport" content="width=device-width"></head><body></body></html>',
  finalUrl: `${SITE}/`,
  assets: [{ body: `const stripeKey="pk_test_${'x'.repeat(24)}"`, bytes: 900_000 }],
  scriptsFetched: 3,
}).items.find((i) => i.id === 'stripe-test-mode');
stripe.area = 'works';
stripe.group = 'site';
items.splice(1, 0, stripe);

for (const i of items) {
  const s = JSON.stringify(i).replaceAll('https://rota-cafe.com', SITE).replaceAll('rota-cafe.com', HOST);
  Object.assign(i, JSON.parse(s));
  // The template's own default text, not a builder's name.
  Object.assign(i, JSON.parse(JSON.stringify(i).replaceAll('Lovable Generated Project', 'Web site created using create-react-app')));
  i.fixReady = true;
  i.fix = fixFor(i.id);
  if (i.preview && i.preview.url) i.preview.url = `${SITE}/`;
}

const areas = AREAS.map((a) => {
  const mine = items.filter((i) => i.area === a.id);
  const red = mine.filter((i) => i.level === 'red').length;
  const amber = mine.filter((i) => i.level === 'amber').length;
  const info = mine.filter((i) => i.level === 'info').length;
  return { id: a.id, name: a.name, asks: a.asks, status: red ? 'red' : amber ? 'amber' : 'green', red, amber, info };
});

const report = {
  ok: true,
  sample: true,
  url: `${SITE}/`,
  finalUrl: `${SITE}/`,
  siteTitle: 'Vite + React + TS',
  status: 200,
  checkedAt: CHECKED,
  verdict: 'red',
  items,
  safe: [
    ...base.safe,
    'Your page tells phones to draw it at their own width.',
    'Your settings file (.env) and code history (.git) are not served to the public.',
    'Your home page loads a reasonable amount of code (0.9 MB before compression).',
  ],
  notes: base.notes,
  areas,
  setup,
  full: { unlocked: true, fixes: items.length },
  ai: { text: 'Fix your AI key today: it is in the page, so anyone can copy it and run up your bill. Then switch payments to live, or no real card will go through. After that it is polish: your Google title and share preview still describe a template, not your app.' },
};

// The example app's launch pack. Made up, labelled on the page, and no
// example lead links anywhere.
report.samplePack = {
  complete: true,
  people: {
    searched: true,
    leads: [
      { where: 'Productivity forum', example: true, asks: 'Is there a habit tracker that isn’t bloated? I just want to tick things off each day.', fit: 'Wants exactly one thing: a simple daily tick list.', reply: 'I had the same problem, so I built a tiny one: one list, one tap per habit, a streak. No accounts to set up. Happy to share it if useful, and I’d like to know what you’d miss.' },
      { where: 'Self-improvement community', example: true, asks: 'Every habit app I try wants a subscription for basic streaks. Any free ones?', fit: 'Price-sensitive and asking right now.', reply: 'Streaks are free in the one I built, because that is the whole point of it. Have a look and tell me honestly if it fits.' },
    ],
    watch: ['"simple habit tracker"', '"habit app" no subscription', '"streak tracker" recommendation'],
  },
  positioning: 'A habit tracker with one list and one tap per habit, for people who quit bloated apps.',
  fixFirst: ['Cancel the exposed AI key and keep the new one on the server.', 'Switch Stripe to live mode so real cards can pay.', 'Give Google and shared links your real title and picture.'],
  search: { title: 'Habit tracker: one tap a day, no clutter', description: 'Track daily habits with one tap each and keep your streak. No sign-up maze, no clutter. Free to start.' },
  share: { title: 'The habit tracker with one button', description: 'One list. One tap. Keep the streak.', imageIdea: 'A phone with three habits, two ticked, and a 12-day streak.' },
  hero: { headline: 'Build habits with one tap a day.', subhead: 'One list, one tap per habit, and your streak. Nothing else.', cta: 'Start free' },
  listing: { tagline: 'One tap a day, no clutter', short: 'A habit tracker for people who gave up on bloated apps: one list, one tap per habit, a streak.', tags: ['productivity', 'habits', 'self-improvement'] },
  places: [
    { name: 'Product Hunt', why: 'A first wave of early users and feedback.', tip: 'Launch on a weekday and reply to every comment on the day.' },
    { name: 'Indie Hackers', why: 'Founders give honest feedback on small tools.', tip: 'Tell the story of why you built it.' },
    { name: 'Productivity communities', why: 'Your real users ask for simpler apps here.', tip: 'Lead with the problem, not the link.' },
  ],
  posts: {
    productHunt: { tagline: 'One tap a day, no clutter', firstComment: 'I kept quitting habit apps because they wanted me to set up a system before I could tick anything off. So I built the smallest one I could: one list, one tap, a streak. I would love to hear what you would add, and what you would never want added.' },
    x: ['I quit five habit apps because they were all dashboards. Built one with a single button instead. Day 12 of using it myself.'],
  },
  plan: [
    { day: 'Day 1', do: 'Cancel and replace the exposed key. Re-check.' },
    { day: 'Day 2', do: 'Switch Stripe to live. Make one real payment and refund it.' },
    { day: 'Day 3', do: 'Paste the new title, description and share preview. Re-check.' },
    { day: 'Day 4', do: 'Reply to the two threads, as yourself.' },
    { day: 'Day 6', do: 'Post on Indie Hackers: why you built it.' },
    { day: 'Day 8', do: 'Launch on Product Hunt.' },
    { day: 'Day 14', do: 'Follow up with everyone who replied or signed up.' },
  ],
};

writeFileSync('public/assets/sample-report.json', `${JSON.stringify(report, null, 1)}\n`);

// The Unborked plan: nine days in. The key and the share preview were fixed
// and confirmed by re-checks; the rest are still to do.
const checklist = checklistFrom(report, setup, new Date('2026-12-01T09:12:00.000Z')).map((c) => {
  const item = items.find((i) => i.id === c.id);
  const done = { 'openai-project': '2026-12-02T10:40:00.000Z', 'share-preview': '2026-12-05T18:05:00.000Z' }[c.id];
  return { ...c, status: done ? 'done' : 'todo', confirmedAt: done || null, guide: guideFor(item, setup) };
});
const required = checklist.filter((c) => c.required);
const plan = {
  id: 'sample',
  tier: 'unborked',
  site: SITE,
  email: 'yo****@example.com',
  active: true,
  expiresAt: '2026-12-31T09:12:00.000Z',
  daysLeft: 21,
  setup,
  lastCheck: CHECKED,
  checklist,
  done: required.filter((c) => c.status === 'done').length,
  required: required.length,
  unborkedAt: null,
  report: { ...report, items: report.items.filter((i) => !['openai-project', 'share-preview'].includes(i.id)) },
  pack: report.samplePack,
  packAt: '2026-12-01T09:20:00.000Z',
  nextPackAt: '2026-12-08T09:20:00.000Z',
  chat: {
    used: 2,
    limit: CHAT_LIMIT.unborked,
    messages: [
      { role: 'user', text: 'Do I need a privacy policy if I only collect emails?', at: '2026-12-03T08:00:00.000Z' },
      { role: 'assistant', text: 'Yes. An email address is personal data. If anyone in the UK or EU signs up, the GDPR expects you to say who you are, why you collect it and how long you keep it. The privacy policy item on your checklist has a prompt that writes the page for you.', at: '2026-12-03T08:00:00.000Z' },
      { role: 'user', text: 'How do I know the key fix really worked?', at: '2026-12-03T08:02:00.000Z' },
      { role: 'assistant', text: 'Your re-check on 2 Dec no longer found the key in any of your site’s code, so that item is ticked. Also open your AI provider’s dashboard and check the old key is deleted, so nobody who copied it can still use it.', at: '2026-12-03T08:02:00.000Z' },
    ],
  },
  sample: true,
};
writeFileSync('public/assets/sample-plan.json', `${JSON.stringify(plan, null, 1)}\n`);
console.log(`report: ${items.length} findings; plan: ${plan.done} of ${plan.required} required confirmed, ${checklist.length} items`);
