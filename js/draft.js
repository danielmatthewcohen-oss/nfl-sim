// Draft: order, generated prospect classes with scouting fog, AI selections, draft-day trades, UDFAs.
(function (N) {
  'use strict';

  var MIX = { QB: 14, RB: 22, WR: 34, TE: 15, OT: 26, IOL: 26, EDGE: 28, DT: 24, LB: 22, CB: 30, S: 21, K: 3, P: 3 };

  N.setDraftOrder = function (draftSeason, rec) {
    var L = N.L, P = L.playoffs;
    var inPO = {}; P.seeds.forEach(function (s) { s.forEach(function (t) { inPO[t] = 1; }); });
    var non = L.teams.filter(function (t) { return !inPO[t.id]; }).map(function (t) { return t.id; });
    non.sort(function (a, b) { return rec[a].pct - rec[b].pct || (rec[a].pf - rec[a].pa) - (rec[b].pf - rec[b].pa); });
    var po = L.teams.filter(function (t) { return inPO[t.id]; }).map(function (t) { return t.id; });
    var elim = {};
    P.games.forEach(function (g) { var lose = g.hs > g.as ? g.away : g.home; elim[lose] = g.round; });
    elim[P.champion] = 5;
    po.sort(function (a, b) { return elim[a] - elim[b] || rec[a].pct - rec[b].pct; });
    L.draftOrder = L.draftOrder || {};
    L.draftOrder[draftSeason] = non.concat(po);
  };

  // Deterministic per-team scouting noise.
  function noise(tid, pid, sd) {
    var h = N.hashStr(tid + ':' + pid + ':' + N.L.seed);
    var u1 = ((h & 0xffff) + 1) / 65537, u2 = ((h >>> 16) + 1) / 65537;
    return sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  N.prospectTrueValue = function (p) { return p.ovr * 0.45 + p.pot * 0.55; };
  N.scoutGrade = function (tid, p) {
    var t = N.L.teams[tid];
    var sd = 7 - (t.gm.scouting || 0.5) * 4;
    return N.prospectTrueValue(p) + noise(tid, p.id, sd);
  };
  N.consensusGrade = function (p) { return N.prospectTrueValue(p) + noise(99, p.id, 4); };

  N.genDraftClass = function (season) {
    var L = N.L;
    if (L.draftClassYear === season) return;
    // remove any stale prospects
    Object.keys(L.players).forEach(function (k) { if (L.players[k].tid === -2) delete L.players[k]; });
    N._rv++;
    Object.keys(MIX).forEach(function (pos) {
      for (var i = 0; i < MIX[pos]; i++) {
        // talent tail: a handful of elite prospects per class
        var r = N.rand();
        var pot = r < 0.025 ? N.randInt(85, 95) : r < 0.1 ? N.randInt(78, 87) : r < 0.3 ? N.randInt(70, 79) : N.randInt(54, 71);
        var gap = Math.max(3, Math.round(N.gauss(13, 4)));
        if (pos === 'K' || pos === 'P') { pot = N.randInt(60, 82); gap = N.randInt(3, 8); }
        var age = N.randInt(20, 22);
        var p = N.newPlayer({ name: N.randName(), pos: pos, age: age, ovr: N.clamp(pot - gap, 38, 80), pot: pot, tid: -2 });
        p.yrsPro = 0;
        p.draft = { year: season };
        p.dev = N.chance(0.08) ? 'star' : N.chance(0.08) ? 'bust' : 'normal';
      }
    });
    L.draftClassYear = season;
  };
  N.prospects = function () {
    var L = N.L, out = [];
    for (var k in L.players) if (L.players[k].tid === -2) out.push(L.players[k]);
    return out.sort(function (a, b) { return N.consensusGrade(b) - N.consensusGrade(a); });
  };

  N.startDraft = function () {
    var L = N.L, season = L.season;
    L.phase = 'draft';
    N.genDraftClass(season);
    var order = L.draftOrder && L.draftOrder[season];
    if (!order) order = L.teams.map(function (t) { return t.id; });
    var picks = [];
    for (var r = 1; r <= 7; r++) {
      order.forEach(function (orig) {
        var pk = L.picks.find(function (x) { return x.season === season && x.round === r && x.orig === orig; });
        if (pk) picks.push(pk);
      });
    }
    picks.forEach(function (pk, i) { pk.no = i + 1; });
    L.draft = { season: season, picks: picks.map(function (pk) { return pk.id; }), idx: 0, done: false, results: [] };
    N.news('The ' + season + ' NFL Draft is underway. ' + N.teamName(picks[0].tid) + ' are on the clock.', 'draft');
  };
  N.pickById = function (id) { return N.L.picks.find(function (p) { return p.id === id; }); };

  N.aiChoose = function (tid, avail) {
    var t = N.L.teams[tid];
    var needs = N.teamNeeds(tid, 2);
    var bpa = t.gm.bpa != null ? t.gm.bpa : 0.6;
    var dc = N.depthChart(tid, true);
    var best = null, bv = -1e9;
    avail.slice(0, 60).forEach(function (p) {
      var g = N.scoutGrade(tid, p);
      var posAdj = { QB: 3, EDGE: 1.5, OT: 1, CB: 0.8, WR: 0.8, DT: 0.4, IOL: -0.5, S: -0.6, LB: -0.8, TE: -0.8, RB: -1.2, K: -9, P: -10 }[p.pos];
      // QB need: don't double-dip on QBs when you have a young starter
      if (p.pos === 'QB' && dc.QB[0] && dc.QB[0].age <= 28 && dc.QB[0].ovr >= 78) posAdj -= 7;
      var v = g + posAdj + needs[p.pos] * (1 - bpa) * 0.35;
      if (v > bv) { bv = v; best = p; }
    });
    return best;
  };
  N.makePick = function () {
    var L = N.L, D = L.draft;
    if (D.idx >= D.picks.length) { D.done = true; return; }
    var pk = N.pickById(D.picks[D.idx]);
    if (pk.round <= 2 && N.AI.draftTradeCheck) N.AI.draftTradeCheck(pk, D);
    var avail = N.prospects();
    var p = N.aiChoose(pk.tid, avail);
    if (!p) { D.done = true; return; }
    p.tid = pk.tid;
    p.draft = { year: D.season, round: pk.round, pick: pk.no, tid: pk.tid };
    N.signRookie(p, pk.no, L.season);
    p.history.push({ season: L.season, tid: pk.tid });
    var cons = avail.indexOf(p) + 1;
    D.results.push({ no: pk.no, round: pk.round, tid: pk.tid, orig: pk.orig, pid: p.id, cons: cons });
    pk.used = p.id;
    if (pk.round === 1) {
      var note = cons - pk.no >= 12 ? ' (reach — consensus #' + cons + ')' : pk.no - cons >= 8 ? ' (value — consensus #' + cons + ')' : '';
      N.news('Pick ' + pk.no + ': ' + N.teamName(pk.tid) + ' select ' + N.pdesc(p) + ', ' + p.college + note, 'draft', pk.tid, { pid: p.id });
    }
    D.idx++;
    if (D.idx >= D.picks.length) D.done = true;
  };
  N.draftAdvance = function (mode) {
    var D = N.L.draft;
    if (mode === 'pick') { N.makePick(); return; }
    if (mode === 'all') { while (!D.done) N.makePick(); return; }
    var r = D.idx < D.picks.length ? N.pickById(D.picks[D.idx]).round : 8;
    while (!D.done && N.pickById(D.picks[D.idx]).round === r) N.makePick();
  };
  N.finishDraft = function () {
    var L = N.L;
    // UDFAs
    var avail = N.prospects();
    var order = N.shuffle(L.teams.map(function (t) { return t.id; }));
    for (var round = 0; round < 5; round++) {
      order.forEach(function (tid) {
        if (N.teamPlayers(tid).length >= 75) return;
        var needs = N.teamNeeds(tid, 1);
        var best = null, bv = -1e9;
        avail.slice(0, 80).forEach(function (p) { var v = N.scoutGrade(tid, p) + needs[p.pos] * 0.3; if (v > bv) { bv = v; best = p; } });
        if (!best) return;
        avail.splice(avail.indexOf(best), 1);
        best.tid = tid;
        best.draft = { year: L.season, round: 0, pick: 0, tid: tid, udfa: true };
        best.contract = N.makeContract(N.MIN_SAL(0) * N.capScale(), 3, L.season, 0.02, 'rookie');
        best.history.push({ season: L.season, tid: tid });
      });
    }
    // unsigned prospects vanish
    avail.forEach(function (p) { delete L.players[p.id]; });
    N._rv++;
    // remove used picks of this draft
    L.picks = L.picks.filter(function (pk) { return pk.season > L.season; });
    L.phase = 'postdraft';
    N.news('The ' + L.season + ' draft is complete. Undrafted free agents have signed.', 'draft');
    N.AI.faWave(5);
  };
})(this.NFL = this.NFL || {});
