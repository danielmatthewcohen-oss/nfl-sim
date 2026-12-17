// Headless test: node test/harness.js [seasons]
const fs = require('fs'), vm = require('vm'), path = require('path');
const files = ['util', 'data_teams', 'data_rosters', 'players', 'schedule', 'gamesim', 'league', 'draft', 'ai', 'staff'];
const ctx = { console, Date, Math, JSON, Object, Array, String, Number, Error };
vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const N = ctx.NFL;
const seasons = +(process.argv[2] || 1);
let t0 = Date.now();
N.newLeague({ seed: 12345 });
const L = N.L;
console.log('created in', Date.now() - t0, 'ms; players', Object.keys(L.players).length);
function capReport() {
  const sp = L.teams.map(t => N.capSpace(t.id));
  console.log('  cap space min/avg/max', Math.min(...sp).toFixed(1), (sp.reduce((a, b) => a + b) / 32).toFixed(1), Math.max(...sp).toFixed(1),
    ' roster sizes', Math.min(...L.teams.map(t => N.teamPlayers(t.id).length)), '-', Math.max(...L.teams.map(t => N.teamPlayers(t.id).length)));
}
capReport();
const pr = N.AI.powerRank().slice(0, 5).map(x => L.teams[x.tid].abbr + ' ' + x.r.ovr.toFixed(1));
console.log('top teams', pr.join(', '));
for (let s = 0; s < seasons; s++) {
  t0 = Date.now();
  const startSeason = L.season;
  let guard = 0;
  while (!(L.phase === 'preseason' && L.season === startSeason + 1) && guard++ < 200) {
    if (L.phase === 'draft') N.advance('all'); else N.advance();
  }
  const reg = L.history[L.history.length - 1];
  // stats sanity
  const games = Object.values(L.boxes);
  console.log(`\n=== ${startSeason} done in ${Date.now() - t0}ms. Champ: ${L.teams[reg.champ].abbr} over ${L.teams[reg.runnerUp].abbr} ${reg.sbScore.join('-')}`);
  const sd = reg.standings.slice().sort((a, b) => b.w - a.w);
  console.log('  best/worst', sd.slice(0, 3).map(x => L.teams[x.tid].abbr + ' ' + x.w + '-' + x.l).join(', '), '|', sd.slice(-3).map(x => L.teams[x.tid].abbr + ' ' + x.w + '-' + x.l).join(', '));
  const tot = {}; Object.values(L.players).forEach(p => { const st = p.stats[startSeason]; if (st) for (const k in st) if (k !== 'tid') tot[k] = (tot[k] || 0) + st[k]; });
  const tg = 32 * 17; const pg = k => ((tot[k] || 0) / tg).toFixed(2);
  const ptsTot = L.schedule.filter(g => g.type === 'reg' && g.played).reduce((a, g) => a + g.hs + g.as, 0) / tg;
  console.log(`  per team-game: pts ${ptsTot.toFixed(1)} cmp ${pg('pa_cmp')}/${pg('pa_att')} passYd ${pg('pa_yd')} passTD ${pg('pa_td')} INT ${pg('pa_int')} sacks ${pg('sk_taken')} rushAtt ${pg('ru_att')} rushYd ${pg('ru_yd')} rushTD ${pg('ru_td')} FG ${pg('fgm')}/${pg('fga')} punts ${pg('pu')}`);
  const all = Object.values(L.players).filter(p => p.stats[startSeason]);
  const lead = (k) => { const b = all.slice().sort((a, c) => (c.stats[startSeason][k] || 0) - (a.stats[startSeason][k] || 0))[0]; return `${b.name} ${b.stats[startSeason][k]}`; };
  console.log('  leaders: passYd', lead('pa_yd'), '| passTD', lead('pa_td'), '| rushYd', lead('ru_yd'), '| recYd', lead('re_yd'), '| sacks', lead('sk'), '| INT', lead('int'));
  const aw = reg.awards; console.log('  MVP', aw.mvp && aw.mvp.name, '| DPOY', aw.dpoy && aw.dpoy.name, '| OROY', aw.oroy && aw.oroy.name);
  const kinds = {}; L.news.filter(x => x.season >= startSeason).forEach(x => kinds[x.type] = (kinds[x.type] || 0) + 1);
  console.log('  news counts', JSON.stringify(kinds));
  capReport();
  console.log('  players in db', Object.keys(L.players).length, ' save size ~', (JSON.stringify(L).length / 1e6).toFixed(2), 'MB');
}
const trades = L.news.filter(x => x.type === 'trade').slice(-8).map(x => '  ' + x.text);
console.log('\nsample trades:\n' + trades.join('\n'));
console.log('\nsample signings:\n' + L.news.filter(x => x.type === 'sign').slice(0, 6).map(x => '  ' + x.text).join('\n'));
// rating drift
const byPos = {}; Object.values(L.players).filter(p => p.tid >= 0).forEach(p => { (byPos[p.pos] = byPos[p.pos] || []).push(p.ovr); });
console.log('\navg top-starter OVR by pos:', Object.keys(byPos).map(k => { const a = byPos[k].sort((x, y) => y - x).slice(0, 32 * N.STARTERS[k]); return k + ' ' + (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1); }).join(' | '));
