const B = location.pathname.indexOf('/admin') === 0 ? '/admin' : '';
const $ = s => document.querySelector(s), app = $('#app'); let selIp = '', S = null, off = 0, es, lastUrl = '', hist = [];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const post = (p, b) => fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; });
function login(msg) {
  app.innerHTML = `<div class="card pop" style="max-width:420px;margin:8vh auto"><h1 class="grad">Admin</h1><p style="color:var(--mut)">IoT Challenge • SENAI</p><input id="u" placeholder="Usuário" autocomplete="username"><input id="p" type="password" placeholder="Senha" autocomplete="current-password"><button class="btn" id="go" style="width:100%">Entrar</button><div class="err" id="err">${msg || ''}</div></div>`;
  const go = () => post(B + '/api/login', { user: $('#u').value, password: $('#p').value }).then(start).catch(e => $('#err').textContent = e.message);
  $('#go').onclick = go; $('#p').onkeydown = e => { if (e.key === 'Enter') go(); };
}
function start() {
  if (es) es.close(); es = new EventSource(B + '/events');
  es.onmessage = e => { S = JSON.parse(e.data); off = S.now - Date.now(); render(); };
  es.onerror = () => fetch(B + '/events').then(r => { if (r.status === 401) { es.close(); login('Sessão expirada'); } }).catch(() => {});
}
const ctl = a => { if (a === 'reset' && !confirm('Reiniciar a partida? Pontuação zerada (jogadores permanecem).')) return; if (a === 'stop' && !confirm('Encerrar a partida agora?')) return; post(B + '/api/control', { action: a }).catch(e => alert(e.message)); };
window.ctl = ctl; window.setIp = ip => { selIp = ip; render(); };
const PH = { lobby: 'Sala de espera', intro: 'Abertura', spin: 'Roleta', question: 'Pergunta', result: 'Resultado', paused: 'Pausada', finished: 'Finalizada' };
function render() {
  const s = S, ph = s.phase, on = s.players.filter(p => p.online).length;
  const cur = selIp || s.ips[0]?.ip || 'localhost', url = (s.fixed || (s.single ? location.origin : `http://${cur}:${s.port}`)) + '/?code=' + s.code;
  const btn = (a, l, c, dis) => `<button class="btn ${c || ''}" ${dis ? 'disabled' : ''} onclick="ctl('${a}')">${l}</button>`;
  const running = ['intro', 'spin', 'question', 'result'].includes(ph);
  let h = `<div class="row" style="justify-content:space-between"><h1 class="grad">IoT Challenge • Admin</h1><button class="btn sec" onclick="post(B + '/api/logout').then(()=>login())">Sair</button></div>
  <div class="card row">${btn('start', '▶ Iniciar', 'grn', ph !== 'lobby')}${btn('pause', '⏸ Pausar', 'sec', !running)}${btn('resume', '⏯ Retomar', 'sec', ph !== 'paused')}${btn('stop', '⏹ Encerrar', 'red', ph === 'lobby' || ph === 'finished')}${btn('reset', '↺ Reiniciar', 'sec')}
  <span class="chip" style="--c:#22d3ee">${PH[ph]}${s.round ? ' • Rodada ' + s.round + '/' + s.rounds : ''}</span><span class="chip" id="clock" style="--c:#fff"></span></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem">
  <div class="card" style="text-align:center"><h3>Entrada dos jogadores</h3><div id="qr" style="display:inline-block;background:#fff;padding:10px;border-radius:12px;margin:.6rem 0"></div><div style="font-size:2.2rem;font-weight:800;letter-spacing:.2em">${s.code}</div><p style="word-break:break-all;color:var(--mut)">${esc(url)}</p>${!s.fixed && s.ips.length > 1 ? '<p style="font-size:.85em">Escolha a rede do Wi-Fi dos celulares:</p>' + s.ips.map(x => `<button class="btn ${x.ip === cur ? '' : 'sec'}" style="padding:.3em .8em;margin:.15em;font-size:.85em" onclick="setIp('${x.ip}')">${x.ip}</button>`).join('') : ''}<p style="font-size:.8em;color:var(--mut)">Celular e computador precisam estar na mesma rede Wi-Fi.</p></div>
  <div class="card"><h3>👥 Jogadores (${on} online / ${s.players.length})</h3>${s.teams.map((t, i) => `<div style="margin:.5rem 0"><span class="chip" style="--c:${t.color}">${t.icon} ${t.name} • ${s.teamCounts[i]}</span><br>${s.players.filter(p => p.team === i).map(p => `<span class="pill ${p.online ? '' : 'off'}">${p.online ? '🟢' : '⚪'} ${esc(p.name)}${p.voted ? ' ✔' : ''}</span>`).join('') || '<span style="color:var(--mut)">—</span>'}</div>`).join('')}</div></div>`;
  if (s.cur && ['question', 'result', 'paused'].includes(ph) && s.cur.text) { const c = s.categories[s.cur.cat];
    h += `<div class="card"><span class="chip" style="--c:${c.color}">${c.icon} ${c.name}</span> <small>${s.cur.id}</small><h2>${esc(s.cur.text)}</h2><ol type="A">${s.cur.options.map((o, i) => `<li style="${s.cur.correct === i ? 'color:#34d399;font-weight:700' : ''}">${esc(o)}</li>`).join('')}</ol>
    <div class="row">${s.answers ? s.answers.map((a, i) => `<span class="chip" style="--c:${s.teams[i].color}">${s.teams[i].icon} ${a.votes} voto(s) ${a.confirmed ? '✅ confirmou' : ''}</span>`).join('') : ''}</div>${s.cur.explanation ? `<p style="margin-top:.6rem">💡 ${esc(s.cur.explanation)}</p>` : ''}</div>`; }
  h += `<div class="card"><h3>🏆 Ranking</h3>${s.ranking.map((r, i) => `<div class="rank p${i + 1}" style="--c:${s.teams[r.team].color}"><b>${i + 1}º</b><div>${s.teams[r.team].icon} ${s.teams[r.team].name}<small>${r.correct} acertos • ${r.wrong} erros • ${r.none} sem resposta • ${r.pct}%</small></div><b>${r.score}</b></div>`).join('')}</div>`;
  h += `<div class="card"><h3>📜 Histórico da partida atual</h3><div class="scroll"><table><tr><th>Rodada</th><th>Categoria</th>${s.teams.map(t => `<th>${t.icon}</th>`).join('')}</tr>${s.history.map(r => `<tr><td>${r.round}</td><td>${s.categories[r.cat].icon}</td>${r.results.map(x => `<td>${x.status === 'correct' ? '✔ +' + x.points : x.status === 'wrong' ? '✘' : '—'}</td>`).join('')}</tr>`).join('') || '<tr><td colspan=6>Sem rodadas ainda</td></tr>'}</table></div></div>
  <div class="card"><h3>🗄️ Partidas anteriores (banco de dados)</h3><div class="scroll"><table><tr><th>#</th><th>Fim</th><th>Rodadas</th><th>Jogadores</th><th>Campeã</th></tr>${hist.map(g => `<tr><td>${g.id}</td><td>${new Date(g.finished_at).toLocaleString('pt-BR')}</td><td>${g.rounds}</td><td>${g.players}</td><td>${esc(g.champion)} (${g.ranking[0].score})</td></tr>`).join('') || '<tr><td colspan=5>Nenhuma</td></tr>'}</table></div></div>`;
  app.innerHTML = h;
  if (window.QRCode) new QRCode($('#qr'), { text: url, width: 180, height: 180 }); else $('#qr').textContent = '(QR indisponível offline — use o código/URL)';
  if (ph === 'finished' && window._h !== s.history.length + 'f') { window._h = s.history.length + 'f'; setTimeout(() => fetch(B + '/api/games').then(r => r.json()).then(g => { hist = g; render(); }), 500); }
}
setInterval(() => { const c = $('#clock'); if (c && S) { const l = S.phase === 'paused' ? S.left : S.end - (Date.now() + off); c.textContent = ['intro', 'spin', 'question', 'result', 'paused'].includes(S.phase) ? '⏱ ' + Math.max(0, Math.ceil(l / 1000)) + 's' : ''; } }, 250);
fetch(B + '/api/games').then(r => r.ok ? r.json() : null).then(g => { if (g) { hist = g; start(); } else login(); });
