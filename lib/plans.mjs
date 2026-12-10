// Unborked plans: who paid, for which site, and how far they have got.
//
// There are no accounts and no passwords. A plan is opened with a sign-in key:
// a long random secret, shown once in a link (/dashboard#k=...) and emailed to
// the owner. We store only a hash of it, so the store on its own cannot open
// anything. Losing the link is fixed by asking for a new one by email, which
// replaces the key.
//
// What a plan stores, and nothing else: the plan id, the site address (needed
// for the weekly re-check), the owner's email (needed to send sign-in links
// and alerts), the hash of the sign-in key, the payment reference, dates, the
// checklist, the latest report, the latest launch pack, and the chat. All of
// it is deleted 30 days after the plan ends. See /privacy.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { guideFor } from './guides.mjs';

export const STORE_NAME = 'unbork-plans';
export const PLAN_DAYS = 30;
export const KEEP_AFTER_DAYS = 30;
// 50 for Unborked since the $8.99 price (10 Dec): about $0.03 a message
// keeps the worst case near $1.60 of chat in 30 days.
export const CHAT_LIMIT = { unborked: 50 };
export const CHAT_KEEP = 40;          // messages kept for display and context
export const RECHECK_GAP_MS = 60_000; // one re-check a minute per plan
export const PACK_GAP_DAYS = 7;       // Unborked: a fresh pack at most weekly

const DAY = 24 * 60 * 60 * 1000;

// ---------- sign-in keys ----------

export function newKey() {
  return randomBytes(32).toString('base64url');
}
export function newPlanId() {
  return randomBytes(9).toString('hex');
}
export const hashKey = (key) => createHash('sha256').update(String(key)).digest('hex');

export function parseToken(token) {
  const m = /^([0-9a-f]{18})\.([A-Za-z0-9_-]{40,64})$/.exec(String(token || ''));
  return m ? { id: m[1], key: m[2] } : null;
}

export function keyMatches(plan, key) {
  if (!plan || typeof plan.keyHash !== 'string') return false;
  const a = Buffer.from(plan.keyHash, 'hex');
  const b = Buffer.from(hashKey(key), 'hex');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

// ---------- email ----------

export function cleanEmail(input) {
  const e = String(input || '').trim().toLowerCase();
  if (e.length < 6 || e.length > 254) return null;
  if (!/^[^\s@<>()",;:]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e)) return null;
  return e;
}
// The email index key is a keyed hash, so the list of keys does not spell
// out anybody's address.
export const emailIndexKey = (email, secret) => `email:${createHmac('sha256', String(secret)).update(email).digest('hex').slice(0, 32)}`;

export function maskEmail(email) {
  const [user, domain] = String(email || '').split('@');
  if (!user || !domain) return '';
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, Math.min(user.length - 2, 6)))}@${domain}`;
}

// ---------- the checklist ----------

const LEVEL_ORDER = { red: 0, amber: 1, info: 2 };

// One checklist entry per finding that has a fix. Red and amber are required
// for Unborked status; "worth knowing" items are recommended.
export function checklistFrom(report, setup, now = new Date()) {
  const items = (report && Array.isArray(report.items) ? report.items : [])
    .filter((i) => guideFor(i, setup))
    .sort((a, b) => (LEVEL_ORDER[a.level] ?? 3) - (LEVEL_ORDER[b.level] ?? 3));
  return items.map((i) => ({
    id: i.id,
    area: i.area,
    level: i.level,
    headline: i.headline,
    required: i.level === 'red' || i.level === 'amber',
    status: 'todo',
    foundAt: now.toISOString(),
    confirmedAt: null,
  }));
}

// Apply a fresh report. An item is only marked done when the new report ran
// and no longer contains it. A problem that comes back is reopened, and a new
// problem is added. Pure, so it can be tested without a store.
export function applyReport(plan, report, setup, now = new Date()) {
  const next = { ...plan, checklist: [...(plan.checklist || [])] };
  if (!report || !report.ok) return next;
  const present = new Map(report.items.map((i) => [i.id, i]));
  if (!next.checklist.length && !plan.firstCheckAt) {
    next.checklist = checklistFrom(report, setup, now);
    next.firstCheckAt = now.toISOString();
  } else {
    next.checklist = next.checklist.map((c) => {
      const still = present.get(c.id);
      if (still && c.status === 'done') return { ...c, status: 'todo', confirmedAt: null, reopenedAt: now.toISOString(), headline: still.headline, level: still.level, required: still.level !== 'info' };
      if (!still && c.status !== 'done') return { ...c, status: 'done', confirmedAt: now.toISOString() };
      if (still) return { ...c, headline: still.headline, level: still.level, required: still.level !== 'info' };
      return c;
    });
    const known = new Set(next.checklist.map((c) => c.id));
    for (const added of checklistFrom({ items: report.items.filter((i) => !known.has(i.id)) }, setup, now)) next.checklist.push({ ...added, newAt: now.toISOString() });
  }
  next.setup = setup || next.setup || null;
  next.report = report;
  next.lastCheck = now.toISOString();
  const required = next.checklist.filter((c) => c.required);
  const passed = required.length > 0 ? required.every((c) => c.status === 'done') : next.checklist.length === 0 || next.checklist.every((c) => c.status === 'done' || !c.required);
  next.unborkedAt = passed ? (plan.unborkedAt || now.toISOString()) : null;
  return next;
}

// New red problems since the previous report: these trigger an alert.
export function newRedSince(before, after) {
  const had = new Set(((before && before.items) || []).map((i) => i.id));
  return ((after && after.items) || []).filter((i) => i.level === 'red' && !had.has(i.id));
}

// ---------- what the dashboard sees ----------

export function isActive(plan, now = new Date()) {
  return Boolean(plan && Date.parse(plan.expiresAt) > now.getTime());
}

export function planView(plan, now = new Date()) {
  const setup = plan.setup || null;
  const left = Math.max(0, Math.ceil((Date.parse(plan.expiresAt) - now.getTime()) / DAY));
  const checklist = (plan.checklist || []).map((c) => ({ ...c, guide: guideFor(c, setup) }));
  const required = checklist.filter((c) => c.required);
  return {
    id: plan.id,
    tier: plan.tier,
    site: plan.address,
    email: maskEmail(plan.email),
    active: isActive(plan, now),
    expiresAt: plan.expiresAt,
    daysLeft: left,
    setup,
    lastCheck: plan.lastCheck || null,
    checklist,
    done: required.filter((c) => c.status === 'done').length,
    required: required.length,
    unborkedAt: plan.unborkedAt || null,
    report: plan.report || null,
    pack: plan.pack || null,
    packAt: plan.packAt || null,
    nextPackAt: plan.packAt ? new Date(Date.parse(plan.packAt) + PACK_GAP_DAYS * DAY).toISOString() : null,
    chat: { used: (plan.chat && plan.chat.used) || 0, limit: CHAT_LIMIT[plan.tier] || 0, messages: ((plan.chat && plan.chat.messages) || []).slice(-CHAT_KEEP) },
  };
}

export function newPlan({ tier = 'unborked', address, email, paymentRef, now = new Date() }) {
  const key = newKey();
  return {
    key,
    plan: {
      id: newPlanId(),
      tier,
      address,
      email,
      paymentRef: String(paymentRef || '').slice(0, 64),
      keyHash: hashKey(key),
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + PLAN_DAYS * DAY).toISOString(),
      checklist: [],
      report: null,
      setup: null,
      pack: null,
      packAt: null,
      chat: { used: 0, messages: [] },
      lastCheck: null,
      unborkedAt: null,
    },
  };
}

export const tokenFor = (plan, key) => `${plan.id}.${key}`;

export function chatLeft(plan) {
  const limit = CHAT_LIMIT[plan.tier] || 0;
  const used = (plan.chat && plan.chat.used) || 0;
  return Math.max(0, limit - used);
}

export function addChat(plan, question, answer, now = new Date()) {
  const messages = [...((plan.chat && plan.chat.messages) || []),
    { role: 'user', text: String(question).slice(0, 1200), at: now.toISOString() },
    { role: 'assistant', text: String(answer).slice(0, 4000), at: now.toISOString() }].slice(-CHAT_KEEP);
  return { ...plan, chat: { used: ((plan.chat && plan.chat.used) || 0) + 1, messages } };
}

export function canRecheck(plan, now = new Date()) {
  if (!plan.lastCheck) return true;
  return now.getTime() - Date.parse(plan.lastCheck) >= RECHECK_GAP_MS;
}

export function canWritePack(plan, now = new Date()) {
  if (!plan.packAt) return true;
  return now.getTime() - Date.parse(plan.packAt) >= PACK_GAP_DAYS * DAY;
}

// ---------- the store ----------

export async function openPlans() {
  // A memory store for the local dev server and tests; never set in production.
  if (typeof globalThis.__unborkMemStore === 'function') return globalThis.__unborkMemStore(STORE_NAME);
  try {
    const mod = await import('@netlify/blobs');
    if (!mod || typeof mod.getStore !== 'function') return null;
    return mod.getStore({ name: STORE_NAME, consistency: 'strong' });
  } catch {
    return null;
  }
}

export async function readPlan(store, id) {
  try { return (await store.get(`plan:${id}`, { type: 'json' })) || null; } catch { return null; }
}
export async function savePlan(store, plan) {
  await store.setJSON(`plan:${plan.id}`, plan);
}

// Open a plan from a sign-in token. Null for anything that does not match,
// and for a plan past its keep-until date.
export async function planFromToken(store, token, now = new Date()) {
  const t = parseToken(token);
  if (!t || !store) return null;
  const plan = await readPlan(store, t.id);
  if (!plan || !keyMatches(plan, t.key)) return null;
  if (Date.parse(plan.expiresAt) + KEEP_AFTER_DAYS * DAY < now.getTime()) return null;
  return plan;
}

// Replace the sign-in key; the old link stops working.
export async function rotateKey(store, plan) {
  const key = newKey();
  const next = { ...plan, keyHash: hashKey(key) };
  await savePlan(store, next);
  return { plan: next, token: tokenFor(next, key) };
}

export async function addToEmailIndex(store, email, id, secret) {
  const k = emailIndexKey(email, secret);
  let ids = [];
  try { ids = (await store.get(k, { type: 'json' })) || []; } catch { ids = []; }
  if (!ids.includes(id)) ids.push(id);
  await store.setJSON(k, ids.slice(-20));
}
export async function plansForEmail(store, email, secret) {
  try { return (await store.get(emailIndexKey(email, secret), { type: 'json' })) || []; } catch { return []; }
}

// A payment in progress: what was being bought, until the payment lands.
export async function savePending(store, reference, data, now = new Date()) {
  await store.setJSON(`pending:${reference}`, { ...data, at: now.toISOString() });
}

// Turn a confirmed payment into a plan, once. The same payment arrives twice
// (the payer's return and the webhook); the second finds the plan already
// made. Returns { plan, token } where a token is only minted for the payer's
// return, never for the webhook.
export async function planFromPayment(store, { reference, paymentId, secret, mintToken = true, now = new Date() }) {
  if (!store) return null;
  const doneKey = `paid:${paymentId}`;
  let existingId = null;
  try { existingId = await store.get(doneKey, { type: 'text' }); } catch { existingId = null; }
  if (existingId) {
    const plan = await readPlan(store, existingId);
    if (!plan) return null;
    return mintToken ? rotateKey(store, plan) : { plan, token: null };
  }
  let pending = null;
  try { pending = await store.get(`pending:${reference}`, { type: 'json' }); } catch { pending = null; }
  if (!pending || pending.tier !== 'unborked') return null;
  const made = newPlan({ tier: 'unborked', address: pending.address, email: pending.email, paymentRef: paymentId, now });
  await savePlan(store, made.plan);
  await store.set(doneKey, made.plan.id);
  if (pending.email) await addToEmailIndex(store, pending.email, made.plan.id, secret);
  try { await store.delete(`pending:${reference}`); } catch { /* cleared later */ }
  return { plan: made.plan, token: mintToken ? tokenFor(made.plan, made.key) : null };
}
