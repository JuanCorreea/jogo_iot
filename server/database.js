// Persistência do histórico de partidas em SQLite (módulo nativo node:sqlite, Node >= 22.5)
const path = require('node:path'); const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
fs.mkdirSync(path.join(__dirname, '..', 'data'), { recursive: true });
const db = new DatabaseSync(path.join(__dirname, '..', 'data', 'iot-challenge.db'));
db.exec(`CREATE TABLE IF NOT EXISTS games(id INTEGER PRIMARY KEY AUTOINCREMENT, finished_at TEXT, rounds INTEGER, players INTEGER, champion TEXT, ranking TEXT, rounds_detail TEXT)`);
module.exports = {
  saveGame(g, teams) {
    const rk = g.ranking();
    db.prepare('INSERT INTO games(finished_at,rounds,players,champion,ranking,rounds_detail) VALUES(?,?,?,?,?,?)')
      .run(new Date().toISOString(), g.round, g.players.size, teams[rk[0].team].name, JSON.stringify(rk), JSON.stringify(g.history));
  },
  listGames() { return db.prepare('SELECT id,finished_at,rounds,players,champion,ranking FROM games ORDER BY id DESC LIMIT 50').all().map(r => ({ ...r, ranking: JSON.parse(r.ranking) })); },
};
