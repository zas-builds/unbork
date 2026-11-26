// Check: will the emails your app sends actually arrive?
//
// Two kinds of evidence, kept apart:
// - DNS, which is public and certain: whether the domain publishes SPF and
//   DMARC, whether its SPF is valid, where its mail goes.
// - The app's own code, which shows it sends sign-up or login emails through
//   Supabase. We cannot see which email sender that project uses, so the
//   finding about Supabase's built-in sender is advice ("check this"), never a
//   claim that emails are failing.
//
// A DNS lookup that times out or errors is reported as "could not check",
// never as missing. Nothing here is red: an app whose emails go to spam still
// works for the people who find them.

import { source } from '../rules.mjs';
import { sharedHost } from '../domains.mjs';

const SUPABASE = /\.supabase\.co\b/i;
const SENDS_AUTH_EMAIL = /auth\.signUp\(|signInWithOtp|resetPasswordForEmail|\.signUp\(\s*\{\s*email/i;

function corpus(site) {
  const parts = [site.html || ''];
  for (const a of site.assets || []) if (!a.error && a.status < 400 && a.body) parts.push(a.body);
  return parts.join('\n');
}

export const EMAIL_CHECK = {
  id: 'email',
  run(site) {
    const items = [], safe = [], notes = [];
    let host = '';
    try { host = new URL(site.finalUrl).hostname.toLowerCase(); } catch { /* left blank */ }
    const shared = sharedHost(host);
    const text = corpus(site);
    const supabaseMail = SUPABASE.test(text) && SENDS_AUTH_EMAIL.test(text);

    // 1. Sign-up emails through Supabase
    if (supabaseMail) {
      items.push({
        id: 'supabase-default-email', group: 'email', level: 'info',
        headline: 'Check your sign-up emails are not using Supabase’s test sender',
        plain: 'Your app sends sign-up, login or password emails through Supabase. Unless you have connected your own email provider in Supabase, those emails go through its built-in sender, which only delivers to your own team and a couple of messages an hour. Real users would never get them. If you already use your own email provider, or your builder’s managed email, you are fine. We cannot see your Supabase settings from outside, so this is a thing to check, not a fault we found.',
        where: [site.finalUrl],
        sources: [source('supabase-smtp')],
      });
    }

    // 2. The domain's own email settings
    if (shared) {
      notes.push(`Your site is on a shared ${shared} address, so there is no domain of yours whose email settings we can read. Once you connect your own domain, run the check again.`);
    } else if (!site.emailDomain) {
      notes.push('We could not work out which domain your email would come from, so the email settings were not checked.');
    } else if (!site.dns || !site.dns.known) {
      notes.push(`We could not read the email settings for ${site.emailDomain} in time. That says nothing about whether they are right; run the check again.`);
    } else {
      const d = site.dns;
      const usesEmail = d.mx.length > 0 || d.spf.length > 0 || d.dkim.length > 0;
      const domain = d.domain;

      if (!usesEmail) {
        items.push({
          id: 'no-email-setup', group: 'email', level: 'info',
          headline: `${domain} is not set up to send or receive email`,
          plain: `We found no mail server and no sending rules for ${domain}. If your app emails people, that mail is going out under someone else’s name, which spam filters trust less. When you are ready to send from your own address, your email provider gives you three records (SPF, DKIM and DMARC) to add.`,
          where: [domain],
          sources: [source('gmail-senders')],
        });
      } else {
        if (d.spf.length > 1) {
          items.push({
            id: 'spf-multiple', group: 'email', level: 'amber',
            headline: 'Your domain has two sets of sending rules, which cancels both',
            plain: `${domain} publishes ${d.spf.length} SPF records. The standard allows exactly one, and a receiving server that finds more treats the check as failed. This usually happens when a second email service is added and its record is pasted in beside the first instead of merged into it.`,
            list: d.spf.map((r) => r.length > 120 ? `${r.slice(0, 117)}…` : r),
            where: [domain],
            sources: [source('spf-one-record')],
          });
        } else if (d.spf.length === 1 && /(^|\s)\+all(\s|$)/i.test(d.spf[0])) {
          items.push({
            id: 'spf-allows-anyone', group: 'email', level: 'amber',
            headline: 'Your sending rules allow anyone to send as you',
            plain: `The SPF record for ${domain} ends in “+all”, which tells every receiving server that any computer in the world may send email as ${domain}. It should end in “~all” or “-all”.`,
            list: [d.spf[0]],
            where: [domain],
            sources: [source('gmail-senders')],
          });
        } else if (d.spf.length === 0 && d.dkim.length === 0) {
          items.push({
            id: 'no-spf', group: 'email', level: 'amber',
            headline: 'Emails from your domain are likely to land in spam',
            plain: `${domain} receives email but publishes no SPF record, and we found no DKIM signing key under the common names. Gmail requires every sender to have SPF or DKIM, so mail from ${domain} without them is far more likely to be filtered as spam.`,
            where: [domain],
            sources: [source('gmail-senders')],
          });
        } else {
          safe.push(`${domain} publishes ${d.spf.length ? 'an SPF record' : 'a DKIM key'}, so receiving servers can check mail really comes from you.`);
        }

        if (!d.dmarc.length) {
          items.push({
            id: 'no-dmarc', group: 'email', level: 'amber',
            headline: 'Your domain does not tell inboxes what to do with fake emails',
            plain: `${domain} has no DMARC record, the setting that tells Gmail, Outlook and the rest what to do with email that claims to be from you but is not. Without it, fakes are judged case by case, and Gmail requires DMARC from anyone sending in bulk. One line in your DNS, starting at “p=none” to watch before you enforce.`,
            where: [`_dmarc.${domain}`],
            sources: [source('gmail-senders')],
          });
        } else {
          safe.push(`${domain} has a DMARC record, so receiving servers know what to do with fakes.`);
        }
        if (d.dkim.length) safe.push(`We found a DKIM signing key for ${domain} (${d.dkim.join(', ')}).`);
        else if (d.spf.length) notes.push(`We did not find a DKIM key for ${domain} under the common names. Many providers use names that cannot be guessed, so check in your email provider that DKIM is switched on.`);
      }
    }

    const level = items.some((i) => i.level === 'amber') ? 'amber' : 'green';
    return { id: 'email', level, items, safe, notes };
  },
};
