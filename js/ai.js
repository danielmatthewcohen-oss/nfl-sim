// AI front offices: strategy, cap management, roster cuts, re-signing, franchise tags, free agency,
// trades (in-season, offseason, draft day) and the coaching carousel. Each GM has a personality.
(function (N) {
  'use strict';
  var AI = N.AI = {};

  function teamRankList() {
    return N.L.teams.map(function (t) { return { tid: t.id, ovr: N.teamRatings(t.id).ovr }; }).sort(function (a, b) { return b.ovr - a.ovr; });
  }
  AI.powerRank = function () {
    var L = N.L, key = L.season + L.phase + L.week + ':' + L.faDay + ':' + L.newsId + ':' + (L.draft ? L.draft.idx : 0);
    if (AI._pr && AI._pr.key === key && AI._pr.L === L) return AI._pr.val;
    var val = powerRankRaw();
    AI._pr = { key: key, val: val, L: L };
    return val;
  };
  function powerRankRaw() {
    var rec = N.L.phase === 'regular' || N.L.phase === 'playoffs' ? N.standings() : null;
    return N.L.teams.map(function (t) {
      var r = N.teamRatings(t.id);
      var score = r.ovr;
      if (rec) { var x = rec[t.id], n = x.w + x.l + x.t; if (n) score += ((x.w + x.t / 2) / n - 0.5) * 12 * Math.min(1, n / 8) + (x.pf - x.pa) / Math.max(n, 1) * 0.15; }
      return { tid: t.id, score: score, r: r };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  // ---------- Strategy ----------
  AI.setStrategy = function (t) {
    var L = N.L;
    var ranks = teamRankList();
    var rank = ranks.findIndex(function (x) { return x.tid === t.id; }) + 1;
    var qb = N.depthChart(t.id, true).QB[0];
    var old = t.strategy;
    if (L.phase === 'regular' && L.week >= 6) {
      var rec = N.standings()[t.id], gp = rec.w + rec.l + rec.t;
      var pct = gp ? rec.w / gp : 0.5;
      if (pct <= 0.3) t.strategy = 'rebuild';
      else if (pct >= 0.6 || rank <= 8) t.strategy = 'contend';
      else t.strategy = 'middle';
    } else {
      if (rank <= 9 || (rank <= 15 && qb && qb.ovr >= 86)) t.strategy = 'contend';
      else if (rank >= 25 || (rank >= 19 && (!qb || qb.ovr < 74 || qb.age >= 35))) t.strategy = 'rebuild';
      else t.strategy = 'middle';
    }
    if (old && old !== t.strategy && L.phase === 'regular') {
      N.news(t.city + ' ' + t.name + ' GM ' + t.gm.name + (t.strategy === 'rebuild' ? ' is reportedly open to selling veterans' : t.strategy === 'contend' ? ' is looking to buy before the deadline' : ' is holding steady'), 'front', t.id);
    }
  };

  // ---------- Cap compliance ----------
  AI.capCompliance = function (t, when) {
    var L = N.L, season = L.season, guard = 0;
    var target = when === 'fa' ? (t.strategy === 'contend' ? 8 : 20) * N.capScale() : 1;
    var restructures = 0, maxR = when === 'fa' ? 3 : 6;
    while (N.capSpace(t.id, season) < target && guard++ < 40) {
      var players = N.teamPlayers(t.id);
      // 1. restructure a big contract
      if (restructures < maxR && (t.gm.restructure || 0.6) > 0.3) {
        var cand = players.filter(function (p) { return p.ovr >= 78 && p.age <= 31 && N.yearsLeft(p, season) >= 2 && N.capHit(p, season) > 8; })
          .sort(function (a, b) { return N.capHit(b, season) - N.capHit(a, season); });
        if (cand.length) { if (N.restructure(cand[0]) > 0) { restructures++; continue; } }
      }
      // 2. cap casualty: best savings relative to value
      var cuts = players.map(function (p) {
        var hit = N.capHit(p, season), dead = N.deadIfCut(p, season).cur;
        return { p: p, save: hit - dead, val: N.playerTradeValue(p, season) + p.ovr * 3 };
      }).filter(function (x) { return x.save > 1.5 && (when !== 'fa' || x.p.ovr < 80 || x.p.age >= 31); })
        .sort(function (a, b) { return (b.save / (b.val + 50)) - (a.save / (a.val + 50)); });
      if (!cuts.length && when !== 'fa') {
        var qb1 = N.depthChart(t.id, true).QB[0];
        var over = -N.capSpace(t.id, season);
        cuts = players.map(function (p) { var hit = N.capHit(p, season), dead = N.deadIfCut(p, season).cur; return { p: p, save: hit - dead, val: N.playerTradeValue(p, season) + p.ovr * 3 }; })
          .filter(function (x) { return x.save > 0.5 && x.p !== qb1 && !(x.p.ovr >= 82 && x.p.age <= 32); })
          // smallest-value player whose savings cover the overage; else lowest value per dollar saved
          .sort(function (a, b) { var ac = a.save >= over ? 0 : 1, bc = b.save >= over ? 0 : 1; return ac - bc || (a.val / a.save) - (b.val / b.save); });
      }
      if (!cuts.length) break;
      if (when === 'fa' && N.capSpace(t.id, season) > 0 && cuts[0].save / (cuts[0].val + 50) < 0.02) break;
      N.releasePlayer(cuts[0].p, 'cap casualty');
    }
  };

  // ---------- Roster cuts to 53 ----------
  function keepValue(p, season) {
    var v = p.ovr + (p.age <= 24 ? (p.pot - p.ovr) * 0.5 : 0) - Math.max(0, p.age - 30) * 1.5;
    var dead = N.deadIfCut(p, season).cur;
    v += Math.min(20, dead * 2.5); // sunk cost: hard to cut guaranteed money
    if (p.draft && p.draft.year === season && p.draft.round && p.draft.round <= 3) v += 10;
    return v;
  }
  AI.activeRoster = function (tid) { return N.teamPlayers(tid).filter(function (p) { return !(p.inj && p.inj.weeks >= 4); }); };
  AI.cutDown = function (t, limit) {
    limit = limit || N.ROSTER_MAX;
    var season = N.L.season;
    var guard = 0;
    while (AI.activeRoster(t.id).length > limit && guard++ < 80) {
      var roster = AI.activeRoster(t.id);
      var counts = {}; roster.forEach(function (p) { counts[p.pos] = (counts[p.pos] || 0) + 1; });
      var cands = roster.filter(function (p) { return counts[p.pos] > N.ROSTER_MIN[p.pos]; })
        .sort(function (a, b) {
          // positions over target are cut first
          var oa = counts[a.pos] > N.ROSTER_TARGET[a.pos] ? -8 : 0, ob = counts[b.pos] > N.ROSTER_TARGET[b.pos] ? -8 : 0;
          return (keepValue(a, season) + oa) - (keepValue(b, season) + ob);
        });
      if (!cands.length) break;
      var p = cands[0];
      var quiet = p.ovr < 68;
      if (quiet) { N.releaseQuiet(p); } else N.releasePlayer(p, 'roster cut');
    }
  };
  N.releaseQuiet = function (p) {
    var L = N.L, d = N.deadIfCut(p, L.season);
    if (d.cur > 0.01) L.dead.push({ tid: p.tid, s: L.season, amt: Math.round(d.cur * 100) / 100, name: p.name });
    p.lastTid = p.tid; p.tid = -1; p.contract = null;
  };

  // ---------- Weekly in-season management ----------
  AI.fillTo53 = function (t) {
    var L = N.L, guard = 0;
    while (AI.activeRoster(t.id).length < N.ROSTER_MAX && guard++ < 30) {
      var needs = N.teamNeeds(t.id, 0);
      var pos = N.POS.filter(function (p) { return p !== 'K' && p !== 'P'; }).sort(function (a, b) { return needs[b] - needs[a]; })[0];
      var fas = AI.freeAgents().filter(function (p) { return p.pos === pos && !(p.inj && p.inj.weeks > 0); }).sort(function (a, b) { return b.ovr - a.ovr; });
      if (fas.length && fas[0].ovr >= 52) AI.sign(fas[0], t.id, N.MIN_SAL(fas[0].yrsPro) * N.capScale(), 1, 0.05, false);
      else N.genPlayer(pos, t.id, 56, L.season);
    }
  };
  AI.weekly = function (t) {
    var L = N.L;
    if (L.week === 6 || L.week === 9) AI.setStrategy(t);
    var dc = N.depthChart(t.id);
    N.POS.forEach(function (pos) {
      var healthy = dc[pos].filter(function (p) { return !p.fake; }).length;
      var need = pos === 'QB' ? 2 : N.STARTERS[pos] + (pos === 'K' || pos === 'P' ? 0 : 1);
      if (healthy < need) AI.signReplacement(t, pos);
    });
    if (AI.activeRoster(t.id).length > N.ROSTER_MAX) AI.cutDown(t);
  };
  AI.signReplacement = function (t, pos) {
    var L = N.L;
    var fas = AI.freeAgents().filter(function (p) { return p.pos === pos && !(p.inj && p.inj.weeks > 0); }).sort(function (a, b) { return b.ovr - a.ovr; });
    if (!fas.length) { N.genPlayer(pos, t.id, 55, L.season); return; }
    var p = fas[0];
    var apy = Math.max(N.MIN_SAL(p.yrsPro) * N.capScale(), Math.min(N.marketAPY(p.pos, p.ovr, p.age) * 0.5, 4 * N.capScale()));
    if (N.capSpace(t.id) < apy) apy = N.MIN_SAL(p.yrsPro) * N.capScale();
    AI.sign(p, t.id, apy, 1, 0.1, p.ovr >= 70);
    if (AI.activeRoster(t.id).length > N.ROSTER_MAX) AI.cutDown(t);
  };
  AI.freeAgents = function () {
    var out = [], P = N.L.players;
    for (var k in P) if (P[k].tid === -1) out.push(P[k]);
    return out;
  };
  AI.sign = function (p, tid, apy, years, guar, announce) {
    var L = N.L;
    p.tid = tid;
    p.contract = N.makeContract(apy, years, L.season, guar, 'vet');
    p.faAsk = null;
    p.history.push({ season: L.season, tid: tid });
    var total = apy * years;
    if (announce) N.logTx({ type: 'sign', tid: tid, pid: p.id, text: N.teamName(tid) + ' signed ' + N.pdesc(p) + ' (' + p.ovr + ' OVR, age ' + p.age + ') to a ' + years + '-year, ' + N.money(total) + ' deal' + (p.lastTid != null && p.lastTid >= 0 && p.lastTid !== tid ? ', leaving ' + N.teamAbbr(p.lastTid) : p.lastTid === tid ? ' to return' : '') });
  };

  // ---------- Re-signing, tags, options, extensions ----------
  AI.resignPhase = function () {
    var L = N.L, season = L.season, next = season + 1;
    N.capFor(next);
    L.teams.forEach(function (t) {
      var players = N.teamPlayers(t.id);
      var tagged = false;
      // fifth-year options
      players.filter(function (p) { return p.contract && p.contract.type === 'rookie' && p.contract.option && p.contract.exp === next; }).forEach(function (p) {
        if (p.ovr >= 74) {
          var apy = Math.max(N.marketAPY(p.pos, Math.max(p.ovr, 80), 26, next) * 0.85, N.capHit(p, next));
          p.contract.years.push({ s: next + 1, cap: Math.round(apy * 100) / 100, guar: Math.round(apy * 100) / 100 });
          p.contract.exp = next + 1; p.contract.option = false;
          if (p.ovr >= 80) N.logTx({ type: 'option', tid: t.id, pid: p.id, text: N.teamName(t.id) + ' exercised the fifth-year option on ' + N.pdesc(p) });
        } else p.contract.option = false;
      });
      // extensions for young stars entering final year
      players.filter(function (p) { return p.contract && p.contract.exp === next && p.ovr >= 80 && p.age <= 29; }).forEach(function (p) {
        if (!N.chance(0.55 + (t.gm.extend || 0.5) * 0.3)) return;
        var apy = N.marketAPY(p.pos, p.ovr + 1, p.age, next) * (1.02 + N.rand() * 0.1);
        if (N.capSpace(t.id, next) < apy - N.capHit(p, next) - 10) return;
        var yrs = N.randInt(3, 5);
        p.contract = N.makeContract(apy, yrs, next, N.guarPctFor(p.ovr), 'ext');
        N.logTx({ type: 'extend', tid: t.id, pid: p.id, text: N.teamName(t.id) + ' extended ' + N.pdesc(p) + ': ' + yrs + ' years, ' + N.money(apy * yrs) + ' (' + N.money(apy) + '/yr)' });
      });
      // expiring
      var expiring = players.filter(function (p) { return p.contract && p.contract.exp === season; })
        .sort(function (a, b) { return b.ovr - a.ovr; });
      var dc = N.depthChart(t.id, true);
      expiring.forEach(function (p) {
        var grp = dc[p.pos].filter(function (x) { return !x.fake && x.id !== p.id && !(x.contract && x.contract.exp === season); });
        var starterLevel = grp[N.STARTERS[p.pos] - 1] ? grp[N.STARTERS[p.pos] - 1].ovr : 50;
        var wanted = p.ovr >= starterLevel - 2 || p.ovr >= 76;
        if (t.strategy === 'rebuild' && p.age >= 29 && p.ovr < 85) wanted = false;
        if (p.age >= 33 && p.ovr < 80) wanted = false;
        if (p.ovr < 60) wanted = false;
        if (!wanted) return;
        var ask = N.marketAPY(p.pos, p.ovr, p.age + 1, next) * (0.95 + N.rand() * 0.15);
        var space = N.capSpace(t.id, next);
        var willing = N.chance(0.62 + (t.strategy === 'contend' ? 0.1 : 0) - (p.ovr >= 85 ? 0.12 : 0));
        if (willing && space > ask + 5) {
          var yrs = N.contractLength(p.age + 1, p.ovr);
          p.contract = N.makeContract(ask, yrs, next, N.guarPctFor(p.ovr), 'vet');
          if (p.ovr >= 72) N.logTx({ type: 'resign', tid: t.id, pid: p.id, text: N.teamName(t.id) + ' re-signed ' + N.pdesc(p) + ': ' + yrs + ' yr' + (yrs > 1 ? 's' : '') + ', ' + N.money(ask * yrs) });
        } else if (!tagged && p.ovr >= 84 && p.age <= 30 && p.pos !== 'K' && p.pos !== 'P') {
          var tag = AI.tagAmount(p.pos, next);
          if (space > tag) {
            tagged = true;
            p.contract = N.makeContract(tag, 1, next, 1, 'tag');
            N.logTx({ type: 'tag', tid: t.id, pid: p.id, text: N.teamName(t.id) + ' placed the franchise tag on ' + N.pdesc(p) + ' (' + N.money(tag) + ')' });
          }
        }
      });
    });
    N.news('Teams have made their re-signing and franchise tag decisions. Free agency opens next.', 'league');
  };
  AI.tagAmount = function (pos, season) {
    var hits = [];
    var P = N.L.players;
    for (var k in P) { var p = P[k]; if (p.pos === pos && p.tid >= 0) hits.push(N.capHit(p, season) || N.capHit(p, season - 1)); }
    hits.sort(function (a, b) { return b - a; });
    return Math.max(N.avg(hits.slice(0, 5)), N.POS_TOP[pos] * 0.6 * N.capScale(season));
  };

  // ---------- Free agency ----------
  AI.setFAAsks = function () {
    AI.freeAgents().forEach(function (p) {
      var base = N.marketAPY(p.pos, p.ovr, p.age);
      p.faAsk = { apy: base * (0.95 + N.rand() * 0.25), years: N.contractLength(p.age, p.ovr), mood: N.rand() };
    });
  };
  function rookieReserve(tid) {
    var L = N.L;
    if (L.phase !== 'fa') return 2;
    var est = 0;
    L.picks.forEach(function (pk) { if (pk.season === L.season && pk.tid === tid) est += pk.round === 1 ? 6 : pk.round === 2 ? 2 : 1; });
    return est * N.capScale() + 3;
  }
  AI.faWave = function (day) {
    var L = N.L, season = L.season;
    var fas = AI.freeAgents().filter(function (p) { return !(p.inj && p.inj.weeks > 8); }).sort(function (a, b) { return b.ovr - a.ovr; });
    var signedThisWave = {};
    var discount = [1, 0.92, 0.82, 0.72, 0.6, 0.5][Math.min(day, 5)];
    var budget = {};
    L.teams.forEach(function (t) { budget[t.id] = N.capSpace(t.id, season) - rookieReserve(t.id); });
    var dcs = {};
    L.teams.forEach(function (t) { dcs[t.id] = N.depthChart(t.id, true); });
    var maxSign = day === 0 ? 3 : day <= 2 ? 3 : 6;
    var sigCount = 0;
    fas.forEach(function (p) {
      if (!p.faAsk) p.faAsk = { apy: N.marketAPY(p.pos, p.ovr, p.age), years: N.contractLength(p.age, p.ovr), mood: N.rand() };
      var ask = Math.max(N.MIN_SAL(p.yrsPro) * N.capScale(), p.faAsk.apy * discount);
      // Top FAs tend to sign early; lesser ones later
      if (day === 0 && p.ovr < 72 && N.chance(0.7)) return;
      var offers = [];
      L.teams.forEach(function (t) {
        if ((signedThisWave[t.id] || 0) >= maxSign) return;
        if (N.teamPlayers(t.id).length >= 80) return;
        var grp = dcs[t.id][p.pos].filter(function (x) { return !x.fake; });
        var st = N.STARTERS[p.pos];
        var weakestStarter = grp[st - 1] ? grp[st - 1].ovr : 45;
        var depthOvr = grp[st] ? grp[st].ovr : 45;
        var upgrade = p.ovr - weakestStarter;
        var fit = upgrade > 0 ? upgrade * N.POS_WEIGHT[p.pos] : (p.ovr - depthOvr > 3 && grp.length < N.ROSTER_TARGET[p.pos]) ? 1 : (grp.length < N.ROSTER_MIN[p.pos] ? 2 : 0);
        if (fit <= 0) return;
        if (t.strategy === 'rebuild' && p.age >= 30 && p.ovr >= 70) fit *= 0.3;
        if (t.strategy === 'contend') fit *= 1.25;
        var aggr = t.gm.fa != null ? t.gm.fa : 0.5;
        var maxPay = N.marketAPY(p.pos, p.ovr, p.age) * (0.85 + aggr * 0.35) * (upgrade > 0 ? 1 : 0.5);
        if (maxPay < ask * 0.9) return;
        var offer = Math.min(maxPay, ask * (1 + aggr * 0.1));
        if (offer > budget[t.id]) return;
        if (fit < 1.5 && N.chance(0.4)) return;
        offers.push({ tid: t.id, apy: offer, fit: fit, t: t });
      });
      if (!offers.length) return;
      // player choice: money + contender + random
      offers.forEach(function (o) {
        var win = o.t.strategy === 'contend' ? 0.08 : o.t.strategy === 'rebuild' ? -0.04 : 0;
        o.score = o.apy * (1 + win + N.rand() * 0.08) + (p.lastTid === o.tid ? ask * 0.05 : 0);
      });
      offers.sort(function (a, b) { return b.score - a.score; });
      var best = offers[0];
      if (best.apy < ask * (day >= 3 ? 0.75 : 0.9)) return;
      var yrs = p.faAsk.years;
      if (best.t.strategy === 'rebuild' && p.age >= 29) yrs = Math.min(yrs, 2);
      AI.sign(p, best.tid, best.apy, yrs, N.guarPctFor(p.ovr), best.apy >= 6 * N.capScale() || p.ovr >= 74);
      budget[best.tid] -= best.apy;
      signedThisWave[best.tid] = (signedThisWave[best.tid] || 0) + 1;
      dcs[best.tid] = N.depthChart(best.tid, true);
      sigCount++;
    });
    // remaining asks decay
    AI.freeAgents().forEach(function (p) { if (p.faAsk) p.faAsk.apy *= 0.97; });
    if (day <= 4) N.news('Free agency (' + N.FA_DAYS[day] + '): ' + sigCount + ' signings.', 'league');
    if (day <= 3) AI.tradeRound(day === 0 ? 2 : 1);
  };

  // ---------- Trades ----------
  AI.projectedSlot = function (tid, season) {
    var L = N.L;
    var yearsOut = season - L.season - (L.phase === 'fa' || L.phase === 'draft' || L.phase === 'postdraft' || L.phase === 'resign' || L.phase === 'awards' ? 0 : 1);
    if (L.phase === 'draft' && season === L.season && L.draftOrder && L.draftOrder[season]) return L.draftOrder[season].indexOf(tid) + 1;
    if ((L.phase === 'awards' || L.phase === 'resign' || L.phase === 'fa') && L.draftOrder && L.draftOrder[season]) return L.draftOrder[season].indexOf(tid) + 1;
    var pr = AI.powerRank(), rank = pr.findIndex(function (x) { return x.tid === tid; }) + 1;
    var slot = 33 - rank;
    var w = yearsOut <= 0 ? 0.8 : yearsOut === 1 ? 0.5 : 0.25;
    return Math.round(16.5 + (slot - 16.5) * w);
  };
  AI.pickValue = function (pk, viewer) {
    var L = N.L;
    var slot = AI.projectedSlot(pk.orig, pk.season);
    var v = N.pickPoints((pk.round - 1) * 32 + slot);
    var yearsOut = pk.season - L.season;
    if (L.phase === 'regular' || L.phase === 'playoffs' || L.phase === 'preseason') yearsOut += 0; else yearsOut = Math.max(0, yearsOut);
    v *= Math.pow(0.82, Math.max(0, yearsOut - (L.phase === 'regular' || L.phase === 'preseason' ? 1 : 0)));
    if (viewer) {
      var t = L.teams[viewer];
      if (t.strategy === 'contend') v *= 0.82;
      if (t.strategy === 'rebuild') v *= 1.15;
      if (t.gm.picks) v *= t.gm.picks;
    }
    return v;
  };
  AI.pickLabel = function (pk) {
    return pk.season + ' ' + N.ordinal(pk.round) + (pk.orig !== pk.tid ? ' (' + N.teamAbbr(pk.orig) + ')' : '');
  };

  // Build a package from buyer to cover targetValue (in seller's eyes).
  function buildPackage(buyer, seller, targetValue, excludePos) {
    var L = N.L, sT = L.teams[seller];
    var rebuilding = sT.strategy === 'rebuild';
    var assets = [];
    L.picks.forEach(function (pk) {
      if (pk.tid !== buyer || pk.used) return;
      if (L.phase === 'draft' && pk.season === L.season) return;
      assets.push({ kind: 'pick', pk: pk, val: AI.pickValue(pk, seller), bval: AI.pickValue(pk, buyer) });
    });
    // young non-starters the buyer can spare
    var dc = N.depthChart(buyer, true);
    N.POS.forEach(function (pos) {
      dc[pos].slice(N.STARTERS[pos]).forEach(function (p) {
        if (p.fake || pos === excludePos) return;
        if (p.age <= 26 && p.ovr >= 62) assets.push({ kind: 'player', p: p, val: N.playerTradeValue(p, L.season, rebuilding), bval: N.playerTradeValue(p, L.season, false) * 0.8 });
      });
    });
    assets = assets.filter(function (a) { return a.val > 5; });
    // Greedy: try to hit target with minimal buyer cost.
    assets.sort(function (a, b) { return b.val - a.val; });
    var chosen = [], tot = 0, bcost = 0;
    // pick the smallest single asset that covers, else accumulate
    var single = assets.filter(function (a) { return a.val >= targetValue; }).sort(function (a, b) { return a.val - b.val; })[0];
    if (single && single.val <= targetValue * 1.5) return { assets: [single], val: single.val, bcost: single.bval };
    for (var i = 0; i < assets.length && tot < targetValue; i++) {
      var a = assets[i];
      if (tot + a.val > targetValue * 1.6 && chosen.length) continue;
      chosen.push(a); tot += a.val; bcost += a.bval;
      if (chosen.length >= 4) break;
    }
    if (tot < targetValue) return null;
    return { assets: chosen, val: tot, bcost: bcost };
  }
  function capOk(tid, inHit, outHit) {
    return N.capSpace(tid) - inHit + outHit >= -0.01;
  }
  AI.executeTrade = function (buyer, seller, players, pkg, headline) {
    var L = N.L;
    var gotNames = players.map(N.pdesc), sentNames = [];
    players.forEach(function (p) { p.tid = buyer; p.history.push({ season: L.season, tid: buyer }); });
    pkg.assets.forEach(function (a) {
      if (a.kind === 'pick') { a.pk.tid = seller; sentNames.push(AI.pickLabel(a.pk)); }
      else { a.p.tid = seller; a.p.history.push({ season: L.season, tid: seller }); sentNames.push(N.pdesc(a.p)); }
    });
    var text = (headline ? headline + ' ' : 'TRADE: ') + N.teamName(buyer) + ' acquire ' + gotNames.join(', ') + ' from ' + N.teamName(seller) + ' for ' + sentNames.join(', ');
    L.tradeLog = L.tradeLog || [];
    L.tradeLog.push({ season: L.season, when: N.stamp().when, buyer: buyer, seller: seller, got: gotNames, sent: sentNames });
    N.logTx({ type: 'trade', tid: buyer, text: text, pid: players[0] && players[0].id });
    var bt = L.teams[buyer], st = L.teams[seller];
    if (AI.activeRoster(seller).length > N.ROSTER_MAX + (L.phase === 'regular' ? 0 : 30)) AI.cutDown(st, L.phase === 'regular' ? 53 : 83);
    if (AI.activeRoster(buyer).length > N.ROSTER_MAX + (L.phase === 'regular' ? 0 : 30)) AI.cutDown(bt, L.phase === 'regular' ? 53 : 83);
  };

  AI.tradeRound = function (intensity) {
    var L = N.L;
    var freq = (L.settings.tradeFreq != null ? L.settings.tradeFreq : 1) * intensity;
    var teams = N.shuffle(L.teams.slice());
    var made = 0;
    teams.forEach(function (bT) {
      if (made >= 4 * intensity) return;
      var gmF = bT.gm.trade != null ? bT.gm.trade : 0.5;
      if (!N.chance(0.06 * freq * (0.4 + gmF * 1.4))) return;
      if (bT.strategy === 'rebuild' && N.chance(0.8)) return;
      var needs = N.teamNeeds(bT.id, 0);
      var pos = N.weighted(N.POS.filter(function (p) { return p !== 'K' && p !== 'P'; }), function (p) { return needs[p] * needs[p]; });
      var dc = N.depthChart(bT.id, true);
      var cur = dc[pos].filter(function (p) { return !p.fake; });
      var curStarter = cur[N.STARTERS[pos] - 1] ? cur[N.STARTERS[pos] - 1].ovr : 45;
      // targets on other teams
      var targets = [];
      L.teams.forEach(function (sT) {
        if (sT.id === bT.id) return;
        var sellerMood = sT.strategy === 'rebuild' ? 1 : sT.strategy === 'middle' ? 0.35 : 0.08;
        N.teamPlayers(sT.id).forEach(function (p) {
          if (p.pos !== pos || p.ovr < curStarter + 4 || p.ovr < 70) return;
          if (p.inj && p.inj.weeks > 3) return;
          if (p.draft && p.draft.year === L.season) return;
          if (bT.strategy !== 'contend' && p.age >= 30) return;
          targets.push({ p: p, sT: sT, w: (p.ovr - curStarter) * sellerMood });
        });
      });
      if (!targets.length) return;
      var tg = N.weighted(targets, function (x) { return x.w; });
      var p = tg.p, sT = tg.sT;
      var sellerVal = N.playerTradeValue(p, L.season, sT.strategy === 'rebuild');
      // seller's replacement cost: if he is their starter, they need a premium unless rebuilding
      var sdc = N.depthChart(sT.id, true)[pos];
      var isStarter = sdc.indexOf(p) >= 0 && sdc.indexOf(p) < N.STARTERS[pos];
      var premium = sT.strategy === 'rebuild' ? 1.05 : isStarter ? (sT.strategy === 'contend' ? 1.8 : 1.35) : 1.1;
      if (p.pos === 'QB' && isStarter && sT.strategy !== 'rebuild') premium *= 1.6;
      var target = sellerVal * premium;
      var buyerVal = N.playerTradeValue(p, L.season, false) * (1 + Math.min(0.6, (p.ovr - curStarter) * 0.025)) * (bT.strategy === 'contend' ? 1.2 : 1);
      var pkg = buildPackage(bT.id, sT.id, target, pos);
      if (!pkg) return;
      if (pkg.bcost > buyerVal) return;
      var outHit = N.sum(pkg.assets.filter(function (a) { return a.kind === 'player'; }), function (a) { return N.capHit(a.p, L.season); });
      if (!capOk(bT.id, N.capHit(p, L.season), outHit)) {
        // try to restructure to fit
        return;
      }
      var big = p.ovr >= 85 || pkg.assets.some(function (a) { return a.kind === 'pick' && a.pk.round === 1; });
      AI.executeTrade(bT.id, sT.id, [p], pkg, big ? 'BLOCKBUSTER:' : null);
      made++;
    });
  };

  // Draft-day trade up (mostly for QBs or a coveted prospect)
  AI.draftTradeCheck = function (pk, D) {
    var L = N.L;
    if (!N.chance(pk.round === 1 ? 0.22 : 0.08)) return;
    var holder = L.teams[pk.tid];
    if ((holder.gm.tradeDown || 0.5) < N.rand() * 0.8) return;
    var avail = N.prospects().slice(0, 12);
    var curVal = AI.pickValue(pk, pk.tid) * 1.0;
    var later = D.picks.slice(D.idx + 1, D.idx + 16).map(N.pickById).filter(function (x) { return x.tid !== pk.tid; });
    for (var i = 0; i < later.length; i++) {
      var lp = later[i], up = L.teams[lp.tid];
      if ((up.gm.trade || 0.5) < 0.35) continue;
      var top = N.aiChoose(lp.tid, avail);
      if (!top) continue;
      var grade = N.scoutGrade(lp.tid, top);
      var needs = N.teamNeeds(lp.tid, 2);
      var covet = (top.pos === 'QB' && needs.QB > 8) || grade > 86;
      if (!covet) continue;
      var lpVal = N.pickPoints(lp.no);
      var gap = N.pickPoints(pk.no) - lpVal;
      if (gap <= 0) continue;
      // extra assets: next picks owned by up team
      var extra = L.picks.filter(function (x) { return x.tid === up.id && x.id !== lp.id && !x.used && (x.season > L.season || (x.season === L.season && x.no > lp.no)); })
        .map(function (x) { return { kind: 'pick', pk: x, val: x.season === L.season ? N.pickPoints(x.no) : AI.pickValue(x, pk.tid) }; })
        .sort(function (a, b) { return a.val - b.val; });
      var chosen = [], tot = 0;
      for (var j = 0; j < extra.length && tot < gap * 0.95; j++) {
        if (extra[j].val > gap * 1.8 && chosen.length === 0 && extra.length > j + 1) continue;
        chosen.push(extra[j]); tot += extra[j].val;
        if (chosen.length >= 3) break;
      }
      if (tot < gap * 0.9) continue;
      // swap
      var oldHolder = pk.tid;
      pk.tid = up.id; lp.tid = oldHolder;
      var sent = ['No. ' + lp.no].concat(chosen.map(function (a) { a.pk.tid = oldHolder; return a.pk.season === L.season ? 'No. ' + a.pk.no : AI.pickLabel(a.pk); }));
      N.logTx({ type: 'trade', tid: up.id, text: 'DRAFT-DAY TRADE: ' + N.teamName(up.id) + ' trade up to No. ' + pk.no + ' with ' + N.teamName(oldHolder) + ', sending ' + sent.join(', ') });
      curVal = 0; void curVal;
      return;
    }
  };

  // ---------- Coaching carousel ----------
  var STYLES = ['offensive guru', 'defensive mastermind', 'CEO type', 'players\' coach', 'disciplinarian', 'analytics-forward'];
  AI.newCoach = function () {
    var style = N.pick(STYLES);
    var off = N.randInt(60, 85), def = N.randInt(60, 85);
    if (style === 'offensive guru') off = N.randInt(78, 92);
    if (style === 'defensive mastermind') def = N.randInt(78, 92);
    return { name: N.randName(), age: N.randInt(36, 58), off: off, def: def, aggr: style === 'analytics-forward' ? N.randInt(70, 95) : N.randInt(30, 75), style: style, since: N.L.season + 1, w: 0, l: 0, t: 0, champs: 0 };
  };
  AI.coachingCarousel = function () {
    var L = N.L, season = L.season;
    var fired = [];
    L.teams.forEach(function (t) {
      var last = t.seasons[t.seasons.length - 1];
      if (!last) return;
      var tenure = season - t.hc.since + 1;
      var recent = t.seasons.filter(function (s) { return s.hc === t.hc.name; }).slice(-3);
      var pct = N.avg(recent, function (s) { return (s.w + s.t / 2) / 17; });
      var madePO = recent.some(function (s) { return s.playoff >= 0; });
      var heat = (0.5 - pct) * 3 + (madePO ? -0.6 : 0.3) + (6 - t.owner.patience) * 0.12 - (t.hc.champs || 0) * 0.8 - (t.hc.rings || 0) * 0.6;
      if (tenure <= 1) heat -= 2; else if (tenure === 2) heat -= 0.5;
      if (tenure > 3) heat -= Math.min(1.2, (tenure - 3) * 0.15);
      var pFire = N.clamp(heat * 0.5, 0, 0.95);
      if (last.w <= 3 && tenure >= 2 && !(t.hc.rings || t.hc.champs)) pFire = Math.max(pFire, 0.7);
      if (N.chance(pFire)) {
        fired.push(t);
        N.news(N.teamName(t.id) + ' fire head coach ' + t.hc.name + ' after a ' + last.w + '-' + last.l + (last.t ? '-' + last.t : '') + ' season (hired ' + t.hc.since + (t.hc.w + t.hc.l > 17 ? '; ' + t.hc.w + '-' + t.hc.l + ' in this league' : '') + ')', 'coach', t.id);
        // GM may go too
        var gmTenure = season - t.gm.since + 1;
        if (gmTenure >= 3 && pct < 0.4 && N.chance(0.5)) {
          var oldGM = t.gm.name;
          t.gm = AI.newGM();
          N.news(N.teamName(t.id) + ' also part ways with GM ' + oldGM + '; ' + t.gm.name + ' (' + t.gm.style + ') hired', 'coach', t.id);
        }
        L.coachPool.push(Object.assign({}, t.hc, { lastTeam: t.id }));
      }
    });
    fired.forEach(function (t) {
      // candidates: a few new, some recycled
      var cands = [AI.newCoach(), AI.newCoach(), AI.newCoach()];
      var recycled = L.coachPool.filter(function (c) { return c.lastTeam !== t.id && !c.hired; });
      if (recycled.length && N.chance(0.35)) { var r = N.pick(recycled); r.hired = true; cands.push(Object.assign({}, r)); }
      var pick = cands.sort(function (a, b) { return (b.off + b.def) - (a.off + a.def); })[N.chance(0.6) ? 0 : 1];
      t.hc = { name: pick.name, age: pick.age, off: pick.off, def: pick.def, aggr: pick.aggr, style: pick.style, since: season + 1, w: 0, l: 0, t: 0, champs: 0 };
      N.news(N.teamName(t.id) + ' hire ' + t.hc.name + ' as head coach (' + t.hc.style + ')', 'coach', t.id);
    });
    if (L.coachPool.length > 40) L.coachPool.splice(0, L.coachPool.length - 40);
  };
  var GM_STYLES = N.AI_GM_STYLES;
  AI.GM_STYLES = GM_STYLES;
  AI.newGM = function () {
    var s = N.pick(GM_STYLES);
    return Object.assign({ name: N.randName(), since: N.L.season + 1 }, s);
  };
})(this.NFL = this.NFL || {});
