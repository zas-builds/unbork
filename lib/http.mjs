// Small shared helpers for the JSON endpoints.

export const SECURITY = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...SECURITY },
});

// Read a small JSON body, or say plainly what is wrong with it.
export async function readJson(request, max = 8000) {
  if (!/application\/json/i.test(request.headers.get('content-type') || '')) return { error: json({ ok: false, error: 'Send JSON.' }, 415) };
  const raw = await request.text();
  if (raw.length > max) return { error: json({ ok: false, error: 'That is more than we need.' }, 413) };
  try { return { body: JSON.parse(raw) || {} }; } catch { return { error: json({ ok: false, error: 'Send JSON.' }, 400) }; }
}

export const planToken = (request) => request.headers.get('x-unbork-plan') || '';
