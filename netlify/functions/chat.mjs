// Chat about a report, for paying customers. Served at /api/chat.
//
// Unborked: the plan's own report, checklist and saved chat are the context,
// 50 messages per plan. The owner's preview key can also chat about a free
// report, for testing. The limit is checked before the AI is called, and a
// message is only counted once an answer comes back.

import { json, readJson, planToken } from '../../lib/http.mjs';
import { openPlans, planFromToken, planView, chatLeft, addChat, savePlan, isActive } from '../../lib/plans.mjs';
import { previewUnlocked } from '../../lib/preview.mjs';
import { normaliseUrl } from '../../lib/url.mjs';
import { aiConfig, chatContext, writeChat } from '../../lib/ai.mjs';

export const config = {
  path: '/api/chat',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export default async function handler(request) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST.' }, 405);
  const ai = aiConfig();
  if (!ai.on) return json({ ok: false, error: 'Chat is not switched on yet.' }, 503);
  const { body, error } = await readJson(request, 12000);
  if (error) return error;
  const question = str(body.message, 1200).trim();
  if (question.length < 2) return json({ ok: false, error: 'Type a question first.' }, 400);

  const token = planToken(request);
  if (token) {
    const store = await openPlans();
    let plan = store ? await planFromToken(store, token) : null;
    if (!plan) return json({ ok: false, error: 'That sign-in link is not valid any more.' }, 401);
    if (!isActive(plan)) return json({ ok: false, error: 'This plan has ended.' }, 403);
    if (chatLeft(plan) <= 0) return json({ ok: false, error: 'You have used every chat message in this plan.' }, 429);
    const context = chatContext({ site: plan.address, report: plan.report, checklist: plan.checklist });
    const answer = await writeChat({ context, history: (plan.chat && plan.chat.messages) || [], question }, ai).catch(() => null);
    if (!answer) return json({ ok: false, error: 'No answer came back just now. This message was not counted. Try again.' }, 502);
    plan = addChat(plan, question, answer);
    await savePlan(store, plan);
    return json({ ok: true, answer, left: chatLeft(plan), plan: planView(plan) });
  }

  // Owner preview only: chat about a report the page sends. (Launch, which
  // paid per address, was withdrawn on 10 Dec.)
  const { url, error: bad } = normaliseUrl(str(body.url, 2048));
  if (bad) return json({ ok: false, error: bad }, 400);
  const owner = previewUnlocked(request);
  if (!owner) return json({ ok: false, error: 'Chat comes with Unborked. Open your plan to ask about your report.' }, 402);
  const findings = Array.isArray(body.findings) ? body.findings.slice(0, 25).map((f) => ({ area: str(f && f.area, 12), level: str(f && f.level, 6), headline: str(f && f.headline, 160), plain: str(f && f.plain, 400) })) : [];
  const history = Array.isArray(body.history) ? body.history.slice(-8).map((m) => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', text: str(m && m.text, 1500) })) : [];
  const context = chatContext({ site: url, report: { items: findings } });
  const answer = await writeChat({ context, history, question }, ai).catch(() => null);
  if (!answer) return json({ ok: false, error: 'No answer came back just now. This message was not counted. Try again.' }, 502);
  return json({ ok: true, answer, left: null });
}
