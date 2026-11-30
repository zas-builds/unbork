// When does a site's security certificate run out? Read from the certificate
// the site presents when a browser connects. Only the expiry date is kept.

import tls from 'node:tls';

export function certExpiry(hostname, { timeoutMs = 2000, port = 443 } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const socket = tls.connect({ host: hostname, port, servername: hostname, rejectUnauthorized: false, timeout: timeoutMs }, () => {
        const cert = socket.getPeerCertificate();
        const until = cert && cert.valid_to ? Date.parse(cert.valid_to) : NaN;
        socket.end();
        finish(Number.isFinite(until) ? new Date(until).toISOString() : null);
      });
      socket.on('timeout', () => { socket.destroy(); finish(null); });
      socket.on('error', () => finish(null));
      setTimeout(() => { try { socket.destroy(); } catch { /* gone */ } finish(null); }, timeoutMs + 200);
    } catch {
      finish(null);
    }
  });
}
