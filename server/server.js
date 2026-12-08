const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
// .env simples (sem dependências)
try { for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(l); if (m && !l.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2]; } } catch {}
const { Game, TEAMS } = require('./game-engine'); const { QUESTIONS } = require('./questions');
const { makeAuth, limited } = require('./auth'); const db = require('./database');
const E = process.env, PP = +E.PLAYER_PORT || 3000, AP = +E.ADMIN_PORT || 5050;
// Modo hospedagem: se a plataforma define PORT, tudo roda numa porta só: jogadores em "/" e administrador em "/admin/".
const PORT = +E.PORT || 0, SINGLE = PORT > 0; if (SINGLE && E.TRUST_PROXY === undefined) E.TRUST_PROXY = 'true';
const auth = makeAuth(E.ADMIN_USER || 'admin', E.ADMIN_PASSWORD || 'Adm@2026sen');
const game = new Game({ questions: QUESTIONS, rounds: +E.ROUNDS || 10, durations: { question: (+E.QUESTION_SECONDS || 20) * 1000 } });
const PUB = path.join(__dirname, '..', 'public'); const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Lista IPs de rede locais, priorizando Wi-Fi/Ethernet reais e rebaixando adaptadores virtuais (VirtualBox, WSL, Hyper-V, VPN...)
function lanIps() {
  const out = [];
  for (const [name, l] of Object.entries(os.networkInterfaces())) for (const i of l || []) {
    if ((i.family !== 'IPv4' && i.family !== 4) || i.internal || i.address.startsWith('169.254.')) continue;
    let sc = 0; if (i.address.startsWith('192.168.')) sc += 2; else if (i.address.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(i.address)) sc += 1;
    if (/virtual|vbox|vmware|vethernet|wsl|hyper-v|docker|vpn|tailscale|zerotier|bluetooth/i.test(name) || i.address.startsWith('192.168.56.')) sc -= 5;
    out.push({ name, ip: i.address, sc });
  }
  return out.sort((a, b) => b.sc - a.sc).map(({ name, ip }) => ({ name, ip }));
}
const lanIp = () => lanIps()[0]?.ip || 'localhost';
const playerUrl = () => (E.PUBLIC_URL || `http://${lanIp()}:${PP}`).replace(/\/$/, '');
const clients = new Set(); // {res, pid, admin}
const send = (c) => c.res.write(`data: ${JSON.stringify(c.admin ? { ...game.snapshot(null, true), ips: lanIps(), port: PP, single: SINGLE, fixed: E.PUBLIC_URL ? E.PUBLIC_URL.replace(/\/$/, '') : '' } : game.snapshot(c.pid))}\n\n`);
game.on('change', () => clients.forEach(send));
game.on('reset', () => { for (const c of [...clients]) if (c.pid) { c.res.end(); clients.delete(c); } }); // jogadores antigos precisam entrar de novo
game.on('finished', () => { try { db.saveGame(game, TEAMS); } catch (e) { console.error('Falha ao salvar histórico', e.message); } });
setInterval(() => game.tick(), 200); setInterval(() => clients.forEach(c => c.res.write(': ping\n\n')), 15000);

const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
const body = req => new Promise(r => { let b = ''; req.on('data', d => { b += d; if (b.length > 4096) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
function serve(req, res, root) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = p.startsWith('/css/') ? path.join(PUB, p) : path.join(PUB, root, p);
  if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Não encontrado'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
}
function sse(req, res, c) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write('retry: 1500\n\n');
  clients.add(c); if (c.pid) game.setOnline(c.pid, true); send(c);
  req.on('close', () => { clients.delete(c); if (c.pid && ![...clients].some(x => x.pid === c.pid)) game.setOnline(c.pid, false); });
}
// ---- Rotas dos jogadores
async function playerHandler(req, res) {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); } // teste simples de conexão
    if (u.pathname === '/events') { const pid = u.searchParams.get('token'); if (!game.players.has(pid)) return json(res, 401, { error: 'Sessão inválida' }); return sse(req, res, { res, pid }); }
    if (req.method === 'POST' && u.pathname.startsWith('/api/')) {
      if (limited(req, u.pathname, u.pathname === '/api/join' ? 20 : 120, 10000)) return json(res, 429, { error: 'Muitas requisições' });
      const b = await body(req);
      if (u.pathname === '/api/join') {
        if (String(b.code || '').toUpperCase() !== game.code) return json(res, 400, { error: 'Código da partida incorreto' });
        const p = game.join(b.name, b.team, b.token); return json(res, 200, { token: p.id });
      }
      if (u.pathname === '/api/vote') { game.vote(b.token, b.choice); return json(res, 200, { ok: 1 }); }
      if (u.pathname === '/api/confirm') { game.confirm(b.token); return json(res, 200, { ok: 1 }); }
    }
    serve(req, res, 'player');
  } catch (e) { json(res, 400, { error: e.message }); }
}
// ---- Rotas do administrador (exigem login; em modo hospedagem ficam sob /admin)
async function adminHandler(req, res) {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'POST' && u.pathname === '/api/login') {
      if (limited(req, 'login', 5, 60000)) return json(res, 429, { error: 'Muitas tentativas. Aguarde 1 minuto.' });
      const b = await body(req); if (!auth.check(b.user, b.password)) return json(res, 401, { error: 'Usuário ou senha inválidos' });
      const sec = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader('Set-Cookie', `sid=${auth.create()}; HttpOnly; SameSite=Strict; Path=/${sec}; Max-Age=28800`); return json(res, 200, { ok: 1 });
    }
    if (u.pathname.startsWith('/api/') || u.pathname === '/events') {
      if (!auth.valid(req)) return json(res, 401, { error: 'Não autenticado' });
      if (u.pathname === '/events') return sse(req, res, { res, admin: true });
      if (u.pathname === '/api/logout') { auth.destroy(req); res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/'); return json(res, 200, { ok: 1 }); }
      if (u.pathname === '/api/games') return json(res, 200, db.listGames());
      if (req.method === 'POST' && u.pathname === '/api/control') {
        const { action } = await body(req); const ok = { start: 'start', pause: 'pause', resume: 'resume', stop: 'stop', reset: 'reset' }[action];
        if (!ok) return json(res, 400, { error: 'Ação inválida' }); game[ok](); return json(res, 200, { ok: 1 });
      }
    }
    serve(req, res, 'admin');
  } catch (e) { json(res, 400, { error: e.message }); }
}
if (SINGLE) {
  if ((E.ADMIN_PASSWORD || 'Adm@2026sen') === 'Adm@2026sen') console.warn('\n⚠️  ATENÇÃO: a senha padrão do admin está em uso. Defina ADMIN_PASSWORD no painel da hospedagem!\n');
  http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (p === '/admin') { res.writeHead(301, { Location: '/admin/' }); return res.end(); }
    if (p.startsWith('/admin/')) { req.url = req.url.slice(6); return adminHandler(req, res); }
    playerHandler(req, res);
  }).listen(PORT, '0.0.0.0', () => console.log(`\nIoT Challenge no ar (modo hospedagem, porta ${PORT})\n  Jogadores:     ${E.PUBLIC_URL || ''}/\n  Administrador: ${E.PUBLIC_URL || ''}/admin/\n  Código da partida: ${game.code}\n`));
} else {
  http.createServer(playerHandler).listen(PP, '0.0.0.0');
  http.createServer(adminHandler).listen(AP, '0.0.0.0', () => {
    console.log(`\nIoT Challenge no ar\n  IPs da rede: ${lanIps().map(x => x.ip + ' (' + x.name + ')').join(', ') || 'nenhum encontrado'}\n  Jogadores:     http://localhost:${PP}   (celulares: ${playerUrl()})\n  Administrador: http://localhost:${AP}\n  Código da partida: ${game.code}\n`);
  });
}
