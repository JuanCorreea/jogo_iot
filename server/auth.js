// Autenticação do administrador: scrypt + comparação em tempo constante + cookie HttpOnly
const crypto = require('node:crypto');
const sessions = new Map(); const salt = crypto.randomBytes(16);
const hash = p => crypto.scryptSync(String(p), salt, 32);
function makeAuth(user, password) {
  const uh = hash(user), ph = hash(password);
  return {
    check: (u, p) => crypto.timingSafeEqual(hash(u), uh) & crypto.timingSafeEqual(hash(p), ph) ? true : false,
    create() { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, Date.now() + 8 * 3600e3); return t; },
    valid(req) {
      const m = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || ''); const exp = m && sessions.get(m[1]);
      if (exp && exp > Date.now()) return true; if (m) sessions.delete(m[1]); return false;
    },
    destroy(req) { const m = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (m) sessions.delete(m[1]); },
  };
}
// Limitador simples por IP+rota: máx. n requisições por janela
const hits = new Map();
function limited(req, key, n, ms) {
  const xff = process.env.TRUST_PROXY === 'true' ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  const k = key + (xff || req.socket.remoteAddress || ''), now = Date.now(); const a = (hits.get(k) || []).filter(t => now - t < ms);
  a.push(now); hits.set(k, a); return a.length > n;
}
module.exports = { makeAuth, limited };
