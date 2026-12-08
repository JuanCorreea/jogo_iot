// Motor do jogo: toda a regra (sorteio, tempo, votos, pontos) fica no servidor.
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const { CATEGORIES } = require('./questions');
const TEAMS = [
  { id: 0, name: 'Equipe 1', icon: '⚡', color: '#22d3ee' },
  { id: 1, name: 'Equipe 2', icon: '🔮', color: '#a855f7' },
  { id: 2, name: 'Equipe 3', icon: '🔥', color: '#ec4899' },
  { id: 3, name: 'Equipe 4', icon: '🚀', color: '#f59e0b' },
];
const clean = s => String(s || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);

class Game extends EventEmitter {
  constructor({ questions, rounds = 10, durations = {}, now = Date.now, rng = Math.random }) {
    super();
    this.all = questions; this.rounds = rounds; this.now = now; this.rng = rng;
    this.d = { intro: 3000, spin: 5000, question: 20000, result: 9000, ...durations };
    this.players = new Map(); this.online = new Set(); this.used = new Set(); this.offline = new Map();
    this.reset();
  }
  _code() { return Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(this.rng() * 32)]).join(''); }
  reset() { // nova partida: jogadores anteriores são removidos e o código muda
    this.players.clear(); this.online.clear(); this.offline.clear(); this.code = this._code(); this.emit('reset');
    this.phase = 'lobby'; this.round = 0; this.end = 0; this.paused = null;
    this.teams = TEAMS.map(() => ({ score: 0, correct: 0, wrong: 0, none: 0 }));
    this.cur = null; this.history = []; this.used.clear(); this.startedAt = null; this.emit('change');
  }
  join(name, team, token) {
    name = clean(name); team = Number(team);
    if (!name) throw new Error('Informe um nome válido');
    if (![0, 1, 2, 3].includes(team)) throw new Error('Equipe inválida');
    const ex = token && this.players.get(token);
    if (ex) { ex.name = name; ex.team = team; this.emit('change'); return ex; }
    for (const p of this.players.values()) if (p.team === team && p.name.toLowerCase() === name.toLowerCase()) throw new Error('Nome já usado nesta equipe');
    if (this.players.size >= 200) throw new Error('Sala cheia');
    const p = { id: crypto.randomBytes(16).toString('hex'), name, team };
    this.players.set(p.id, p); this.offline.set(p.id, this.now()); this.emit('change'); return p;
  }
  setOnline(id, on) { if (on) { this.online.add(id); this.offline.delete(id); } else { this.online.delete(id); this.offline.set(id, this.now()); } this.emit('change'); }
  // ----- controle do ciclo (admin) -----
  start() {
    if (this.phase !== 'lobby') throw new Error('Partida já iniciada');
    if (!this.players.size) throw new Error('Nenhum jogador conectado');
    this.startedAt = this.now(); this._go('intro');
  }
  pause() { if (!['intro', 'spin', 'question', 'result'].includes(this.phase)) throw new Error('Nada a pausar'); this.paused = { phase: this.phase, left: this.end - this.now() }; this.phase = 'paused'; this.emit('change'); }
  resume() { if (this.phase !== 'paused') throw new Error('Partida não está pausada'); this.phase = this.paused.phase; this.end = this.now() + this.paused.left; this.paused = null; this.emit('change'); }
  stop() { if (this.phase === 'lobby' || this.phase === 'finished') throw new Error('Nada a encerrar'); this._finish(); }
  _go(phase) {
    this.phase = phase; this.end = this.now() + this.d[phase];
    if (phase === 'intro') { this.round++; this.cur = null; }
    if (phase === 'spin') this._pick();
    if (phase === 'question') { this.cur.startAt = this.now(); this.cur.deadline = this.end; }
    if (phase === 'result') this._resolve();
    this.emit('change');
  }
  _pick() {
    const cat = Math.floor(this.rng() * CATEGORIES.length);
    let pool = this.all.filter(q => q.cat === cat && !this.used.has(q.id));
    if (!pool.length) { this.all.filter(q => q.cat === cat).forEach(q => this.used.delete(q.id)); pool = this.all.filter(q => q.cat === cat); }
    const q = pool[Math.floor(this.rng() * pool.length)]; this.used.add(q.id);
    const order = q.options.map((_, i) => i).sort(() => this.rng() - 0.5);
    this.cur = { q, cat, order, options: order.map(i => q.options[i]), correct: order.indexOf(q.correct),
      votes: new Map(), official: [null, null, null, null], resolved: false, results: null };
  }
  tick() {
    if (this.phase === 'lobby') { // sala de espera: quem ficou offline por mais de 30 s sai da lista
      let gone = false; for (const [id, t] of this.offline) if (this.now() - t > 30000) { this.players.delete(id); this.offline.delete(id); gone = true; }
      if (gone) this.emit('change');
    }
    if (!['intro', 'spin', 'question', 'result'].includes(this.phase) || this.now() < this.end) return;
    if (this.phase === 'intro') this._go('spin');
    else if (this.phase === 'spin') this._go('question');
    else if (this.phase === 'question') this._go('result');
    else if (this.round >= this.rounds) this._finish(); else this._go('intro');
  }
  // ----- jogadores: voto e confirmação -----
  _guard(id) {
    const p = this.players.get(id);
    if (!p) throw new Error('Jogador desconhecido');
    if (this.phase !== 'question' || this.now() >= this.cur.deadline) throw new Error('Votação encerrada');
    if (this.cur.official[p.team]) throw new Error('Sua equipe já confirmou a resposta');
    return p;
  }
  vote(id, choice) {
    const p = this._guard(id); choice = Number(choice);
    if (![0, 1, 2, 3].includes(choice)) throw new Error('Alternativa inválida');
    this.cur.votes.set(p.id, choice); this.emit('change');
  }
  _leader(team) { // alternativa líder única entre os votos da equipe, ou null em caso de empate/sem votos
    const c = [0, 0, 0, 0];
    for (const [pid, v] of this.cur.votes) if (this.players.get(pid)?.team === team) c[v]++;
    const max = Math.max(...c); if (!max) return null;
    const tops = c.map((n, i) => n === max ? i : -1).filter(i => i >= 0);
    return tops.length === 1 ? tops[0] : null;
  }
  confirm(id) {
    const p = this._guard(id); const choice = this._leader(p.team);
    if (choice === null) throw new Error('Sem alternativa líder: desempatem os votos antes de confirmar');
    this.cur.official[p.team] = { choice, at: this.now(), by: p.name };
    if (this.cur.official.every(Boolean)) this.end = this.now(); // todas confirmaram: encerra antes
    this.emit('change');
  }
  _resolve() {
    const c = this.cur; if (c.resolved) return; c.resolved = true; const total = c.deadline - c.startAt;
    c.results = TEAMS.map(t => {
      let o = c.official[t.id], auto = false;
      if (!o) { const l = this._leader(t.id); if (l !== null) { o = { choice: l, at: c.deadline, by: 'automático' }; auto = true; } }
      const T = this.teams[t.id];
      if (!o) { T.none++; return { team: t.id, choice: null, points: 0, status: 'none' }; }
      if (o.choice === c.correct) {
        const bonus = Math.round(500 * Math.max(0, c.deadline - o.at) / total), points = 1000 + bonus;
        T.score += points; T.correct++; return { team: t.id, choice: o.choice, points, bonus, auto, status: 'correct' };
      }
      T.wrong++; return { team: t.id, choice: o.choice, points: 0, auto, status: 'wrong' };
    });
    this.history.push({ round: this.round, qid: c.q.id, cat: c.cat, results: c.results });
  }
  _finish() { this.phase = 'finished'; this.paused = null; this.end = 0; this.emit('finished'); this.emit('change'); }
  ranking() {
    return this.teams.map((t, i) => ({ team: i, ...t, pct: (t.correct + t.wrong + t.none) ? Math.round(100 * t.correct / (t.correct + t.wrong + t.none)) : 0 }))
      .sort((a, b) => b.score - a.score || b.correct - a.correct);
  }
  // ----- visão enviada aos clientes (nunca revela a resposta antes do resultado) -----
  snapshot(pid, admin = false) {
    const c = this.cur, me = this.players.get(pid), showAns = c && (this.phase === 'result' || this.phase === 'finished' || (this.phase === 'paused' && this.paused.phase === 'result'));
    const s = { now: this.now(), phase: this.phase, round: this.round, rounds: this.rounds, end: this.end, left: this.paused?.left, pausedPhase: this.paused?.phase,
      ranking: this.ranking(), teams: TEAMS, categories: CATEGORIES, teamCounts: TEAMS.map(t => [...this.players.values()].filter(p => p.team === t.id).length) };
    if (c && this.phase !== 'intro') s.cur = { cat: c.cat, id: c.q.id };
    if (c && (['question', 'result'].includes(this.phase) || (this.phase === 'paused' && ['question', 'result'].includes(this.paused.phase)))) {
      s.cur.text = c.q.text; s.cur.options = c.options; s.cur.total = c.deadline - c.startAt;
      if (showAns) { s.cur.correct = c.correct; s.cur.explanation = c.q.explanation; s.cur.results = c.results; }
    }
    if (c && me) {
      s.me = { id: me.id, name: me.name, team: me.team, vote: c.votes.get(me.id) ?? null, locked: !!c.official[me.team] };
      const counts = [0, 0, 0, 0]; for (const [id, v] of c.votes) if (this.players.get(id)?.team === me.team) counts[v]++;
      s.teamVotes = counts; s.official = c.official[me.team] ? { choice: c.official[me.team].choice, by: c.official[me.team].by } : null;
    } else if (me) s.me = { id: me.id, name: me.name, team: me.team };
    if (admin) {
      s.code = this.code; s.history = this.history;
      s.players = [...this.players.values()].map(p => ({ ...p, online: this.online.has(p.id), voted: c ? c.votes.has(p.id) : false }));
      if (c) s.answers = TEAMS.map(t => ({ votes: [...c.votes.keys()].filter(i => this.players.get(i)?.team === t.id).length, confirmed: !!c.official[t.id] }));
    }
    return s;
  }
}
module.exports = { Game, TEAMS };
