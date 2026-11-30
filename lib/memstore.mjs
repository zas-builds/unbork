// An in-memory stand-in for Netlify Blobs, for the local dev server and the
// tests. It implements only what Unbork uses.

export function memStores() {
  const stores = new Map();
  return (name) => {
    if (!stores.has(name)) {
      const data = new Map();
      stores.set(name, {
        data,
        async get(key, opts = {}) { if (!data.has(key)) return null; const v = data.get(key); return opts.type === 'json' ? JSON.parse(v) : v; },
        async getWithMetadata(key, opts = {}) { if (!data.has(key)) return null; const v = data.get(key); return { data: opts.type === 'json' ? JSON.parse(v) : v, etag: String(v.length) }; },
        async set(key, value) { data.set(key, String(value)); return { modified: true }; },
        async setJSON(key, value) { data.set(key, JSON.stringify(value)); return { modified: true }; },
        async delete(key) { data.delete(key); },
        async list({ prefix = '' } = {}) { return { blobs: [...data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
      });
    }
    return stores.get(name);
  };
}
