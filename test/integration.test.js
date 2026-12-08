const test = require('node:test'); const assert = require('node:assert'); const { spawn } = require('node:child_process');
const P = 3911, A = 5911; let proc;
const wait = ms => new Promise(r => setTimeout(r, ms));
const post = (port, path, b, h = {}) => fetch(`http://localhost:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
test('servidor real: login, entrada, jogo automático, votos, ranking, histórico', async t => {
  proc = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, PLAYER_PORT: P, ADMIN_PORT: A, ROUNDS: '1', QUESTION_SECONDS: '4', ADMIN_PASSWORD: 'Adm@2026sen' }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; proc.stdout.on('data', d => out += d); t.after(() => proc.kill());
  for (let i = 0; i < 30 && !out.includes('Código'); i++) await wait(200);
  const code = /Código da partida: (\w+)/.exec(out)[1];
  assert.equal((await fetch(`http://localhost:${P}/`)).status, 200); assert.equal((await fetch(`http://localhost:${A}/`)).status, 200);
  assert.equal((await fetch(`http://localhost:${A}/api/games`)).status, 401, 'API admin exige login');
  assert.equal((await post(A, '/api/login', { user: 'admin', password: 'errada' })).status, 401);
  const lg = await post(A, '/api/login', { user: 'admin', password: 'Adm@2026sen' }); assert.equal(lg.status, 200);
  const ck = lg.headers.get('set-cookie'); assert.match(ck, /HttpOnly/); const H = { Cookie: ck.split(';')[0] };
  assert.equal((await post(P, '/api/join', { code: 'XXXXX', name: 'A', team: 0 })).status, 400);
  const toks = []; for (let i = 0; i < 4; i++) toks.push((await (await post(P, '/api/join', { code, name: 'Jog' + i, team: i })).json()).token);
  // SSE do jogador 0
  let last; const ac = new AbortController(); const r = await fetch(`http://localhost:${P}/events?token=${toks[0]}`, { signal: ac.signal });
  (async () => { const rd = r.body.getReader(); let buf = ''; try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += new TextDecoder().decode(value); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = /^data: (.*)$/m.exec(buf.slice(0, i)); buf = buf.slice(i + 2); if (m) last = JSON.parse(m[1]); } } } catch {} })();
  await wait(300); assert.equal(last.phase, 'lobby');
  assert.equal((await post(A, '/api/control', { action: 'start' }, H)).status, 200);
  for (let i = 0; i < 80 && last.phase !== 'question'; i++) await wait(150); assert.equal(last.phase, 'question'); assert.equal(last.cur.correct, undefined);
  await post(P, '/api/vote', { token: toks[0], choice: 0 }); assert.equal((await post(P, '/api/confirm', { token: toks[0] })).status, 200);
  assert.equal((await post(P, '/api/vote', { token: toks[0], choice: 1 })).status, 400, 'voto após confirmação bloqueado');
  for (let i = 0; i < 60 && last.phase !== 'result'; i++) await wait(150); assert.equal(last.phase, 'result'); assert.ok(last.cur.results.length === 4);
  for (let i = 0; i < 100 && last.phase !== 'finished'; i++) await wait(150); assert.equal(last.phase, 'finished');
  const games = await (await fetch(`http://localhost:${A}/api/games`, { headers: H })).json(); assert.ok(games.length >= 1, 'resultado persistido no SQLite'); ac.abort();
});
