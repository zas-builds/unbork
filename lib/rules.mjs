// Every legal or technical rule Unbork states points at one of these sources.
//
// Rules: a source is the official text or the regulator's own page, never a
// blog. "verified" is the date someone last opened the link and confirmed it
// still says what we rely on. `npm run audit-rules` lists any older than 90
// days so the scheduled run re-checks them. If a source cannot be confirmed,
// the finding that uses it is switched off rather than left standing.

export const RULES = {
  'gdpr-art13': {
    law: 'EU and UK GDPR, Article 13',
    says: 'When you collect personal data from someone, you must tell them who you are, how to contact you, why you collect it and on what legal basis, who receives it, how long you keep it, and what rights they have.',
    applies: 'If people in the EU or UK use your site.',
    url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj',
    verified: '2026-11-17',
  },
  'pecr-cookies': {
    law: 'UK PECR regulation 6, and Article 5(3) of the EU ePrivacy Directive',
    says: 'Non-essential cookies and similar tracking, such as analytics and advertising, need the visitor’s consent before they are set. The UK regulator says you cannot set them on your homepage before the visitor has agreed.',
    applies: 'If people in the UK or EU use your site.',
    url: 'https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/cookies-and-similar-technologies/',
    verified: '2026-11-17',
  },
  'dpdp-notice': {
    law: 'India: Digital Personal Data Protection Act 2023 and Rules 2025',
    says: 'Anyone collecting personal data in India must give a notice in clear and plain language before asking for consent. The Rules setting out what that notice contains take effect in May 2027, 18 months after they were published in November 2025.',
    applies: 'If you collect personal data from people in India, or offer your app to them.',
    url: 'https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa',
    verified: '2026-11-17',
  },
  'ccpa-optout': {
    law: 'California Consumer Privacy Act',
    says: 'A business that sells or shares personal information, which includes passing it to advertising pixels, must show a clear link titled “Do Not Sell or Share My Personal Information”. The law only covers businesses above its size thresholds.',
    applies: 'Only if your business meets the CCPA thresholds and has California users.',
    url: 'https://oag.ca.gov/privacy/ccpa',
    verified: '2026-11-17',
  },
  'razorpay-pages': {
    law: 'Razorpay: website requirements for activation',
    says: 'Razorpay asks for links to your Contact us, Terms and conditions, Privacy policy and Cancellation and refunds pages when it reviews your website.',
    applies: 'If you take payments through Razorpay.',
    url: 'https://razorpay.com/docs/payments/dashboard/account-settings/business-website-details/',
    verified: '2026-11-17',
  },
  // Not law: the official word of the companies whose rules decide whether a
  // site is found and whether its email arrives. Same standard: their own
  // page, opened and checked on the date shown.
  'google-noindex': {
    law: 'Google Search Central: noindex',
    says: 'A noindex rule, in a meta tag or a response header, tells Google to drop the page entirely from its search results, even if other sites link to it.',
    applies: 'Every site that wants to be found on Google.',
    url: 'https://developers.google.com/search/docs/crawling-indexing/block-indexing',
    verified: '2026-11-26',
  },
  'lovable-seo': {
    law: 'Lovable: SEO and AI search',
    says: 'A custom domain helps you build search presence on a domain you control, and lets you keep branding, backlinks and canonical addresses under one primary domain. Lovable says its own subdomain suits demos, experiments and internal tools.',
    applies: 'Any site on a shared address, such as yourapp.lovable.app, yourapp.netlify.app or yourapp.vercel.app.',
    url: 'https://docs.lovable.dev/features/seo-aeo',
    verified: '2026-11-26',
  },
  'ai-crawlers-js': {
    law: 'Vercel research: how AI crawlers read pages',
    says: 'None of the major AI crawlers tested, including those behind ChatGPT and Claude, run JavaScript. Content that only appears after JavaScript runs is invisible to them.',
    applies: 'Sites whose words are drawn by JavaScript rather than sent in the page itself.',
    url: 'https://vercel.com/blog/the-rise-of-the-ai-crawler',
    verified: '2026-11-26',
  },
  'gmail-senders': {
    law: 'Gmail email sender guidelines',
    says: 'Everyone sending to Gmail must set up SPF or DKIM for their sending domain. Anyone sending 5,000 or more messages a day must set up SPF, DKIM and DMARC.',
    applies: 'Any app that sends email from its own domain.',
    url: 'https://support.google.com/a/answer/81126',
    verified: '2026-11-26',
  },
  'spf-one-record': {
    law: 'RFC 7208, the SPF standard, sections 3.2 and 4.5',
    says: 'A domain must not have more than one SPF record. If a receiver finds more than one, the check fails with a permanent error.',
    applies: 'Any domain that publishes SPF.',
    url: 'https://www.rfc-editor.org/rfc/rfc7208#section-3.2',
    verified: '2026-11-26',
  },
  'supabase-smtp': {
    law: 'Supabase: the built-in email sender',
    says: 'Supabase’s built-in sender is not meant for production. Unless you set up your own email provider, it only delivers to members of your Supabase team, and is limited to a few messages an hour (2 when we checked).',
    applies: 'Apps that use Supabase for sign-up, magic links or password resets.',
    url: 'https://supabase.com/docs/guides/auth/auth-smtp',
    verified: '2026-11-26',
  },
};

export function source(id) {
  const r = RULES[id];
  if (!r) throw new Error(`Unknown rule ${id}`);
  return { id, law: r.law, says: r.says, applies: r.applies, url: r.url, verified: r.verified };
}

export function staleRules(today = new Date(), maxDays = 90) {
  return Object.entries(RULES)
    .filter(([, r]) => (today - new Date(r.verified)) / 864e5 > maxDays)
    .map(([id, r]) => ({ id, verified: r.verified, url: r.url }));
}
