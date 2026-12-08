const test = require('node:test'); const assert = require('node:assert'); const { spawn } = require('node:child_process');
const PORT = 3941, U = p => `http://localhost:${PORT}${p}`; const w = ms => new Promise(r => setTimeout(r, ms));
test('modo hospedagem (PORT): jogadores em "/" e admin em "/admin/" na mesma porta', async t => {
  const proc = spawn(process.execPath, ['server/server.js'], { env: { ...process.env, PORT, PLAYER_PORT: 1, ADMIN_PORT: 2, ADMIN_PASSWORD: 'SenhaForte#1' }, stdio: ['ignore', 'pipe', 'ignore'] });
  let out = ''; proc.stdout.on('data', d => out += d); t.after(() => proc.kill());
  for (let i = 0; i < 30 && !out.includes('Código'); i++) await w(200);
  const code = /Código da partida: (\w+)/.exec(out)[1];
  assert.equal(await (await fetch(U('/healthz'))).text(), 'ok');
  assert.match(await (await fetch(U('/'))).text(), /IoT Challenge/);
  const r = await fetch(U('/admin'), { redirect: 'manual' }); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/admin/');
  assert.match(await (await fetch(U('/admin/'))).text(), /Admin/);
  assert.equal((await fetch(U('/admin/api/games'))).status, 401);
  assert.equal((await fetch(U('/api/games'))).status, 404, 'rota de admin não vaza na área dos jogadores');
  const bad = await fetch(U('/admin/api/login'), { method: 'POST', body: JSON.stringify({ user: 'admin', password: 'Adm@2026sen' }) }); assert.equal(bad.status, 401, 'senha padrão não vale quando ADMIN_PASSWORD foi definida');
  const ok = await fetch(U('/admin/api/login'), { method: 'POST', headers: { 'x-forwarded-proto': 'https' }, body: JSON.stringify({ user: 'admin', password: 'SenhaForte#1' }) }); assert.equal(ok.status, 200);
  const ck = ok.headers.get('set-cookie'); assert.match(ck, /HttpOnly/); assert.match(ck, /Secure/);
  const j = await fetch(U('/api/join'), { method: 'POST', body: JSON.stringify({ code, name: 'Ana', team: 1 }) }); assert.equal(j.status, 200);
  assert.equal((await fetch(U('/admin/api/control'), { method: 'POST', headers: { Cookie: ck.split(';')[0] }, body: JSON.stringify({ action: 'start' }) })).status, 200);
});
