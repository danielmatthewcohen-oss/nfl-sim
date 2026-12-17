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

  // ---------- Calendar ----------
  // Week 1 kicks off the Thursday after Labor Day (first Monday of September).
  N.seasonCalendar = function (Y) {
    var d = new Date(Date.UTC(Y, 8, 1));
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    var kickoff = new Date(d.getTime() + 3 * 86400000); // Thursday
    var tg = new Date(Date.UTC(Y, 10, 1));
    while (tg.getUTCDay() !== 4) tg.setUTCDate(tg.getUTCDate() + 1);
    tg.setUTCDate(tg.getUTCDate() + 21); // 4th Thursday of November
    var xmas = new Date(Date.UTC(Y, 11, 25));
    function weekOf(date) { return Math.floor((date - kickoff) / (7 * 86400000)) + 1; }
    return { kickoff: kickoff.getTime(), thanksgivingWeek: weekOf(tg), xmasWeek: xmas.getUTCDay() === 0 ? 0 : weekOf(xmas), xmasDay: xmas.getUTCDay() };
  };
  var DAY_OFFSET = { THU: 0, KICK: 0, THX: 0, FRI: 1, SAT: 2, XMAS: null, SUN1: 3, SUN4: 3, SNF: 3, MNF: 4 };
  N.SLOTS = {
    KICK: { day: 'Thu', time: '8:20 PM', label: 'NFL Kickoff Game', prime: true, ord: 0 },
    THU: { day: 'Thu', time: '8:15 PM', label: 'Thursday Night Football', prime: true, ord: 1 },
    THX: { day: 'Thu', time: '', label: 'Thanksgiving', prime: true, ord: 1 },
    XMAS: { day: '', time: '', label: 'Christmas', prime: true, ord: 2 },
    SAT: { day: 'Sat', time: '', label: 'Saturday', prime: false, ord: 3 },
    SUN1: { day: 'Sun', time: '1:00 PM', label: 'Sunday', prime: false, ord: 4 },
    SUN4: { day: 'Sun', time: '4:25 PM', label: 'Sunday', prime: false, ord: 5 },
    SNF: { day: 'Sun', time: '8:20 PM', label: 'Sunday Night Football', prime: true, ord: 6 },
    MNF: { day: 'Mon', time: '8:15 PM', label: 'Monday Night Football', prime: true, ord: 7 }
  };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  N.gameDate = function (g) {
    if (g.type !== 'reg' || !g.slot) return '';
    var cal = N.seasonCalendar(g.season || N.L.season);
    var off = g.slot === 'XMAS' ? null : DAY_OFFSET[g.slot];
    var t;
    if (off == null) t = Date.UTC(g.season, 11, 25);
    else t = cal.kickoff + ((g.week - 1) * 7 + off) * 86400000;
    var d = new Date(t);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
  };
  N.slotText = function (g) {
    var S = N.SLOTS[g.slot]; if (!S) return '';
    return (S.prime || g.slot === 'SAT' ? S.label : S.time + ' ET') + (g.slotTime ? ' · ' + g.slotTime : '');
  };

  // Place matchups into 18 weeks: one bye per team (weeks 5-14), the defending champion hosts the Thursday opener,
  // Detroit and Dallas host on Thanksgiving, and Week 18 is all division games.
  N.assignWeeks = function (games, Y) {
    var L = N.L, cal = N.seasonCalendar(Y);
    var byeCounts = [2, 4, 4, 4, 2, 4, 4, 4, 2, 2]; // weeks 5..14, sums to 32
    var champ = L.history.length ? L.history[L.history.length - 1].champ : (L.teams.find(function (t) { return t.abbr === N.PREV_CHAMP; }) || {}).id;
    var det = (L.teams.find(function (t) { return t.abbr === 'DET'; }) || {}).id, dal = (L.teams.find(function (t) { return t.abbr === 'DAL'; }) || {}).id;
    function isDiv(g) { var a = L.teams[g.home], b = L.teams[g.away]; return a.conf === b.conf && a.div === b.div; }
    for (var attempt = 0; attempt < 600; attempt++) {
      var pool = N.shuffle(games.slice()), fixed = {}, ok = true;
      function take(week, pred) {
        var i = pool.findIndex(pred);
        if (i < 0) { ok = false; return null; }
        var g = pool.splice(i, 1)[0];
        (fixed[week] = fixed[week] || []).push(g);
        return g;
      }
      // Week 18: division games only (random pairing inside each division)
      for (var c = 0; c < 2 && ok; c++) for (var d = 0; d < 4 && ok; d++) {
        var T = N.shuffle(L.teams.filter(function (t) { return t.conf === c && t.div === d; }).map(function (t) { return t.id; }));
        [[T[0], T[1]], [T[2], T[3]]].forEach(function (pr) { take(18, function (g) { return (g.home === pr[0] && g.away === pr[1]) || (g.home === pr[1] && g.away === pr[0]); }); });
      }
      if (champ != null) take(1, function (g) { return g.home === champ; });
      var tw = cal.thanksgivingWeek, detG = null;
      if (det != null) detG = take(tw, function (g) { return g.home === det && g.away !== dal; });
      if (dal != null && detG) take(tw, function (g) { return g.home === dal && g.away !== det && g.away !== detG.away; });
      if (!ok) continue;
      // Byes: teams in fixed games can't be on bye that week
      var bye = null;
      for (var tries = 0; tries < 50 && !bye; tries++) {
        var ids = N.shuffle(L.teams.map(function (t) { return t.id; })), b = {}, idx = 0, clash = false;
        for (var w = 0; w < 10; w++) for (var k = 0; k < byeCounts[w]; k++) b[ids[idx++]] = w + 5;
        Object.keys(fixed).forEach(function (wk) { fixed[wk].forEach(function (g) { if (b[g.home] === +wk || b[g.away] === +wk) clash = true; }); });
        if (!clash) bye = b;
      }
      if (!bye) continue;
      var remaining = pool, out = [];
      for (var week = 1; week <= 17 && ok; week++) {
        var active = {}, pre = fixed[week] || [];
        L.teams.forEach(function (t) { if (bye[t.id] !== week) active[t.id] = true; });
        pre.forEach(function (g) { delete active[g.home]; delete active[g.away]; out.push({ week: week, home: g.home, away: g.away }); });
        var res = matchWeek(remaining, active);
        if (!res) { ok = false; break; }
        res.forEach(function (gi) { var g = remaining[gi]; out.push({ week: week, home: g.home, away: g.away }); });
        var used = {}; res.forEach(function (gi) { used[gi] = 1; });
        remaining = remaining.filter(function (g, gi) { return !used[gi]; });
      }
      if (!ok || remaining.length) continue;
      fixed[18].forEach(function (g) { out.push({ week: 18, home: g.home, away: g.away }); });
      return out;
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

  // TV windows. Prime-time games go to good and popular teams, spread around the league.
  var POP = { DAL: 6, KC: 5, PHI: 4, SF: 4, GB: 4, PIT: 4, NE: 3, BUF: 3, BAL: 3, DET: 3, CHI: 3, NYG: 2, LAR: 2, SEA: 2, CIN: 2, LAC: 2, MIN: 2, WSH: 2, DEN: 2 };
  N.assignSlots = function (sched, Y) {
    var L = N.L, cal = N.seasonCalendar(Y), prime = {}, thu = {};
    var draw = {};
    L.teams.forEach(function (t) { draw[t.id] = (N.teamRatings(t.id).ovr - 75) * 0.8 + (POP[t.abbr] || 0); prime[t.id] = 0; thu[t.id] = 0; });
    var champ = L.history.length ? L.history[L.history.length - 1].champ : (L.teams.find(function (t) { return t.abbr === N.PREV_CHAMP; }) || {}).id;
    function score(g) { return draw[g.home] + draw[g.away] - 5 * (prime[g.home] + prime[g.away]) + N.rand() * 4; }
    function pickBest(list, pred) {
      var c = list.filter(function (g) { return !g.slot && (!pred || pred(g)); });
      if (!c.length) c = list.filter(function (g) { return !g.slot; });
      c.sort(function (a, b) { return score(b) - score(a); });
      return c[0] || null;
    }
    function put(g, slot, time) { if (!g) return; g.slot = slot; if (time) g.slotTime = time; if (N.SLOTS[slot].prime) { prime[g.home]++; prime[g.away]++; } if (slot === 'THU' || slot === 'KICK') { thu[g.home]++; thu[g.away]++; } }
    for (var w = 1; w <= 18; w++) {
      var G = sched.filter(function (g) { return g.week === w; });
      if (w === 1) put(G.find(function (g) { return g.home === champ; }) || pickBest(G), 'KICK');
      else if (w === cal.thanksgivingWeek) {
        put(G.find(function (g) { return L.teams[g.home].abbr === 'DET'; }), 'THX', '12:30 PM ET');
        put(G.find(function (g) { return L.teams[g.home].abbr === 'DAL'; }), 'THX', '4:30 PM ET');
        put(pickBest(G), 'THX', '8:20 PM ET');
      } else if (w < 18 && !(w === cal.xmasWeek && cal.xmasDay === 4)) put(pickBest(G, function (g) { return !thu[g.home] && !thu[g.away]; }), 'THU');
      if (w === cal.xmasWeek && w < 18) {
        var n = cal.xmasDay === 4 ? 3 : 2; // a Thursday Christmas takes over Thursday Night Football
        for (var x = 0; x < n; x++) put(pickBest(G), 'XMAS', ['1:00 PM ET', '4:30 PM ET', '8:15 PM ET'][x + (n === 2 ? 1 : 0)]);
      }
      if (w === 15 || w === 16 || w === 18) { var sat = G.filter(function (g) { return !g.slot; }).sort(function () { return N.rand() - 0.5; }); put(sat[0], 'SAT', '4:30 PM ET'); put(sat[1], 'SAT', '8:00 PM ET'); }
      put(pickBest(G), 'SNF');
      if (w < 18) { put(pickBest(G), 'MNF'); if (w === 2 || w === 3 || w === 15) put(pickBest(G), 'MNF'); }
      var rest = G.filter(function (g) { return !g.slot; });
      rest.forEach(function (g, i) { g.slot = i < Math.ceil(rest.length * 0.62) ? 'SUN1' : 'SUN4'; });
    }
    return sched;
  };

  N.makeSchedule = function (Y) {
    var games = N.buildMatchups(Y);
    var weeks = N.assignWeeks(games, Y);
    var sched = weeks.map(function (g) { return { id: 0, season: Y, week: g.week, home: g.home, away: g.away, played: false, hs: 0, as: 0, type: 'reg' }; });
    N.assignSlots(sched, Y);
    sched.sort(function (a, b) { return a.week - b.week || N.SLOTS[a.slot].ord - N.SLOTS[b.slot].ord; });
    sched.forEach(function (g, i) { g.id = Y * 1000 + i; });
    return sched;
  };

  // ---------- Point spreads ----------
  // Calibrated on simulated games: about 1.6 points per team-rating point plus ~1.6 for home field.
  N.HFA = 1.6;
  N.computeLine = function (g) {
    var h = N.teamRatings(g.home).ovr, a = N.teamRatings(g.away).ovr;
    var margin = (h - a) * 1.6 + (g.neutral ? 0 : N.HFA);
    return Math.round(margin * 2) / 2; // home team expected margin
  };
  N.gameLine = function (g) { return g.line != null ? g.line : N.computeLine(g); };
  N.lineText = function (g, line) {
    if (line == null) line = N.gameLine(g);
    if (line === 0) return 'PK';
    var fav = line > 0 ? g.home : g.away;
    return N.teamAbbr(fav) + ' -' + Math.abs(line);
  };
  N.setLines = function (week) {
    N.L.schedule.forEach(function (g) { if (g.week === week && g.type === 'reg' && !g.played && g.line == null) g.line = N.computeLine(g); });
  };
})(this.NFL = this.NFL || {});
