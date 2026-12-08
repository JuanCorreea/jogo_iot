const test = require('node:test'); const assert = require('node:assert');
const { Game } = require('../server/game-engine'); const { QUESTIONS } = require('../server/questions');
function mk(rounds = 2) { let t = 1e6; const g = new Game({ questions: QUESTIONS, rounds, now: () => t }); g.adv = ms => { t += ms; g.tick(); }; g.t = () => t;
  const ps = [0, 1, 2, 3].map(i => g.join('J' + i, i)); return { g, ps }; }
const toQuestion = g => { g.start(); g.adv(3000); g.adv(5000); assert.equal(g.phase, 'question'); };
test('banco: 18+ perguntas válidas, 4 alternativas, correta no intervalo, ids únicos', () => {
  assert.ok(QUESTIONS.length >= 18); assert.equal(new Set(QUESTIONS.map(q => q.id)).size, QUESTIONS.length);
  for (const q of QUESTIONS) { assert.equal(q.options.length, 4); assert.ok(q.correct >= 0 && q.correct < 4); assert.ok(q.explanation); assert.equal(new Set(q.options).size, 4); } });
test('não inicia sem jogadores; nome duplicado na equipe é recusado', () => {
  const g = new Game({ questions: QUESTIONS }); assert.throws(() => g.start()); g.join('Ana', 0); assert.throws(() => g.join('ana', 0)); assert.throws(() => g.join('X', 7)); });
test('fluxo automático intro→roleta→pergunta→resultado→próxima rodada→fim', () => {
  const { g } = mk(2); g.start(); assert.equal(g.phase, 'intro'); g.adv(3000); assert.equal(g.phase, 'spin'); const cat = g.cur.cat; g.adv(5000); assert.equal(g.phase, 'question'); assert.equal(g.cur.cat, cat);
  g.adv(20000); assert.equal(g.phase, 'result'); g.adv(9000); assert.equal(g.phase, 'intro'); assert.equal(g.round, 2);
  g.adv(3000); g.adv(5000); g.adv(20000); g.adv(9000); assert.equal(g.phase, 'finished'); });
test('pergunta sorteada pertence à categoria da roleta e não repete', () => {
  const { g } = mk(6); g.start(); const seen = new Set(), n = {};
  for (let r = 0; r < 6; r++) { g.adv(3000); assert.equal(g.cur.q.cat, g.cur.cat); n[g.cur.cat] = (n[g.cur.cat] || 0) + 1;
    if (n[g.cur.cat] <= 3) assert.ok(!seen.has(g.cur.q.id), 'repetiu antes de esgotar a categoria'); seen.add(g.cur.q.id); g.adv(5000); g.adv(20000); g.adv(9000); } });
test('resposta correta confirmada: 1000 + bônus de velocidade, uma única vez', () => {
  const { g, ps } = mk(); toQuestion(g); g.adv(5000); // 5s de 20s => bônus 375
  ps.forEach(p => g.vote(p.id, g.cur.correct)); g.confirm(ps[0].id);
  assert.equal(g.cur.official[0].choice, g.cur.correct); assert.throws(() => g.vote(ps[0].id, 0)); assert.throws(() => g.confirm(ps[0].id));
  g.adv(20000); assert.equal(g.teams[0].score, 1000 + 375); g.adv(0); g.tick(); assert.equal(g.teams[0].score, 1375); assert.equal(g.teams[0].correct, 1); });
test('sem confirmação vale a alternativa mais votada (sem bônus); empate = sem resposta', () => {
  const { g, ps } = mk(); const p2 = g.join('Extra', 0); const p3 = g.join('Extra2', 1); const p4 = g.join('Extra3', 1); toQuestion(g);
  const ok = g.cur.correct, bad = (ok + 1) % 4;
  g.vote(ps[0].id, ok); g.vote(p2.id, ok); // equipe 0: 2 corretos
  g.vote(ps[1].id, ok); g.vote(p3.id, bad); // equipe 1: empate
  g.vote(ps[2].id, bad); g.adv(20000); // equipe 2: errada; equipe 3 sem votos
  assert.deepEqual(g.cur.results.map(r => r.status), ['correct', 'none', 'wrong', 'none']); assert.equal(g.cur.results[0].points, 1000);
  assert.equal(g.teams[2].wrong, 1); assert.equal(g.teams[1].none, 1); void p4; });
test('confirmar com empate de votos é recusado', () => {
  const { g, ps } = mk(); const p2 = g.join('B', 0); toQuestion(g); g.vote(ps[0].id, 0); g.vote(p2.id, 1); assert.throws(() => g.confirm(ps[0].id), /desempat/); });
test('voto após o prazo é rejeitado; todas as equipes confirmando encerra antes', () => {
  const { g, ps } = mk(); toQuestion(g); ps.forEach(p => { g.vote(p.id, 0); g.confirm(p.id); }); g.tick(); assert.equal(g.phase, 'result');
  assert.throws(() => g.vote(ps[0].id, 1)); });
test('pausa congela o tempo e retomada continua de onde parou', () => {
  const { g, ps } = mk(); toQuestion(g); g.adv(5000); g.pause(); assert.equal(g.phase, 'paused'); g.adv(60000); assert.equal(g.phase, 'paused');
  g.resume(); assert.equal(g.phase, 'question'); assert.equal(g.end - g.t(), 15000); assert.throws(() => g.vote('xx', 0)); void ps; });
test('snapshot não vaza a resposta correta durante a pergunta; vaza no resultado', () => {
  const { g, ps } = mk(); toQuestion(g); let s = g.snapshot(ps[0].id); assert.equal(s.cur.correct, undefined); assert.equal(s.cur.explanation, undefined);
  g.adv(20000); s = g.snapshot(ps[0].id); assert.equal(typeof s.cur.correct, 'number'); });
test('reinício zera pontuação, remove jogadores anteriores e troca o código', () => {
  const { g, ps } = mk(); toQuestion(g); g.vote(ps[0].id, g.cur.correct); g.confirm(ps[0].id); g.adv(20000); g.reset();
  assert.equal(g.phase, 'lobby'); assert.equal(g.teams[0].score, 0); assert.equal(g.players.size, 0); });
test('sala de espera remove jogador offline após 30s; online permanece', () => {
  const { g, ps } = mk(); g.setOnline(ps[0].id, true); g.adv(31000); assert.equal(g.players.size, 1); assert.ok(g.players.has(ps[0].id)); });
test('encerrar leva a finished e emite evento para persistência', () => {
  const { g } = mk(); let f = 0; g.on('finished', () => f++); g.start(); g.stop(); assert.equal(g.phase, 'finished'); assert.equal(f, 1); });
