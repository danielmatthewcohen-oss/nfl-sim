// Builds every auto-story prompt across one season (no API calls) and prints sizes + samples.
const fs = require('fs'), vm = require('vm');
const ctx = { console, Date, Math, JSON, Object, Array, String, Number, Error, Promise, setTimeout };
vm.createContext(ctx);
['util','data_teams','data_rosters','players','schedule','gamesim','league','draft','ai','staff','story'].forEach(f => vm.runInContext(fs.readFileSync('js/' + f + '.js', 'utf8'), ctx));
const N = ctx.NFL, S = N.Story;
S.cfg.apiKey = 'test'; S.cfg.auto = true;
N.newLeague({ seed: 11 });
let L = N.L, g = 0;
const s0 = L.season;
while (!(L.phase === 'preseason' && L.season === s0 + 1) && g++ < 300) {
  const b = { newsId: L.newsId, phase: L.phase, week: L.week, season: L.season, faDay: L.faDay, trades: (L.tradeLog || []).length, draftIdx: L.draft ? L.draft.idx : 0, round: L.playoffs ? L.playoffs.round : 0 };
  const mode = L.phase === 'draft' ? 'round' : undefined;
  N.advance(mode);
  S.afterStep(b, mode);
}
const st = L.stories;
console.log('stories:', st.length);
st.forEach(s => console.log(s.kind.padEnd(18), (s.label || '').padEnd(36), 'prompt chars', (s.prompt || '').length));
const pick = k => st.find(s => s.kind === k);
['Weekly column', 'Super Bowl', 'Draft', 'Free agency'].forEach(k => { const s = pick(k); if (s) console.log('\n===== ' + k + ' =====\n' + s.prompt.slice(0, 1800)); });
console.log('\n===== trade =====\n' + (S.tradeReaction(0) || {}).prompt);
//console.log('\n===== recap =====\n' + (S.gameRecap(L.history.length ? L.schedule.filter(x=>x.played).slice(-1)[0].id : 0) || {}).prompt);
