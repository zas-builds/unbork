// The owner's preview key: lets the owner see the paid parts of a report (the
// fixes and the launch pack) before payments exist, to check them. The key
// lives in a Netlify environment variable; with none set, nothing unlocks.

export function previewUnlocked(request, env = process.env) {
  const key = env.UNBORK_PREVIEW_KEY;
  const given = request.headers.get('x-unbork-preview') || '';
  if (!key || key.length < 24 || given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
