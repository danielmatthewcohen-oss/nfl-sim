const fs = require('fs'), vm = require('vm'), path = require('path');
const files = ['util', 'data_teams', 'data_rosters', 'players', 'schedule', 'gamesim', 'league', 'draft', 'ai', 'staff'];
const ctx = { console, Date, Math, JSON, Object, Array, String, Number, Error }; vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx);
const N = ctx.NFL; N.newLeague({ seed: 12345 }); const L = N.L;
function rep(tag) {
  const byPos = {}; Object.values(L.players).filter(p => p.tid >= 0).forEach(p => { (byPos[p.pos] = byPos[p.pos] || []).push(p.ovr); });
  console.log(tag, Object.keys(byPos).map(k => { const a = byPos[k].sort((x, y) => y - x).slice(0, 32 * N.STARTERS[k]); return k + ' ' + (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1); }).join(' | '));
  const ovr90 = Object.values(L.players).filter(p => p.tid >= 0 && p.ovr >= 90).length;
  console.log('   players 90+:', ovr90, ' rookies by round avg ovr:', [1,2,3,4,7].map(r => { const a = Object.values(L.players).filter(p => p.draft && p.draft.year === L.season && p.draft.round === r); return r + ':' + (a.reduce((s, p) => s + p.ovr, 0) / Math.max(1, a.length)).toFixed(0); }).join(' '));
}
rep('start ');
for (let s = 0; s < +(process.argv[2] || 3); s++) { const st = L.season; let g = 0; while (!(L.phase === 'preseason' && L.season === st + 1) && g++ < 200) { if (L.phase === 'draft') N.advance('all'); else N.advance(); } rep('yr ' + L.season); }
