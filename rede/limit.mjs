// Contador de tentativas por conexão, na memória desta instância.
export function makeLimit(max, windowMs = 60_000, clock = Date.now) {
  const hits = new Map();
  const current = key => { const hit = hits.get(key); return hit && hit.reset > clock() ? hit : null; };
  return {
    full: key => (current(key)?.count || 0) >= max,
    hit(key) {
      const hit = current(key);
      if (hit) { hit.count++; return; }
      if (hits.size > 5000) hits.clear();
      hits.set(key, { count: 1, reset: clock() + windowMs });
    },
  };
}

export const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 64);
