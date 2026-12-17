const fs = require('fs'), vm = require('vm'), path = require('path');
const files = ['util', 'data_teams', 'data_rosters', 'players', 'schedule', 'gamesim', 'league', 'draft', 'ai', 'staff'];
const ctx = { console, Date, Math, JSON, Object, Array, String, Number, Error }; vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx);
const N = ctx.NFL; N.newLeague({ seed: 7 });
let pts = 0, n = 0, drives = 0, td = 0, lines = { first: 0, third: 0, thirdConv: 0, punt: 0, fg: 0, to: 0, plays: 0 };
const G = 300;
for (let i = 0; i < G; i++) {
  const g = { id: i, home: i % 32, away: (i * 7 + 3) % 32, type: 'reg' }; if (g.home === g.away) g.away = (g.away + 1) % 32;
  const r = N.simGame(g, { log: true });
  pts += r.hs + r.as; n += 2; drives += r.drives.length;
  r.box.team.forEach(t => { td += t.td; lines.plays += t.plays; lines.to += t.to; lines.first += t.fd; });
  r.log.forEach(l => { if (/punts/.test(l)) lines.punt++; if (/field goal/.test(l)) lines.fg++; });
}
console.log('pts/team', (pts / n).toFixed(1), 'drives/team', (drives / n).toFixed(1), 'TD/team', (td / n).toFixed(2), 'punts', (lines.punt / n).toFixed(2), 'FGatt', (lines.fg / n).toFixed(2), 'TO', (lines.to / n).toFixed(2), 'plays', (lines.plays / n).toFixed(1), '1st downs', (lines.first / n).toFixed(1));
const r = N.simGame({ id: 1, home: 0, away: 2, type: 'reg' }, { log: true });
console.log(r.log.slice(0, 40).join('\n'));
