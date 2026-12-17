// Players: creation, contracts, salary cap, valuation, progression, depth charts, team ratings.
(function (N) {
  'use strict';

  N.capFor = function (season) {
    var L = N.L;
    if (!L.caps[season]) {
      var prev = N.capFor(season - 1);
      L.caps[season] = Math.round(prev * (1.04 + N.rand() * 0.04) * 10) / 10;
    }
    return L.caps[season];
  };
  N.capScale = function (season) { return N.capFor(season || N.L.season) / N.BASE_CAP; };

  N.newPlayer = function (o) {
    var L = N.L;
    var p = {
      id: L.nextPid++,
      name: o.name, pos: o.pos, age: o.age,
      ovr: Math.round(o.ovr), pot: Math.round(o.pot != null ? o.pot : o.ovr),
      tid: o.tid != null ? o.tid : -1,
      college: o.college || N.pick(N.COLLEGES),
      draft: o.draft || null, // {year, round, pick, tid}
      yrsPro: o.yrsPro != null ? o.yrsPro : Math.max(0, o.age - 22),
      dev: o.dev || (N.chance(0.06) ? 'star' : N.chance(0.04) ? 'bust' : 'normal'),
      real: !!o.real,
      contract: null,
      inj: null,
      stats: {},
      awards: [],
      history: [] // {season, tid}
    };
    N.wrapTid(p);
    L.players[p.id] = p;
    N._rv++;
    return p;
  };
  // tid is an accessor so a roster index can be invalidated whenever any player changes teams.
  N._rv = 1;
  N.wrapTid = function (p) {
    var v = p.tid;
    delete p.tid;
    Object.defineProperty(p, '_t', { value: v, writable: true, enumerable: false, configurable: true });
    Object.defineProperty(p, 'tid', {
      get: function () { return this._t; },
      set: function (x) { if (this._t !== x) { this._t = x; N._rv++; } },
      enumerable: true, configurable: true
    });
  };
  N.afterLoad = function (L) {
    for (var k in L.players) N.wrapTid(L.players[k]);
    N._rv++;
    if (N.migrate) N.migrate(L);
  };

  // ---------- Contracts & cap ----------
  // contract = {years:[{s, cap, guar}], type, signed, apy, exp}
  N.makeContract = function (apy, nYears, startSeason, guarPct, type) {
    var years = [], totalGuar = apy * nYears * guarPct, i;
    for (i = 0; i < nYears; i++) {
      var esc = nYears === 1 ? 1 : 0.86 + 0.28 * (i / (nYears - 1));
      years.push({ s: startSeason + i, cap: Math.round(apy * esc * 100) / 100, guar: 0 });
    }
    for (i = 0; i < nYears && totalGuar > 0.001; i++) {
      var g = Math.min(years[i].cap, totalGuar);
      years[i].guar = Math.round(g * 100) / 100;
      totalGuar -= g;
    }
    return { years: years, type: type || 'vet', signed: startSeason, apy: Math.round(apy * 100) / 100, exp: startSeason + nYears - 1 };
  };
  N.capHit = function (p, season) {
    if (!p.contract) return 0;
    for (var i = 0; i < p.contract.years.length; i++) if (p.contract.years[i].s === season) return p.contract.years[i].cap;
    return 0;
  };
  N.yearsLeft = function (p, season) {
    if (!p.contract) return 0;
    return Math.max(0, p.contract.exp - (season != null ? season : N.L.season) + 1);
  };
  N.deadFor = function (tid, season) {
    return N.sum(N.L.dead.filter(function (d) { return d.tid === tid && d.s === season; }), function (d) { return d.amt; });
  };
  N.teamPlayers = function (tid) {
    if (!N._idx || N._idxRv !== N._rv || N._idxL !== N.L) {
      var idx = {}, P = N.L.players;
      for (var k in P) { var t = P[k].tid; (idx[t] || (idx[t] = [])).push(P[k]); }
      N._idx = idx; N._idxRv = N._rv; N._idxL = N.L;
    }
    return (N._idx[tid] || []).slice();
  };
  N.payroll = function (tid, season) {
    season = season || N.L.season;
    return N.sum(N.teamPlayers(tid), function (p) { return N.capHit(p, season); }) + N.deadFor(tid, season);
  };
  N.capSpace = function (tid, season) {
    season = season || N.L.season;
    var t = N.L.teams[tid];
    return N.capFor(season) + (t.carry && t.carry[season] || 0) - N.payroll(tid, season);
  };
  N.deadIfCut = function (p, season, postJune1) {
    season = season || N.L.season;
    var cur = 0, later = 0;
    if (!p.contract) return { cur: 0, later: 0 };
    p.contract.years.forEach(function (y) {
      if (y.s === season) cur += y.guar; else if (y.s > season) later += y.guar;
    });
    if (postJune1) return { cur: cur, later: later };
    return { cur: cur + later, later: 0 };
  };
  N.releasePlayer = function (p, reason, postJune1) {
    var L = N.L, season = L.season, tid = p.tid;
    if (tid < 0) return;
    var d = N.deadIfCut(p, season, postJune1);
    if (d.cur > 0.01) L.dead.push({ tid: tid, s: season, amt: Math.round(d.cur * 100) / 100, name: p.name });
    if (d.later > 0.01) L.dead.push({ tid: tid, s: season + 1, amt: Math.round(d.later * 100) / 100, name: p.name });
    p.tid = -1;
    p.contract = null;
    p.faAsk = null;
    p.lastTid = tid;
    N.logTx({ type: 'release', tid: tid, pid: p.id, text: N.teamName(tid) + ' released ' + N.pdesc(p) + (reason ? ' (' + reason + ')' : '') + (d.cur + d.later > 1 ? ' — ' + N.money(d.cur + d.later) + ' dead cap' : '') });
  };
  // Convert base salary to prorated bonus to free cap this season.
  N.restructure = function (p) {
    var L = N.L, season = L.season, c = p.contract;
    if (!c) return 0;
    var rem = c.years.filter(function (y) { return y.s >= season; });
    if (rem.length < 2) return 0;
    var cur = rem[0], minS = N.MIN_SAL(p.yrsPro);
    var X = Math.max(0, (cur.cap - minS) * 0.75);
    if (X < 2) return 0;
    var k = Math.min(5, rem.length), per = X / k;
    cur.cap = Math.round((cur.cap - X + per) * 100) / 100;
    cur.guar = Math.round(Math.min(cur.cap, Math.max(0, cur.guar - X) + per) * 100) / 100;
    for (var i = 1; i < k; i++) {
      rem[i].cap = Math.round((rem[i].cap + per) * 100) / 100;
      rem[i].guar = Math.round((rem[i].guar + per) * 100) / 100;
    }
    var saved = X - per;
    N.logTx({ type: 'restructure', tid: p.tid, pid: p.id, text: N.teamName(p.tid) + ' restructured ' + N.pdesc(p) + "'s contract, clearing " + N.money(saved) + ' in cap space' });
    return saved;
  };

  // Market value APY for a player ($M, current cap dollars).
  N.marketAPY = function (pos, ovr, age, season) {
    var f = Math.pow(N.clamp((ovr - 48) / 51, 0, 1), 1.8);
    var apy = N.POS_TOP[pos] * f;
    var peakEnd = pos === 'QB' ? 34 : pos === 'RB' ? 27 : (pos === 'K' || pos === 'P') ? 36 : 29;
    if (age > peakEnd) apy *= Math.max(0.35, 1 - 0.09 * (age - peakEnd));
    apy *= N.capScale(season);
    return Math.max(N.MIN_SAL(3) * N.capScale(season), apy);
  };
  N.contractLength = function (age, ovr) {
    if (ovr < 62) return 1;
    if (ovr < 70) return N.randInt(1, 2);
    if (ovr < 76) return N.randInt(1, age <= 27 ? 3 : 2);
    if (age <= 26) return N.randInt(3, 5);
    if (age <= 29) return N.randInt(2, 4);
    if (age <= 31) return N.randInt(1, 3);
    return N.randInt(1, 2);
  };
  N.guarPctFor = function (ovr) { return ovr >= 88 ? 0.6 : ovr >= 80 ? 0.45 : ovr >= 72 ? 0.3 : ovr >= 65 ? 0.15 : 0.05; };

  // Rookie scale by overall pick (APY $M, 2026 dollars, 4 years).
  N.rookieAPY = function (pick) {
    var v;
    if (pick <= 32) v = 11.3 * Math.exp(-0.038 * (pick - 1)) ;
    else if (pick <= 64) v = 2.6 - (pick - 33) * 0.025;
    else if (pick <= 100) v = 1.55 - (pick - 65) * 0.008;
    else v = 1.12;
    return Math.max(1.0, v) * N.capScale();
  };
  N.signRookie = function (p, pick, season) {
    var apy = N.rookieAPY(pick);
    var guar = pick <= 32 ? 1 : pick <= 64 ? 0.55 : pick <= 100 ? 0.25 : 0.08;
    p.contract = N.makeContract(apy, 4, season, guar, 'rookie');
    p.contract.option = pick <= 32; // fifth-year option eligible
  };

  // ---------- Descriptions ----------
  N.teamName = function (tid) { var t = N.L.teams[tid]; return t ? t.city + ' ' + t.name : 'Free agency'; };
  N.teamAbbr = function (tid) { var t = N.L.teams[tid]; return t ? t.abbr : 'FA'; };
  N.pdesc = function (p) { return p.pos + ' ' + p.name + (p.tid === -2 ? '' : ' (' + p.ovr + ' OVR)'); };

  // ---------- Valuation ----------
  N.effOvr = function (p) {
    var gap = Math.max(0, p.pot - p.ovr);
    var f = p.age <= 22 ? 0.6 : p.age <= 23 ? 0.5 : p.age <= 24 ? 0.4 : p.age <= 25 ? 0.25 : p.age <= 26 ? 0.1 : 0;
    return p.ovr + gap * f;
  };
  // Value in draft-pick points (pick #1 = 3000).
  N.pickPoints = function (pick) {
    return 1000 * Math.exp(-0.023 * (pick - 1)) + 2000 * Math.exp(-0.18 * (pick - 1));
  };
  N.playerTradeValue = function (p, season, rebuilding) {
    season = season || N.L.season;
    var eo = N.effOvr(p);
    var base = 2600 * Math.pow(N.clamp((eo - 60) / 39, 0, 1.2), 2.6);
    var pm = { QB: 2.0, RB: 0.55, WR: 1.0, TE: 0.65, OT: 0.95, IOL: 0.7, EDGE: 1.15, DT: 0.85, LB: 0.55, CB: 0.95, S: 0.6, K: 0.1, P: 0.05 }[p.pos];
    base *= pm;
    var peak = p.pos === 'QB' ? 32 : p.pos === 'RB' ? 26 : 28;
    if (p.age > peak) base *= Math.pow(rebuilding ? 0.75 : 0.86, p.age - peak);
    if (rebuilding && p.age <= 25) base *= 1.15;
    // contract surplus
    if (p.contract) {
      var yl = N.yearsLeft(p, season);
      var mkt = N.marketAPY(p.pos, p.ovr, p.age, season);
      var hit = N.capHit(p, season);
      var surplus = (mkt - hit) * Math.min(yl, 3);
      base += N.clamp(surplus * 10, -base * 0.8, base * 0.6);
      if (yl <= 1 && rebuilding) base *= 0.7;
    }
    if (p.inj && p.inj.weeks > 6) base *= 0.6;
    return Math.max(0, base);
  };

  // ---------- Progression ----------
  N.progressPlayer = function (p) {
    var a = p.age, d;
    var late = p.pos === 'QB' || p.pos === 'K' || p.pos === 'P' ? 3 : p.pos === 'RB' ? -2 : p.pos === 'OT' || p.pos === 'IOL' ? 1 : 0;
    var ae = a <= 26 ? a : Math.max(26, a - late);
    if (ae <= 22) d = N.gauss(3.2, 2.8);
    else if (ae <= 24) d = N.gauss(2.1, 2.6);
    else if (ae <= 26) d = N.gauss(0.8, 2.4);
    else if (ae <= 28) d = N.gauss(-0.3, 2.2);
    else if (ae <= 30) d = N.gauss(-1.5, 2.3);
    else if (ae <= 32) d = N.gauss(-3.2, 2.5);
    else if (ae <= 34) d = N.gauss(-4.6, 2.8);
    else d = N.gauss(-6.5, 3);
    if (p.pos === 'K' || p.pos === 'P') d = N.gauss(ae >= 33 ? -1.5 : 0, 2);
    // Pull young players toward potential
    else if (ae <= 25 && p.pot > p.ovr) d += (p.pot - p.ovr) * 0.1;
    if (p.dev === 'star') d += 1.5;
    if (p.dev === 'bust') d -= 2;
    if (d > 0) d *= p.ovr >= 92 ? 0.45 : p.ovr >= 87 ? 0.65 : p.ovr >= 82 ? 0.85 : 1;
    var old = p.ovr;
    p.ovr = Math.round(N.clamp(p.ovr + d, 30, 99));
    // Potential converges with age
    if (ae >= 27) p.pot = p.ovr;
    else p.pot = Math.round(N.clamp(Math.max(p.ovr, p.pot + N.gauss(0, 2.5) - (d < 0 ? 2 : 0)), p.ovr, 99));
    return p.ovr - old;
  };
  N.retireCheck = function (p) {
    var a = p.age, pr;
    var maxA = p.pos === 'QB' ? 38 : p.pos === 'K' || p.pos === 'P' ? 40 : p.pos === 'RB' ? 31 : 34;
    if (a < 29) pr = p.tid < 0 && p.ovr < 50 && a > 25 ? 0.35 : 0.005;
    else if (a < maxA - 2) pr = 0.04 + (p.ovr < 65 ? 0.15 : 0) + (p.tid < 0 ? 0.25 : 0);
    else if (a < maxA) pr = 0.2 + (p.ovr < 70 ? 0.25 : 0) + (p.tid < 0 ? 0.3 : 0);
    else pr = 0.55 + (a - maxA) * 0.12 - (p.ovr >= 85 ? 0.25 : 0);
    if (p.ovr >= 88 && a < maxA) pr *= 0.3;
    return N.chance(N.clamp(pr, 0, 0.97));
  };

  // ---------- Depth chart & team ratings ----------
  N.isAvailable = function (p) { return !p.inj || p.inj.weeks <= 0; };
  N.depthChart = function (tid, includeInjured) {
    var dc = {};
    N.POS.forEach(function (pos) { dc[pos] = []; });
    N.teamPlayers(tid).forEach(function (p) {
      if (includeInjured || N.isAvailable(p)) dc[p.pos].push(p);
    });
    N.POS.forEach(function (pos) { dc[pos].sort(function (a, b) { return b.ovr - a.ovr; }); });
    // Fill holes: borrow from adjacent positions if a group is short.
    var borrow = { OT: 'IOL', IOL: 'OT', EDGE: 'DT', DT: 'EDGE', LB: 'S', S: 'CB', CB: 'S', WR: 'TE', TE: 'WR', RB: 'WR', QB: 'WR', K: 'P', P: 'K' };
    N.POS.forEach(function (pos) {
      var need = N.STARTERS[pos];
      if (dc[pos].length < need) {
        var src = dc[borrow[pos]].slice(N.STARTERS[borrow[pos]]);
        while (dc[pos].length < need && src.length) dc[pos].push({ fake: true, id: src[0].id, name: src[0].name, pos: pos, ovr: src.shift().ovr - 12 });
        while (dc[pos].length < need) dc[pos].push({ fake: true, id: -1, name: 'Replacement', pos: pos, ovr: 40 });
      }
    });
    return dc;
  };
  function top(arr, n) { var s = arr.slice(0, n); while (s.length < n) s.push({ ovr: 40 }); return s; }
  N.teamRatings = function (tid) {
    var dc = N.depthChart(tid);
    var t = N.L.teams[tid];
    var qb = top(dc.QB, 1)[0].ovr;
    var wr = top(dc.WR, 3), te = top(dc.TE, 1)[0].ovr, rb = top(dc.RB, 1)[0].ovr;
    var rec = wr[0].ovr * 0.36 + wr[1].ovr * 0.28 + wr[2].ovr * 0.18 + te * 0.18;
    var ol = N.avg(top(dc.OT, 2).concat(top(dc.IOL, 3)), function (p) { return p.ovr; });
    var edge = N.avg(top(dc.EDGE, 2), function (p) { return p.ovr; });
    var dt = N.avg(top(dc.DT, 2), function (p) { return p.ovr; });
    var lb = N.avg(top(dc.LB, 2), function (p) { return p.ovr; });
    var cb = N.avg(top(dc.CB, 3), function (p) { return p.ovr; });
    var s = N.avg(top(dc.S, 2), function (p) { return p.ovr; });
    var sch = N.Staff ? N.Staff.scheme(t) : (t.hc || { off: 70, def: 70 });
    var co = (sch.off - 70) * 0.12, cd = (sch.def - 70) * 0.12;
    var r = {
      qb: qb, rec: rec, ol: ol, rb: rb, edge: edge, dt: dt, lb: lb, cb: cb, s: s,
      passOff: qb * 0.5 + rec * 0.28 + ol * 0.22 + co,
      runOff: rb * 0.38 + ol * 0.47 + te * 0.07 + qb * 0.08 + co,
      passRush: edge * 0.62 + dt * 0.38 + cd,
      cover: cb * 0.55 + s * 0.3 + lb * 0.15 + cd,
      runDef: dt * 0.38 + lb * 0.3 + edge * 0.17 + s * 0.15 + cd,
      k: top(dc.K, 1)[0].ovr, p: top(dc.P, 1)[0].ovr
    };
    r.off = r.passOff * 0.62 + r.runOff * 0.38;
    r.def = r.passRush * 0.4 + r.cover * 0.4 + r.runDef * 0.2;
    r.ovr = Math.round((r.off * 0.55 + r.def * 0.45) * 10) / 10;
    return r;
  };
  // Positional need score for a team (higher = bigger need), considering starters' quality and depth.
  N.teamNeeds = function (tid, horizonYears) {
    var dc = N.depthChart(tid, true);
    var season = N.L.season;
    var needs = {};
    N.POS.forEach(function (pos) {
      var st = N.STARTERS[pos], grp = dc[pos].filter(function (p) { return !p.fake; });
      var tgt = N.ROSTER_TARGET[pos];
      var q = 0;
      for (var i = 0; i < st; i++) {
        var p = grp[i];
        var o = p ? p.ovr : 40;
        if (p && horizonYears) {
          if (N.yearsLeft(p, season) < horizonYears) o -= 6;
          if (p.age >= 31) o -= 4;
        }
        q += o;
      }
      q /= st;
      var depthShort = Math.max(0, tgt - grp.length);
      needs[pos] = Math.max(0, (78 - q)) * N.POS_WEIGHT[pos] + depthShort * 4;
    });
    return needs;
  };
})(this.NFL = this.NFL || {});
