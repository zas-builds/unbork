// Sending email: sign-in links and weekly alerts, and nothing else.
//
// Off unless RESEND_API_KEY and UNBORK_MAIL_FROM are both set. Resend only
// sends from a domain we have verified with it, so this stays off until
// Unbork has its own domain. Every email is plain text, says why it was sent,
// and carries no tracking.

export function mailConfig(env = process.env) {
  const key = String(env.RESEND_API_KEY || '').trim();
  const from = String(env.UNBORK_MAIL_FROM || '').trim();
  return { on: key.length > 10 && /@/.test(from), key, from };
}

export async function sendMail(cfg, { to, subject, text }, fetchImpl = fetch) {
  if (!cfg || !cfg.on) return { ok: false, why: 'off' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${cfg.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: cfg.from, to: [to], subject, text }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, why: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

export function signInEmail(link, site) {
  return {
    subject: 'Your Unbork sign-in link',
    text: `Here is your link to your Unbork plan for ${site}:\n\n${link}\n\nIt opens your checklist, report and chat. Keep it private: anyone with the link can open your plan. If you did not ask for this, you can ignore it.\n\nUnbork`,
  };
}

export function alertEmail(link, site, problems) {
  const lines = problems.slice(0, 5).map((p) => `- ${p.headline}`).join('\n');
  return {
    subject: `Something new needs fixing on ${site}`,
    text: `Your weekly Unbork check found ${problems.length === 1 ? 'a new problem' : `${problems.length} new problems`} on ${site}:\n\n${lines}\n\nOpen your plan from the link you saved, or get a new link here: ${link}\n\nYou get this because your Unborked plan includes a weekly check. It stops when your plan ends.\n\nUnbork`,
  };
}
