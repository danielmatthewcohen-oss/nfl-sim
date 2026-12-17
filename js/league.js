// League: creation from real data, calendar/phase machine, standings, playoffs, awards, history, news.
(function (N) {
  'use strict';

  N.PHASES = {
    preseason: 'Training Camp', regular: 'Regular Season', playoffs: 'Playoffs', awards: 'Season Wrap-Up',
    resign: 'Re-signing & Franchise Tags', fa: 'Free Agency', draft: 'NFL Draft', postdraft: 'Post-Draft / UDFA'
  };
  N.ROUND_NAMES = { 1: 'Wild Card', 2: 'Divisional Round', 3: 'Conference Championships', 4: 'Super Bowl' };
  N.FA_DAYS = ['Legal Tampering & Day 1', 'Day 2-3', 'Week 1', 'Week 2', 'Bargain Bin'];
  N.TRADE_DEADLINE_WEEK = 9;

  // ---------- News / transactions ----------
  N.stamp = function () {
    var L = N.L;
    var w = L.phase === 'regular' ? 'Wk ' + L.week : L.phase === 'playoffs' ? N.ROUND_NAMES[L.playoffs.round] : L.phase === 'fa' ? 'FA ' + N.FA_DAYS[Math.min(L.faDay, 4)] : N.PHASES[L.phase];
    return { season: L.season, when: w };
  };
  N.news = function (text, type, tid, extra) {
    var L = N.L, s = N.stamp();
    var item = { id: L.newsId++, season: s.season, when: s.when, text: text, type: type || 'news', tid: tid != null ? tid : null };
    if (extra) for (var k in extra) item[k] = extra[k];
    L.news.push(item);
    if (L.news.length > 4000) L.news.splice(0, L.news.length - 4000);
    return item;
  };
  N.logTx = function (o) { return N.news(o.text, o.type || 'tx', o.tid, { pid: o.pid, tx: true }); };

  // ---------- League creation ----------
  N.parseRoster = function (str) {
    return str.trim().split('\n').map(function (line) {
      line = line.trim(); if (!line || line[0] === '#') return null;
      var f = line.split('|');
      var o = { pos: f[0], name: f[1], age: +f[2], ovr: +f[3] };
      for (var i = 4; i < f.length; i++) {
        var x = f[i];
        if (x[0] === 'd') o.pick = +x.slice(1);
        else if (x[0] === 'c') { var c = x.slice(1).split('/'); o.apy = +c[0]; o.exp = +c[1]; }
        else if (x[0] === 'p') o.pot = +x.slice(1);
      }
      return o;
    }).filter(Boolean);
  };

  N.newLeague = function (opts) {
    opts = opts || {};
    var seed = opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff);
    N.L = {
      version: N.SAVE_VERSION, name: opts.name || 'My League', created: Date.now(),
      seed: seed, rng: seed, season: 2026, phase: 'preseason', week: 0, faDay: 0,
      teams: [], players: {}, nextPid: 1, caps: { 2026: N.BASE_CAP }, dead: [],
      schedule: [], playoffs: null, prevRank: {}, news: [], newsId: 1, history: [], picks: [],
      draft: null, boxes: {}, logs: {}, hof: [], records: {}, coachPool: [], settings: { injuries: true, tradeFreq: 1, lottery: true },
      lastWeekGames: []
    };
    var L = N.L;
    N.TEAMS_DATA.forEach(function (td, i) {
      L.teams.push({
        id: i, abbr: td.abbr, city: td.city, name: td.name, conf: td.conf, div: td.div, colors: td.colors,
        hc: Object.assign({ since: td.hc.since || 2026, w: 0, l: 0, t: 0, pw: 0, champs: 0, rings: (N.COACH_RINGS || {})[td.hc.name] || 0 }, td.hc),
        gm: Object.assign({ since: 2026 }, td.gm),
        owner: { patience: td.owner || 3 },
        seasons: [], strategy: 'middle', carry: {}, titles: 0
      });
      L.prevRank[i] = td.rank2025;
    });
    N.Staff.initLeague();
    // Players
    var realCount = 0;
    L.teams.forEach(function (t) {
      var list = N.parseRoster(N.ROSTERS[t.abbr] || '');
      list.forEach(function (o) {
        var p = N.newPlayer({ name: o.name, pos: o.pos, age: o.age, ovr: o.ovr, pot: o.pot || null, tid: t.id, real: true });
        realCount++;
        if (o.pick) {
          p.draft = { year: 2026, round: Math.ceil(o.pick / 32), pick: o.pick, tid: t.id };
          p.yrsPro = 0;
          if (o.pot == null) p.pot = Math.min(97, p.ovr + N.randInt(5, 14));
          N.signRookie(p, o.pick, 2026);
        } else {
          if (o.pot == null) p.pot = p.age <= 24 ? Math.min(97, p.ovr + N.randInt(2, 9)) : p.age <= 26 ? p.ovr + N.randInt(0, 3) : p.ovr;
          if (o.apy) {
            var yrs = Math.max(1, o.exp - 2026 + 1);
            p.contract = N.makeContract(o.apy, yrs, 2026, N.guarPctFor(p.ovr) * (yrs > 2 ? 0.7 : 1), 'vet');
          } else if (p.age <= 25 && p.yrsPro <= 3) {
            var exp = N.clamp(2026 + (25 - p.age), 2026, 2028);
            var guessPick = p.ovr >= 82 ? N.randInt(1, 32) : p.ovr >= 74 ? N.randInt(20, 80) : N.randInt(60, 224);
            p.contract = N.makeContract(N.rookieAPY(guessPick), exp - 2026 + 1, 2026, guessPick <= 32 ? 1 : 0.3, 'rookie');
            p.draft = { year: 2026 - p.yrsPro, round: Math.ceil(guessPick / 32), pick: guessPick, tid: t.id, est: true };
          } else {
            var mk = N.marketAPY(p.pos, p.ovr, p.age, 2026) * (0.95 + N.rand() * 0.4);
            var yl = p.age >= 32 ? N.randInt(1, 2) : N.randInt(1, 4);
            p.contract = N.makeContract(mk, yl, 2026, N.guarPctFor(p.ovr) * 0.6, 'vet');
          }
        }
        p.history.push({ season: 2026, tid: t.id });
      });
      N.fillRoster(t.id, 2026, true);
    });
    // Free agent pool
    for (var i = 0; i < 70; i++) {
      var pos = N.weighted(N.POS, function (ps) { return N.ROSTER_TARGET[ps]; });
      var fa = N.newPlayer({ name: N.randName(), pos: pos, age: N.randInt(25, 33), ovr: N.randInt(52, 71), tid: -1 });
      fa.yrsPro = Math.max(2, fa.age - 22);
    }
    // Future picks
    for (var y = 2027; y <= 2029; y++) N.createPicks(y);
    (N.PICK_TRADES || []).forEach(function (pt) {
      var o = L.teams.find(function (t) { return t.abbr === pt.orig; }), to = L.teams.find(function (t) { return t.abbr === pt.to; });
      var pk = L.picks.find(function (x) { return x.season === pt.season && x.round === pt.round && x.orig === o.id; });
      if (pk && to) pk.tid = to.id;
    });
    Object.keys(N.REAL_RECORDS || {}).forEach(function (k) { L.records[k] = Object.assign({ pid: null, tid: null }, N.REAL_RECORDS[k]); });
    L.schedule = N.makeSchedule(2026);
    L.realCount = realCount;
    N.news('Welcome to the ' + 2026 + ' NFL season. ' + realCount + ' real players across 32 teams; rosters filled to 53 with generated depth players.', 'league');
    N.preseasonSetup(true);
    return L;
  };

  N.createPicks = function (season) {
    var L = N.L;
    if (L.picks.some(function (pk) { return pk.season === season; })) return;
    for (var r = 1; r <= 7; r++) L.teams.forEach(function (t) { L.picks.push({ id: season * 1000 + r * 40 + t.id, season: season, round: r, orig: t.id, tid: t.id }); });
  };

  // Generated depth players to reach position targets.
  N.genPlayer = function (pos, tid, quality, season) {
    var age = N.randInt(22, 30);
    var ovr = N.clamp(Math.round(N.gauss(quality, 5)), 40, 75);
    var p = N.newPlayer({ name: N.randName(), pos: pos, age: age, ovr: ovr, pot: ovr + (age < 25 ? N.randInt(0, 10) : 0), tid: tid });
    p.yrsPro = Math.max(0, age - 22);
    var apy = Math.max(N.MIN_SAL(p.yrsPro) * N.capScale(season), N.marketAPY(pos, ovr, age, season) * (0.7 + N.rand() * 0.3));
    p.contract = N.makeContract(apy, N.randInt(1, 3), season, 0.05, 'vet');
    if (tid >= 0) p.history.push({ season: season, tid: tid });
    return p;
  };
  N.fillRoster = function (tid, season, initial) {
    var dc = N.depthChart(tid, true);
    N.POS.forEach(function (pos) {
      var have = dc[pos].filter(function (p) { return !p.fake; }).length;
      var want = initial ? N.ROSTER_TARGET[pos] : N.ROSTER_MIN[pos];
      for (var i = have; i < want; i++) N.genPlayer(pos, tid, (pos === 'K' || pos === 'P') ? 70 : (i < N.STARTERS[pos] ? 66 : 58), season);
    });
  };

  // ---------- Phase machine ----------
  N.advance = function (mode) {
    var L = N.L;
    switch (L.phase) {
      case 'preseason':
        L.phase = 'regular'; L.week = 1;
        N.setLines(1);
        N.news('The ' + L.season + ' regular season kicks off!', 'league');
        break;
      case 'regular':
        N.simWeek();
        if (L.week >= 18) { N.startPlayoffs(); }
        else { L.week++; N.setLines(L.week); }
        break;
      case 'playoffs':
        N.simPlayoffRound();
        break;
      case 'awards':
        N.startResign();
        break;
      case 'resign':
        N.startFreeAgency();
        break;
      case 'fa':
        N.AI.faWave(L.faDay);
        L.faDay++;
        if (L.faDay >= N.FA_DAYS.length) N.startDraft();
        break;
      case 'draft':
        N.draftAdvance(mode || 'round');
        if (L.draft.done) N.finishDraft();
        break;
      case 'postdraft':
        N.startNewSeason();
        break;
    }
    N.L.dirty = true;
  };
  N.advanceLabel = function () {
    var L = N.L;
    switch (L.phase) {
      case 'preseason': return 'Start Regular Season';
      case 'regular': return 'Sim Week ' + L.week;
      case 'playoffs': return 'Play ' + N.ROUND_NAMES[L.playoffs.round];
      case 'awards': return 'Open Re-signing Period';
      case 'resign': return 'Start Free Agency';
      case 'fa': return 'Sim FA: ' + N.FA_DAYS[L.faDay];
      case 'draft': return 'Next Round';
      case 'postdraft': return 'Start ' + (L.season) + ' Training Camp';
    }
    return 'Advance';
  };

  // ---------- Season start ----------
  N.preseasonSetup = function (initial) {
    var L = N.L;
    N.genDraftClass(L.season + 1);
    L.teams.forEach(function (t) {
      N.AI.setStrategy(t);
      N.AI.capCompliance(t, 'preseason');
      N.AI.cutDown(t);
      N.fillRoster(t.id, L.season, false);
      N.AI.fillTo53(t);
      N.AI.capCompliance(t, 'preseason');
      N.AI.fillTo53(t);
    });
    N.updateRecords();
    if (!initial) N.news(L.season + ' training camps open. Rosters cut to 53.', 'league');
  };
  N.startNewSeason = function () {
    var L = N.L;
    // progression / training camp
    var big = [];
    Object.keys(L.players).forEach(function (k) {
      var p = L.players[k];
      if (p.tid === -3 || p.tid === -2) return;
      var d = N.progressPlayer(p);
      if (p.tid >= 0 && Math.abs(d) >= 6 && p.ovr >= 70) big.push({ p: p, d: d });
      if (p.inj && p.inj.weeks > 0) p.inj.weeks = Math.max(0, p.inj.weeks - 16);
      if (p.inj && p.inj.weeks <= 0) p.inj = null;
    });
    big.sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); }).slice(0, 10).forEach(function (x) {
      N.news((x.d > 0 ? 'Camp buzz: ' + N.teamAbbr(x.p.tid) + ' ' + N.pdesc(x.p) + ' has taken a big leap (+' + x.d + ')' : 'Concern: ' + N.teamAbbr(x.p.tid) + ' ' + N.pdesc(x.p) + ' looks like he has lost a step (' + x.d + ')'), 'player', x.p.tid);
    });
    L.phase = 'preseason'; L.week = 0;
    // prune: unsigned low-level free agents and forgettable retirees
    Object.keys(L.players).forEach(function (k) {
      var p = L.players[k];
      if (p.tid === -1 && !p.real && (p.ovr < 54 || p.age >= 32)) delete L.players[k];
      else if (p.tid === -3 && !p.real && !(p.awards && p.awards.length) && L.season - p.retiredYear > 1) delete L.players[k];
    });
    // keep the generated free-agent pool to the best 160
    var genFA = Object.keys(L.players).map(function (k) { return L.players[k]; }).filter(function (p) { return p.tid === -1 && !p.real; }).sort(function (a, b) { return b.ovr - a.ovr; });
    genFA.slice(160).forEach(function (p) { delete L.players[p.id]; });
    N._rv++;
    L.schedule = N.makeSchedule(L.season);
    L.boxes = {}; L.logs = {}; L.lastWeekGames = [];
    N.createPicks(L.season + 3);
    N.preseasonSetup(false);
  };

  // ---------- Regular season ----------
  N.playGame = function (g, keepLog) {
    var L = N.L;
    var res = N.simGame(g, { log: keepLog });
    g.played = true; g.hs = res.hs; g.as = res.as; g.qs = res.qs; g.ot = res.ot;
    var seasonKey = g.type === 'reg' ? L.season : L.season + 'p';
    // accumulate stats
    for (var pid in res.box.players) {
      var line = res.box.players[pid], p = L.players[pid];
      if (!p) continue;
      var st = p.stats[seasonKey] || (p.stats[seasonKey] = { tid: p.tid });
      st.tid = p.tid;
      for (var k in line) if (typeof line[k] === 'number' && k !== 'tid' && k !== 'id') st[k] = (st[k] || 0) + line[k];
    }
    L.boxes[g.id] = { box: res.box, drives: res.drives.length, qs: res.qs };
    N.trackGameRecords(g, res);
    if (keepLog) L.logs[g.id] = res.log;
    // injuries
    if (L.settings.injuries) res.inj.forEach(function (x) {
      var p = x.p;
      p.inj = { type: x.type, weeks: x.weeks, total: x.weeks };
      if (p.ovr >= 78 || (p.pos === 'QB' && N.depthChart(p.tid, true).QB[0] === p)) {
        N.news(N.teamAbbr(p.tid) + ' ' + N.pdesc(p) + ' suffered a ' + x.type + (x.weeks >= 20 ? ' and is out for the season' : ', out ~' + x.weeks + ' week' + (x.weeks > 1 ? 's' : '')), 'injury', p.tid, { pid: p.id });
      }
      if (x.weeks >= 30 && p.ovr > 50) { p.ovr = Math.max(40, p.ovr - N.randInt(1, 4)); }
    });
    return res;
  };
  N.simWeek = function () {
    var L = N.L;
    // heal
    Object.keys(L.players).forEach(function (k) { var p = L.players[k]; if (p.inj) { p.inj.weeks--; if (p.inj.weeks <= 0) p.inj = null; } });
    L.logs = {};
    N.setLines(L.week);
    var games = L.schedule.filter(function (g) { return g.week === L.week && !g.played && g.type === 'reg'; });
    L.lastWeekGames = games.map(function (g) { return g.id; });
    games.forEach(function (g) { N.playGame(g, true); });
    N.weekHeadlines(games);
    // AI weekly business
    L.teams.forEach(function (t) { N.AI.weekly(t); });
    if (L.week <= N.TRADE_DEADLINE_WEEK) N.AI.tradeRound(L.week === N.TRADE_DEADLINE_WEEK ? 3 : 1);
    if (L.week === N.TRADE_DEADLINE_WEEK) N.news('The trade deadline has passed.', 'league');
  };
  N.weekHeadlines = function (games) {
    var L = N.L, st = N.standings();
    games.forEach(function (g) {
      var hw = g.hs > g.as, winner = hw ? g.home : g.away, loser = hw ? g.away : g.home;
      var ws = Math.max(g.hs, g.as), ls = Math.min(g.hs, g.as);
      if (g.hs === g.as) { N.news(N.teamName(g.home) + ' and ' + N.teamName(g.away) + ' battle to a ' + g.hs + '-' + g.as + ' tie', 'game', g.home, { gid: g.id }); return; }
      var rw = N.teamRatings(winner).ovr, rl = N.teamRatings(loser).ovr;
      var b = L.boxes[g.id].box;
      // big individual games
      for (var pid in b.players) {
        var s = b.players[pid], pl = L.players[pid], nm = s.name + ' (' + N.teamAbbr(s.tid) + (pl ? ', ' + pl.ovr + ' OVR' : '') + ')';
        if ((s.pa_yd || 0) >= 400 || (s.pa_td || 0) >= 5) N.news(nm + ' throws for ' + (s.pa_yd || 0) + ' yards and ' + (s.pa_td || 0) + ' TD', 'perf', s.tid, { pid: +pid, gid: g.id });
        if ((s.ru_yd || 0) >= 175) N.news(nm + ' rumbles for ' + s.ru_yd + ' rushing yards', 'perf', s.tid, { pid: +pid, gid: g.id });
        if ((s.re_yd || 0) >= 180) N.news(nm + ' goes off for ' + s.re_yd + ' receiving yards', 'perf', s.tid, { pid: +pid, gid: g.id });
        if ((s.sk || 0) >= 3) N.news(nm + ' records ' + s.sk + ' sacks', 'perf', s.tid, { pid: +pid, gid: g.id });
      }
      var tag = rl - rw >= 5 ? 'UPSET: ' : '';
      if (tag || ws - ls >= 30 || g.ot) N.news(tag + N.teamName(winner) + ' ' + (ws - ls >= 30 ? 'rout' : 'beat') + ' ' + N.teamName(loser) + ' ' + ws + '-' + ls + (g.ot ? ' in OT' : ''), 'game', winner, { gid: g.id });
    });
    void st;
  };

  // ---------- Standings ----------
  N.standings = function (season) {
    var L = N.L;
    var rec = {};
    L.teams.forEach(function (t) { rec[t.id] = { tid: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, dt: 0, cw: 0, cl: 0, ct: 0, h2h: {}, streak: '', last: [] }; });
    L.schedule.forEach(function (g) {
      if (!g.played || g.type !== 'reg') return;
      var h = rec[g.home], a = rec[g.away], th = L.teams[g.home], ta = L.teams[g.away];
      h.pf += g.hs; h.pa += g.as; a.pf += g.as; a.pa += g.hs;
      var div = th.conf === ta.conf && th.div === ta.div, conf = th.conf === ta.conf;
      var res = g.hs > g.as ? 1 : g.hs < g.as ? -1 : 0;
      [[h, res, g.away], [a, -res, g.home]].forEach(function (x) {
        var r = x[0], o = x[1];
        r.h2h[x[2]] = r.h2h[x[2]] || { w: 0, l: 0, t: 0 };
        if (o > 0) { r.w++; if (div) r.dw++; if (conf) r.cw++; r.h2h[x[2]].w++; r.last.push('W'); }
        else if (o < 0) { r.l++; if (div) r.dl++; if (conf) r.cl++; r.h2h[x[2]].l++; r.last.push('L'); }
        else { r.t++; if (div) r.dt++; if (conf) r.ct++; r.h2h[x[2]].t++; r.last.push('T'); }
      });
    });
    Object.keys(rec).forEach(function (k) {
      var r = rec[k], n = r.w + r.l + r.t;
      r.pct = n ? (r.w + r.t / 2) / n : 0;
      r.dpct = (r.dw + r.dl + r.dt) ? (r.dw + r.dt / 2) / (r.dw + r.dl + r.dt) : 0;
      r.cpct = (r.cw + r.cl + r.ct) ? (r.cw + r.ct / 2) / (r.cw + r.cl + r.ct) : 0;
      var s = r.last, c = s.length ? s[s.length - 1] : '', i = s.length - 1, cnt = 0;
      while (i >= 0 && s[i] === c) { cnt++; i--; }
      r.streak = c ? c + cnt : '-';
    });
    void season;
    return rec;
  };
  N.sortTeams = function (tids, rec) {
    return tids.slice().sort(function (a, b) {
      var A = rec[a], B = rec[b];
      if (B.pct !== A.pct) return B.pct - A.pct;
      var h = A.h2h[b];
      if (h && h.w !== h.l) return h.l - h.w;
      var ta = N.L.teams[a], tb = N.L.teams[b];
      if (ta.conf === tb.conf && ta.div === tb.div && B.dpct !== A.dpct) return B.dpct - A.dpct;
      if (B.cpct !== A.cpct) return B.cpct - A.cpct;
      return (B.pf - B.pa) - (A.pf - A.pa) || a - b;
    });
  };
  N.divisionOrder = function (conf, div, rec) {
    var ids = N.L.teams.filter(function (t) { return t.conf === conf && t.div === div; }).map(function (t) { return t.id; });
    return N.sortTeams(ids, rec);
  };
  N.seeds = function (conf, rec) {
    var winners = [], others = [];
    for (var d = 0; d < 4; d++) { var o = N.divisionOrder(conf, d, rec); winners.push(o[0]); others = others.concat(o.slice(1)); }
    winners = N.sortTeams(winners, rec);
    others = N.sortTeams(others, rec);
    return winners.concat(others.slice(0, 3));
  };

  // ---------- Playoffs ----------
  N.startPlayoffs = function () {
    var L = N.L, rec = N.standings();
    L.phase = 'playoffs';
    L.playoffs = { season: L.season, round: 1, seeds: [N.seeds(0, rec), N.seeds(1, rec)], alive: [[], []], games: [], champion: null };
    L.playoffs.alive = L.playoffs.seeds.map(function (s) { return s.slice(); });
    // record division ranks for next schedule
    L.prevRank = {};
    for (var c = 0; c < 2; c++) for (var d = 0; d < 4; d++) N.divisionOrder(c, d, rec).forEach(function (tid, i) { L.prevRank[tid] = i; });
    N.news('Playoff field set. AFC #1: ' + N.teamName(L.playoffs.seeds[0][0]) + '. NFC #1: ' + N.teamName(L.playoffs.seeds[1][0]) + '.', 'league');
  };
  N.playoffMatchups = function () {
    var P = N.L.playoffs, games = [];
    if (P.round <= 3) {
      for (var c = 0; c < 2; c++) {
        var seeds = P.seeds[c], alive = P.alive[c].slice().sort(function (a, b) { return seeds.indexOf(a) - seeds.indexOf(b); });
        if (P.round === 1) alive = alive.slice(1); // 1 seed bye
        while (alive.length >= 2) games.push({ home: alive.shift(), away: alive.pop() });
      }
    } else {
      games.push({ home: P.alive[0][0], away: P.alive[1][0], neutral: true });
    }
    return games;
  };
  N.simPlayoffRound = function () {
    var L = N.L, P = L.playoffs;
    var ms = N.playoffMatchups();
    L.logs = {};
    L.lastWeekGames = [];
    Object.keys(L.players).forEach(function (k) { var p = L.players[k]; if (p.inj) { p.inj.weeks--; if (p.inj.weeks <= 0) p.inj = null; } });
    ms.forEach(function (m, i) {
      var g = { id: L.season * 1000 + 900 + P.round * 10 + i, season: L.season, week: 18 + P.round, home: m.home, away: m.away, neutral: !!m.neutral, type: 'po', round: P.round, played: false };
      g.line = N.computeLine(g);
      N.playGame(g, true);
      L.schedule.push(g);
      L.lastWeekGames.push(g.id);
      P.games.push(g);
      var win = g.hs > g.as ? g.home : g.away, lose = win === g.home ? g.away : g.home;
      for (var c = 0; c < 2; c++) P.alive[c] = P.alive[c].filter(function (t) { return t !== lose; });
      var ws = Math.max(g.hs, g.as), ls = Math.min(g.hs, g.as);
      N.news(N.ROUND_NAMES[P.round] + ': ' + N.teamName(win) + ' defeat ' + N.teamName(lose) + ' ' + ws + '-' + ls + (g.ot ? ' (OT)' : ''), 'game', win, { gid: g.id });
      L.teams[lose].lastPlayoff = P.round;
      if (P.round === 4) {
        P.champion = win; P.runnerUp = lose; P.sbGame = g.id;
        L.teams[win].lastPlayoff = 5;
      }
    });
    if (P.round === 4) { N.endSeason(); return; }
    P.round++;
  };

  // ---------- End of season ----------
  N.endSeason = function () {
    var L = N.L, P = L.playoffs, rec = N.standings(), season = L.season;
    L.phase = 'awards';
    var champ = L.teams[P.champion];
    champ.titles++;
    champ.hc.champs++;
    var sb = L.schedule.find(function (g) { return g.id === P.sbGame; });
    N.news('🏆 The ' + N.teamName(P.champion) + ' win Super Bowl ' + N.sbNumeral(season) + ', beating the ' + N.teamName(P.runnerUp) + ' ' + Math.max(sb.hs, sb.as) + '-' + Math.min(sb.hs, sb.as) + '!', 'champ', P.champion);
    var awards = N.computeAwards(season, rec, sb);
    // team season records
    L.teams.forEach(function (t) {
      var r = rec[t.id];
      var po = t.lastPlayoff || 0;
      var inPO = P.seeds[t.conf].indexOf(t.id) >= 0;
      t.seasons.push({ season: season, w: r.w, l: r.l, t: r.t, pf: r.pf, pa: r.pa, playoff: inPO ? po : -1, seed: inPO ? P.seeds[t.conf].indexOf(t.id) + 1 : null, hc: t.hc.name });
      t.hc.w += r.w; t.hc.l += r.l; t.hc.t += r.t;
      t.lastPlayoff = 0;
    });
    L.history.push({
      season: season, champ: P.champion, runnerUp: P.runnerUp, sbScore: [Math.max(sb.hs, sb.as), Math.min(sb.hs, sb.as)],
      awards: awards, seeds: P.seeds, standings: L.teams.map(function (t) { var r = rec[t.id]; return { tid: t.id, w: r.w, l: r.l, t: r.t }; })
    });
    N.updateRecords();
    // Coaching carousel
    N.AI.coachingCarousel();
    // Draft order for next draft
    N.setDraftOrder(season + 1, rec);
  };
  N.sbNumeral = function (season) {
    var n = season - 1965;
    var map = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']], s = '';
    map.forEach(function (m) { while (n >= m[0]) { s += m[1]; n -= m[0]; } });
    return s;
  };
  N.prodScore = function (s, kind) {
    if (!s) return 0;
    if (kind === 'off') {
      return (s.pa_yd || 0) / 25 + (s.pa_td || 0) * 4 - (s.pa_int || 0) * 2.5 + (s.ru_yd || 0) / 10 + (s.ru_td || 0) * 6 + (s.re_yd || 0) / 10 + (s.re_td || 0) * 6 - (s.fum || 0) * 2;
    }
    return (s.sk || 0) * 4.5 + (s.int || 0) * 6 + (s.tk || 0) * 0.22 + (s.ff || 0) * 4 + (s.pd || 0) * 1.4 + (s.def_td || 0) * 6;
  };
  N.computeAwards = function (season, rec, sb) {
    var L = N.L, all = Object.keys(L.players).map(function (k) { return L.players[k]; }).filter(function (p) { return p.stats[season]; });
    function best(list, f) { var b = null, bv = -1e9; list.forEach(function (p) { var v = f(p); if (v > bv) { bv = v; b = p; } }); return b; }
    function wins(p) { var r = rec[p.stats[season].tid]; return r ? r.w : 0; }
    var off = all.filter(function (p) { return N.OFF[p.pos]; }), def = all.filter(function (p) { return N.DEF[p.pos]; });
    var mvp = best(off, function (p) { var s = p.stats[season]; return N.prodScore(s, 'off') * (p.pos === 'QB' ? 1 : 0.72) + wins(p) * 14 + p.ovr * 0.5; });
    var opoy = best(off, function (p) { return N.prodScore(p.stats[season], 'off') * (p.pos === 'QB' ? 0.8 : 1.1); });
    var dpoy = best(def, function (p) { return N.prodScore(p.stats[season], 'def') + p.ovr * 0.4; });
    var rook = function (p) { return p.draft && p.draft.year === season; };
    var oroy = best(off.filter(rook), function (p) { return N.prodScore(p.stats[season], 'off'); });
    var droy = best(def.filter(rook), function (p) { return N.prodScore(p.stats[season], 'def'); });
    var coy = best(L.teams, function (t) { var prev = t.seasons.length ? t.seasons[t.seasons.length - 1].w : 8.5; return rec[t.id].w * 1.5 + (rec[t.id].w - prev) * 2; });
    // SB MVP
    var sbm = null;
    if (sb && L.boxes[sb.id]) {
      var bx = L.boxes[sb.id].box, win = sb.hs > sb.as ? sb.home : sb.away, bv = -1;
      for (var pid in bx.players) { var s = bx.players[pid]; if (s.tid !== win) continue; var v = N.prodScore(s, 'off') + N.prodScore(s, 'def') * 1.3; if (v > bv) { bv = v; sbm = +pid; } }
    }
    var A = {};
    function give(key, label, p) {
      if (!p) return;
      var isTeam = p.abbr != null;
      if (isTeam) { A[key] = { name: p.hc.name, tid: p.id }; N.news(label + ': ' + p.hc.name + ' (' + p.abbr + ')', 'award', p.id); return; }
      p.awards.push({ season: season, award: label });
      A[key] = { pid: p.id, name: p.name, tid: p.tid, pos: p.pos };
      N.news(label + ': ' + N.pdesc(p) + ' (' + N.teamAbbr(p.tid) + ')', 'award', p.tid, { pid: p.id });
    }
    give('mvp', 'MVP', mvp); give('opoy', 'Offensive Player of the Year', opoy); give('dpoy', 'Defensive Player of the Year', dpoy);
    give('oroy', 'Offensive Rookie of the Year', oroy); give('droy', 'Defensive Rookie of the Year', droy);
    if (coy) give('coy', 'Coach of the Year', coy);
    if (sbm) give('sbmvp', 'Super Bowl MVP', L.players[sbm]);
    // All-Pro first team
    var ap = [];
    var slots = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, IOL: 3, EDGE: 2, DT: 2, LB: 2, CB: 2, S: 2, K: 1, P: 1 };
    Object.keys(slots).forEach(function (pos) {
      var grp = all.filter(function (p) { return p.pos === pos && (p.stats[season].gp || 0) >= 10; });
      grp.sort(function (a, b) {
        function sc(p) { var s = p.stats[season]; return p.ovr * 2 + (N.OFF[pos] ? N.prodScore(s, 'off') * 0.15 : N.DEF[pos] ? N.prodScore(s, 'def') * 0.3 : (s.fgm || 0) * 0.5 + (s.pu_yd || 0) / 400); }
        return sc(b) - sc(a);
      });
      grp.slice(0, slots[pos]).forEach(function (p) { p.awards.push({ season: season, award: 'All-Pro' }); ap.push({ pid: p.id, name: p.name, pos: pos, tid: p.tid }); });
    });
    A.allPro = ap;
    return A;
  };

  // ---------- Offseason ----------
  N.startResign = function () {
    var L = N.L;
    L.phase = 'resign';
    // Retirements announced
    var retired = [];
    Object.keys(L.players).forEach(function (k) {
      var p = L.players[k];
      if (p.tid < -1) return;
      if (N.retireCheck(p)) retired.push(p);
    });
    retired.forEach(function (p) { N.retire(p); });
    N.AI.resignPhase();
  };
  N.retire = function (p) {
    var L = N.L;
    var wasTid = p.tid;
    if (p.tid >= 0 && p.contract) {
      // retiring players' remaining guarantees are wiped (simplification) except prorated bonus => small dead money
      var later = N.sum(p.contract.years.filter(function (y) { return y.s > L.season; }), function (y) { return y.guar; });
      if (later > 1) L.dead.push({ tid: p.tid, s: L.season + 1, amt: Math.round(later * 0.4 * 100) / 100, name: p.name });
    }
    p.tid = -3; p.contract = null; p.retiredYear = L.season; p.lastTid = wasTid >= 0 ? wasTid : p.lastTid;
    var car = N.careerTotals(p);
    var hofScore = N.hofScore(p, car);
    if (p.ovr >= 72 || p.real || hofScore > 60) N.news(N.pdesc(p) + (wasTid >= 0 ? ' (' + N.teamAbbr(wasTid) + ')' : '') + ' announces his retirement after ' + (p.yrsPro + 1) + ' seasons', 'retire', wasTid, { pid: p.id });
    if (N.Staff && wasTid !== -2) N.Staff.playerToCoach(p);
    if (hofScore >= 100) {
      L.hof.push({ pid: p.id, name: p.name, pos: p.pos, year: L.season + 5, score: Math.round(hofScore) });
    }
  };
  N.careerTotals = function (p) {
    var t = {};
    Object.keys(p.stats).forEach(function (k) { if (String(k).indexOf('p') >= 0) return; var s = p.stats[k]; for (var x in s) if (x !== 'tid') t[x] = (t[x] || 0) + s[x]; });
    return t;
  };
  N.hofScore = function (p, car) {
    var aw = p.awards || [];
    var score = aw.filter(function (a) { return a.award === 'MVP'; }).length * 40 + aw.filter(function (a) { return a.award === 'All-Pro'; }).length * 14 +
      aw.filter(function (a) { return /Player of the Year/.test(a.award); }).length * 20 + aw.filter(function (a) { return a.award === 'Super Bowl MVP'; }).length * 15;
    score += (car.pa_yd || 0) / 1200 + (car.pa_td || 0) / 10 + ((car.ru_yd || 0) + (car.re_yd || 0)) / 450 + ((car.ru_td || 0) + (car.re_td || 0)) / 4 + (car.sk || 0) / 3 + (car.int || 0) * 1.2;
    // legacy bonus for real stars with careers that started before the sim
    if (p.real && p.age >= 30) score += Math.max(0, p.ovr - 80) * 3 + Math.max(0, p.yrsPro - 8) * 3;
    return score;
  };
  N.startFreeAgency = function () {
    var L = N.L;
    // New league year
    L.season++;
    L.phase = 'fa'; L.faDay = 0; L.week = 0;
    N.capFor(L.season);
    L.dead = L.dead.filter(function (d) { return d.s >= L.season - 1; });
    Object.keys(L.players).forEach(function (k) {
      var p = L.players[k];
      if (p.tid === -3) return;
      p.age++;
      if (p.tid >= -1) p.yrsPro++;
      if (p.tid >= 0 && p.contract && p.contract.exp < L.season) {
        // expiring -> free agent
        var was = p.tid;
        p.lastTid = was; p.tid = -1; p.contract = null;
      }
      if (p.tid >= 0) p.history.push({ season: L.season, tid: p.tid });
    });
    // Cap carryover (unused space, capped)
    L.teams.forEach(function (t) {
      var space = N.capSpace(t.id, L.season - 1);
      t.carry[L.season] = N.clamp(space, 0, 25);
    });
    L.teams.forEach(function (t) { N.AI.setStrategy(t); N.AI.offseasonCuts(t); });
    N.AI.setFAAsks();
    N.news('The ' + L.season + ' league year begins. Salary cap set at ' + N.money(N.capFor(L.season)) + '. Free agency is open!', 'league');
    L.teams.forEach(function (t) { N.AI.setStrategy(t); N.AI.capCompliance(t, 'fa'); });
  };

  // ---------- Single-game records (top 10 per category, kept for the life of the league) ----------
  N.GAME_REC_CATS = { pa_yd: 'Passing yards', pa_td: 'Passing TD', ru_yd: 'Rushing yards', ru_td: 'Rushing TD', re_yd: 'Receiving yards', re_rec: 'Receptions', re_td: 'Receiving TD', sk: 'Sacks', int: 'Interceptions' };
  N.trackGameRecords = function (g, res) {
    var L = N.L, R = L.gameRecs || (L.gameRecs = {});
    function push(cat, item) {
      var list = R[cat] || (R[cat] = []);
      if (list.length >= 10 && item.v <= list[list.length - 1].v) return;
      list.push(item); list.sort(function (a, b) { return b.v - a.v; }); if (list.length > 10) list.length = 10;
    }
    var base = { season: L.season, week: g.type === 'po' ? ['', 'Wild Card', 'Divisional', 'Conf. Champ.', 'Super Bowl'][g.round] : 'Wk ' + g.week, gid: g.id, po: g.type === 'po' };
    for (var pid in res.box.players) {
      var s = res.box.players[pid];
      for (var c in N.GAME_REC_CATS) if ((s[c] || 0) > 0) push(c, Object.assign({ v: s[c], pid: +pid, name: s.name, tid: s.tid, opp: s.tid === g.home ? g.away : g.home }, base));
    }
    push('team_pts', Object.assign({ v: Math.max(res.hs, res.as), tid: res.hs >= res.as ? g.home : g.away, opp: res.hs >= res.as ? g.away : g.home, score: Math.max(res.hs, res.as) + '-' + Math.min(res.hs, res.as) }, base));
    push('total_pts', Object.assign({ v: res.hs + res.as, tid: g.home, opp: g.away, score: res.as + '-' + res.hs }, base));
    push('margin', Object.assign({ v: Math.abs(res.hs - res.as), tid: res.hs >= res.as ? g.home : g.away, opp: res.hs >= res.as ? g.away : g.home, score: Math.max(res.hs, res.as) + '-' + Math.min(res.hs, res.as) }, base));
  };

  // ---------- Save migration (older leagues) ----------
  N.SAVE_VERSION = 2;
  N.migrate = function (L) {
    if ((L.version || 1) < 2) {
      // v1 bug: each game's team id was summed into the season stat line. Rebuild from team history.
      Object.keys(L.players).forEach(function (k) {
        var p = L.players[k];
        Object.keys(p.stats || {}).forEach(function (key) {
          var season = parseInt(key, 10), h = p.history || [], tid = null;
          for (var i = 0; i < h.length; i++) if (h[i].season <= season && h[i].tid >= 0) tid = h[i].tid;
          if (tid == null) tid = p.tid >= 0 ? p.tid : p.lastTid;
          if (tid != null) p.stats[key].tid = tid;
        });
      });
      if (L.settings && L.settings.lottery == null) L.settings.lottery = true;
      Object.keys(L.records || {}).forEach(function (c) {
        var r = L.records[c], p = r.pid && L.players[r.pid];
        if (p && p.stats[r.season]) r.tid = p.stats[r.season].tid;
      });
    }
    var reg = (L.schedule || []).filter(function (g) { return g.type === 'reg'; });
    if (reg.length && !reg[0].slot) { var prevL = N.L; N.L = L; N.assignSlots(reg, L.season); N.L = prevL; }
    (N.migrations || []).forEach(function (fn) { fn(L); });
    L.version = N.SAVE_VERSION;
  };

  // ---------- Records ----------
  N.updateRecords = function () {
    var L = N.L;
    var R = L.records;
    var cats = { pa_yd: 'Passing yards', pa_td: 'Passing TD', ru_yd: 'Rushing yards', ru_td: 'Rushing TD', re_yd: 'Receiving yards', re_rec: 'Receptions', re_td: 'Receiving TD', sk: 'Sacks', int: 'Interceptions' };
    Object.keys(L.players).forEach(function (k) {
      var p = L.players[k];
      Object.keys(p.stats).forEach(function (s) {
        if (String(s).indexOf('p') >= 0) return;
        var st = p.stats[s];
        Object.keys(cats).forEach(function (c) {
          var v = st[c] || 0;
          if (!R[c] || v > R[c].v) {
            if (R[c] && R[c].pid !== p.id && +s === L.season) N.news('RECORD BROKEN: ' + p.name + ' (' + N.teamAbbr(st.tid) + ', ' + p.ovr + ' OVR) sets the single-season ' + cats[c].toLowerCase() + ' record with ' + v + ' (old: ' + R[c].v + ', ' + R[c].name + ')', 'record', st.tid, { pid: p.id });
            R[c] = { v: v, pid: p.id, name: p.name, season: +s, tid: st.tid, label: cats[c] };
          }
        });
      });
    });
  };
})(this.NFL = this.NFL || {});
