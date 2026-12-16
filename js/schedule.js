// NFL scheduling formula (17 games, 18 weeks) driven by last season's division finishes.
(function (N) {
  'use strict';

  function divTeams(conf, div) {
    return N.L.teams.filter(function (t) { return t.conf === conf && t.div === div; })
      .sort(function (a, b) { return (N.L.prevRank[a.id] || 0) - (N.L.prevRank[b.id] || 0); });
  }

  N.buildMatchups = function (Y) {
    var games = [];
    function add(h, a) { games.push({ home: h.id, away: a.id }); }
    var c, d, i, j;
    // 1. Division (home and away)
    for (c = 0; c < 2; c++) for (d = 0; d < 4; d++) {
      var T = divTeams(c, d);
      for (i = 0; i < 4; i++) for (j = i + 1; j < 4; j++) { add(T[i], T[j]); add(T[j], T[i]); }
    }
    // 2. Intra-conference rotation (3-year cycle)
    var rotations = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
    var rot = rotations[Y % 3];
    for (c = 0; c < 2; c++) rot.forEach(function (pr) {
      var A = divTeams(c, pr[0]), B = divTeams(c, pr[1]);
      for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) {
        if ((i + j + Y) % 2 === 0) add(A[i], B[j]); else add(B[j], A[i]);
      }
    });
    // 3. Inter-conference rotation (4-year cycle)
    for (d = 0; d < 4; d++) {
      var A2 = divTeams(0, d), B2 = divTeams(1, (d + Y) % 4);
      for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) {
        if ((i + j + Y + 1) % 2 === 0) add(A2[i], B2[j]); else add(B2[j], A2[i]);
      }
    }
    // 4. Same-place intra-conference games vs the two non-rotation divisions (a 4-cycle; each division hosts once)
    var partner = {};
    rot.forEach(function (pr) { partner[pr[0]] = pr[1]; partner[pr[1]] = pr[0]; });
    // Build the cycle: 0 -> x -> partner(0) -> y -> 0, where x,y are the two divisions other than 0/partner(0)
    var p0 = partner[0], others = [0, 1, 2, 3].filter(function (x) { return x !== 0 && x !== p0; });
    var cycle = [0, others[0], p0, others[1]];
    if (Y % 2 === 1) cycle.reverse();
    for (c = 0; c < 2; c++) for (var k = 0; k < 4; k++) {
      var hd = cycle[k], ad = cycle[(k + 1) % 4];
      var H = divTeams(c, hd), Aw = divTeams(c, ad);
      for (var r = 0; r < 4; r++) add(H[r], Aw[r]);
    }
    // 5. 17th game: same-place inter-conference vs a division not otherwise played
    for (d = 0; d < 4; d++) {
      var A3 = divTeams(0, d), B3 = divTeams(1, (d + Y + 2) % 4);
      for (var r2 = 0; r2 < 4; r2++) { if (Y % 2 === 1) add(A3[r2], B3[r2]); else add(B3[r2], A3[r2]); }
    }
    return games;
  };

  // Place matchups into 18 weeks with one bye per team (weeks 5-14).
  N.assignWeeks = function (games) {
    var byeCounts = [2, 4, 4, 4, 2, 4, 4, 4, 2, 2]; // weeks 5..14, sums to 32
    for (var attempt = 0; attempt < 400; attempt++) {
      var teamIds = N.shuffle(N.L.teams.map(function (t) { return t.id; }));
      var bye = {}, idx = 0;
      for (var w = 0; w < 10; w++) for (var b = 0; b < byeCounts[w]; b++) bye[teamIds[idx++]] = w + 5;
      var remaining = N.shuffle(games.slice());
      var out = [], ok = true;
      for (var week = 1; week <= 18 && ok; week++) {
        var active = {};
        N.L.teams.forEach(function (t) { if (bye[t.id] !== week) active[t.id] = true; });
        var res = matchWeek(remaining, active);
        if (!res) { ok = false; break; }
        res.forEach(function (gi) { var g = remaining[gi]; out.push({ week: week, home: g.home, away: g.away }); });
        var used = {}; res.forEach(function (gi) { used[gi] = 1; });
        remaining = remaining.filter(function (g, gi) { return !used[gi]; });
      }
      if (ok && remaining.length === 0) return out;
    }
    throw new Error('Schedule generation failed');
  };
  // Find a perfect matching among active teams using remaining games. Prefer teams with many remaining games.
  function matchWeek(remaining, active) {
    var left = {}, byTeam = {};
    remaining.forEach(function (g, gi) {
      left[g.home] = (left[g.home] || 0) + 1; left[g.away] = (left[g.away] || 0) + 1;
      (byTeam[g.home] = byTeam[g.home] || []).push(gi);
      (byTeam[g.away] = byTeam[g.away] || []).push(gi);
    });
    var teams = Object.keys(active).map(Number);
    var chosen = [], busy = {}, steps = 0;
    function dfs() {
      if (++steps > 4000) return false;
      // pick the unmatched active team with the fewest options
      var best = null, bestOpts = null;
      for (var i = 0; i < teams.length; i++) {
        var t = teams[i];
        if (busy[t]) continue;
        var opts = (byTeam[t] || []).filter(function (gi) {
          var g = remaining[gi]; var o = g.home === t ? g.away : g.home;
          return active[o] && !busy[o];
        });
        if (!best || opts.length < bestOpts.length) { best = t; bestOpts = opts; if (opts.length === 0) break; }
      }
      if (best === null) return true;
      if (!bestOpts.length) return false;
      // prefer opponents with more games left
      bestOpts = N.shuffle(bestOpts).sort(function (a, b) {
        var ga = remaining[a], gb = remaining[b];
        var oa = ga.home === best ? ga.away : ga.home, ob = gb.home === best ? gb.away : gb.home;
        return left[ob] - left[oa];
      });
      for (var j = 0; j < bestOpts.length; j++) {
        var g = remaining[bestOpts[j]], o = g.home === best ? g.away : g.home;
        busy[best] = busy[o] = true; chosen.push(bestOpts[j]);
        if (dfs()) return true;
        busy[best] = busy[o] = false; chosen.pop();
      }
      return false;
    }
    return dfs() ? chosen : null;
  }

  N.makeSchedule = function (Y) {
    var games = N.buildMatchups(Y);
    var weeks = N.assignWeeks(games);
    weeks.sort(function (a, b) { return a.week - b.week; });
    return weeks.map(function (g, i) {
      return { id: Y * 1000 + i, season: Y, week: g.week, home: g.home, away: g.away, played: false, hs: 0, as: 0, type: 'reg' };
    });
  };
})(this.NFL = this.NFL || {});
