// Reads the parts of a page's <head> that decide how it looks in Google, in
// AI answers and when someone shares the link: title, description, preview
// tags, canonical address and robots instructions. No parser dependency: the
// head is small and these tags have a fixed shape.

const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

function attrs(tag) {
  const out = {};
  const re = /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m;
  while ((m = re.exec(tag)) !== null) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

export function readHead(html) {
  const src = String(html || '');
  const headEnd = src.search(/<\/head\s*>/i);
  const head = headEnd > 0 ? src.slice(0, headEnd) : src.slice(0, 200_000);

  const titleM = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(head);
  const meta = {};
  const re = /<meta\b[^>]*>/gi;
  let m;
  while ((m = re.exec(head)) !== null) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || '').toLowerCase();
    if (key && !(key in meta)) meta[key] = decode(a.content);
  }
  const links = [];
  const lre = /<link\b[^>]*>/gi;
  while ((m = lre.exec(head)) !== null) links.push(attrs(m[0]));
  const canonical = links.find((l) => String(l.rel || '').toLowerCase().split(/\s+/).includes('canonical'));
  const icon = links.some((l) => /(^|\s)(icon|shortcut icon|apple-touch-icon)(\s|$)/i.test(String(l.rel || '')));
  const lang = (attrs((/<html\b[^>]*>/i.exec(src) || [''])[0]).lang || '').trim();
  const jsonLd = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json/i.test(src);

  return {
    title: titleM ? decode(titleM[1]) : '',
    description: meta.description || '',
    robots: (meta.robots || meta.googlebot || '').toLowerCase(),
    ogTitle: meta['og:title'] || meta['twitter:title'] || '',
    ogDescription: meta['og:description'] || meta['twitter:description'] || '',
    ogImage: meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || '',
    twitterCard: meta['twitter:card'] || '',
    canonical: canonical ? String(canonical.href || '').trim() : '',
    icon,
    lang,
    jsonLd,
  };
}
