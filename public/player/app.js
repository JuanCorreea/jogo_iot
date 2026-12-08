const $ = s => document.querySelector(s), app = $('#app');
let tok = localStorage.iotToken || '', S = null, off = 0, es, rot = 0, lastSpinRound = -1, joinTeam = null, joinErr = '', tm = null;
const LET = 'ABCD', api = (p, b) => fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; });
const now = () => Date.now() + off, esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function connect() {
  if (!tok) return renderJoin();
  es = new EventSource('/events?token=' + tok);
  es.onmessage = e => { S = JSON.parse(e.data); off = S.now - Date.now(); render(); };
  es.onerror = () => { fetch('/events?token=' + tok).then(r => { if (r.status === 401) { es.close(); localStorage.removeItem('iotToken'); tok = ''; renderJoin('Sessão expirada ou partida reiniciada. Entre novamente.'); } }).catch(() => {}); };
}
function renderJoin(msg) {
  const code = new URLSearchParams(location.search).get('code') || '';
  app.innerHTML = `<div class="card pop" style="text-align:center"><h1 class="grad">IoT Challenge</h1><p style="color:var(--mut)">Internet das Coisas • SENAI</p></div>
  <div class="card"><label>Código da partida</label><input id="code" value="${esc(code)}" maxlength="5" autocapitalize="characters" placeholder="Ex.: K7M2Q">
  <label>Seu nome</label><input id="name" maxlength="20" placeholder="Como quer ser chamado?">
  <label>Escolha sua equipe</label><div class="teams" id="teams"></div><button class="btn" id="go" style="width:100%">Entrar na partida</button><div class="err" id="err">${msg || ''}</div></div>`;
  const T = [['⚡', 'Equipe 1', '#22d3ee'], ['🔮', 'Equipe 2', '#a855f7'], ['🔥', 'Equipe 3', '#ec4899'], ['🚀', 'Equipe 4', '#f59e0b']];
  $('#teams').innerHTML = T.map((t, i) => `<div class="team ${joinTeam === i ? 'sel' : ''}" style="--c:${t[2]}" data-i="${i}"><span class="ic">${t[0]}</span>${t[1]}</div>`).join('');
  document.querySelectorAll('.team').forEach(el => el.onclick = () => { joinTeam = +el.dataset.i; document.querySelectorAll('.team').forEach(x => x.classList.toggle('sel', x === el)); });
  $('#go').onclick = async () => { try { if (joinTeam === null) throw new Error('Selecione uma equipe'); const j = await api('/api/join', { code: $('#code').value.trim(), name: $('#name').value, team: joinTeam }); tok = j.token; localStorage.iotToken = tok; connect(); } catch (e) { $('#err').textContent = e.message; } };
}
const EDU = [['🌐', 'O que é IoT?', 'Objetos do dia a dia com sensores que coletam dados e se comunicam pela internet.'], ['📡', 'RFID', 'Etiquetas lidas por rádio, sem visada e várias ao mesmo tempo. Ótimas para inventário e rastreio.'], ['🏠', 'Dispositivos conectados', 'Alexa, lâmpadas e geladeiras inteligentes, câmeras, relógios e máquinas industriais.'], ['📦', 'Estoque e logística', 'Sensores avisam nível mínimo, localização e condições da carga em tempo real.'], ['🛠️', 'Manutenção preditiva', 'Dados de vibração e temperatura permitem agir antes da falha.'], ['🧠', 'Dado vira decisão', 'Conectar não basta: o valor está em analisar e decidir. Atenção também à segurança e privacidade!']];
function render() {
  if (!S) return; const t = S.me ? S.teams[S.me.team] : null; if (t) document.documentElement.style.setProperty('--tc', t.color);
  const head = `<div class="row" style="justify-content:space-between;margin-bottom:.6rem"><span class="chip" style="--c:${t.color}">${t.icon} ${t.name} • ${esc(S.me.name)}</span><span class="chip" style="--c:#fff">${S.round ? 'Rodada ' + S.round + '/' + S.rounds : 'Sala de espera'}</span></div>`;
  const p = S.phase === 'paused' ? 'paused' : S.phase; let h = '';
  if (p === 'lobby') h = `<div class="card pop"><h2>Aguardando o administrador iniciar… ⏳</h2><p>Enquanto isso, aprenda sobre IoT:</p></div><div class="card"><div class="edu">${EDU.map(e => `<div><b>${e[0]}</b><h3>${e[1]}</h3><p style="color:var(--mut)">${e[2]}</p></div>`).join('')}</div></div>
    <div class="card"><h3>Equipes</h3>${S.teams.map((x, i) => `<span class="pill" style="border:2px solid ${x.color}">${x.icon} ${x.name}: ${S.teamCounts[i]}</span>`).join('')}</div>`;
  else if (p === 'intro') h = `<div class="card big pop">Rodada ${S.round}<br><span class="grad">Preparar!</span></div>`;
  else if (p === 'paused') h = `<div class="card big">⏸️ Partida pausada<p style="font-size:1rem;color:var(--mut)">Aguarde o administrador retomar.</p></div>`;
  else if (p === 'spin') h = `<div class="card" style="text-align:center"><h2>Sorteando categoria…</h2>${wheel()}<h2 id="catname" class="grad"></h2></div>`;
  else if (p === 'question' || p === 'result') h = qView(p === 'result');
  else if (p === 'finished') h = finalView();
  app.innerHTML = head + h; if (p === 'spin') spinWheel(); if (p === 'finished') confetti();
  document.querySelectorAll('.opt:not(.off)').forEach(el => el.onclick = () => api('/api/vote', { token: tok, choice: +el.dataset.i }).catch(e => alert(e.message)));
  const cb = $('#confirm'); if (cb) cb.onclick = () => api('/api/confirm', { token: tok }).catch(e => alert(e.message));
  const rs = $('#reset'); if (rs) rs.onclick = () => { localStorage.removeItem('iotToken'); location.reload(); };
}
function wheel() {
  const cs = S.categories, grad = cs.map((c, i) => `${c.color} ${i * 60}deg ${(i + 1) * 60}deg`).join(',');
  return `<div class="wheel-box"><div class="ptr">▼</div><div class="wheel" id="wheel" style="background:conic-gradient(${grad});transform:rotate(${rot}deg)">${cs.map((c, i) => `<span style="transform:rotate(${i * 60 + 30}deg)"><i>${c.icon}</i></span>`).join('')}</div></div>`;
}
function spinWheel() {
  const w = $('#wheel'), c = S.cur.cat; const target = 360 * 6 - (c * 60 + 30);
  if (lastSpinRound !== S.round) { lastSpinRound = S.round; rot = 0; w.style.transition = 'none'; w.style.transform = 'rotate(0)'; w.offsetHeight; w.style.transition = ''; requestAnimationFrame(() => { w.style.transform = `rotate(${target}deg)`; rot = target; }); }
  else { w.style.transition = 'none'; w.style.transform = `rotate(${target}deg)`; rot = target; }
  setTimeout(() => { const n = $('#catname'); if (n) n.textContent = S.categories[c].icon + ' ' + S.categories[c].name; }, 4700);
}
function qView(res) {
  const q = S.cur, cat = S.categories[q.cat], me = S.me, locked = me.locked || res;
  const opts = q.options.map((o, i) => { let c = 'opt' + (locked ? ' off' : ''); if (res) c += i === q.correct ? ' right' : ((S.official && S.official.choice === i) || me.vote === i ? ' wrong' : ''); else if (me.vote === i) c += ' mine';
    return `<button class="${c}" data-i="${i}"><b>${LET[i]}</b>${esc(o)}${!res && S.teamVotes[i] ? `<span class="n">👥 ${S.teamVotes[i]}</span>` : ''}</button>`; }).join('');
  let h = `<div class="card"><span class="chip" style="--c:${cat.color}">${cat.icon} ${cat.name}</span>${res ? '' : '<div class="timer"><i id="bar"></i></div>'}<h2 style="margin-top:.5rem">${esc(q.text)}</h2><div class="opts">${opts}</div>`;
  if (!res) h += me.locked ? `<p>✅ Sua equipe confirmou a alternativa <b>${LET[S.official.choice]}</b> (por ${esc(S.official.by)}). Aguarde o fim do tempo…</p>` : `<button class="btn" id="confirm" style="width:100%">Confirmar resposta da equipe</button><p style="color:var(--mut);font-size:.85em;margin-top:.5rem">Vote na sua alternativa; qualquer membro pode confirmar a mais votada. Sem confirmação, vale a mais votada ao fim do tempo (empate = sem resposta).</p>`;
  h += '</div>';
  if (res) { const r = q.results[me.team]; h += `<div class="card pop"><h2>${r.status === 'correct' ? '🎉 Sua equipe acertou! +' + r.points : r.status === 'wrong' ? '❌ Sua equipe errou' : '⏱️ Sem resposta válida'}</h2><p style="margin:.5rem 0">💡 ${esc(q.explanation)}</p>
    <div class="row">${q.results.map(x => `<span class="chip" style="--c:${S.teams[x.team].color}">${S.teams[x.team].icon} ${x.status === 'correct' ? '✔ +' + x.points : x.status === 'wrong' ? '✘' : '—'}</span>`).join('')}</div></div>` + rankView(); }
  return h;
}
function rankView() { return `<div class="card"><h3>🏆 Ranking</h3>${S.ranking.map((r, i) => `<div class="rank p${i + 1}" style="--c:${S.teams[r.team].color}"><b>${['🥇', '🥈', '🥉', '4º'][i]}</b><div>${S.teams[r.team].icon} ${S.teams[r.team].name}<small>${r.correct} acertos • ${r.wrong} erros • ${r.pct}%</small></div><b>${r.score}</b></div>`).join('')}</div>`; }
function finalView() { const w = S.ranking[0], T = S.teams[w.team]; return `<div class="card big pop" style="border:4px solid ${T.color}">🏆<br><span class="grad">${T.icon} ${T.name}</span><br>campeã com ${w.score} pontos!</div>${rankView()}<div class="card"><p>Obrigado por jogar! Acompanhe o telão do administrador.</p><button class="btn sec" id="reset">Sair / entrar novamente</button></div>`; }
function confetti() { if (window._cf) return; window._cf = 1; for (let i = 0; i < 40; i++) { const e = document.createElement('div'); e.className = 'confetti'; e.textContent = ['🎉', '⭐', '🏆', '✨'][i % 4]; e.style.left = Math.random() * 100 + 'vw'; e.style.animationDuration = 3 + Math.random() * 3 + 's'; document.body.appendChild(e); setTimeout(() => e.remove(), 7000); } }
clearInterval(tm); tm = setInterval(() => { const b = $('#bar'); if (b && S && S.phase === 'question') { const total = S.cur.total, l = Math.max(0, S.end - now()); b.style.width = (100 * l / total) + '%'; } }, 100);
connect();
