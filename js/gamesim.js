// Play-by-play game simulation. Produces score, box score, drive summaries, optional play log, and injuries.
(function (N) {
  'use strict';

  var INJURIES = ['hamstring', 'ankle sprain', 'high ankle sprain', 'knee sprain', 'concussion', 'shoulder', 'groin', 'calf strain',
    'foot', 'back', 'ribs', 'hand fracture', 'MCL sprain', 'quad', 'hip', 'wrist', 'turf toe', 'neck', 'elbow', 'pectoral tear', 'torn ACL', 'Achilles tear', 'broken leg'];

  function sideSetup(tid) {
    var dc = N.depthChart(tid);
    var r = N.teamRatings(tid);
    var t = N.L.teams[tid];
    function g(pos, i) { return dc[pos][i] || dc[pos][dc[pos].length - 1]; }
    var s = {
      tid: tid, r: r, dc: dc, hc: t.hc,
      qb: g('QB', 0),
      rbs: [g('RB', 0), dc.RB[1] || g('RB', 0)],
      targets: [], tacklers: [], rushers: [], cover: [],
      k: g('K', 0), p: g('P', 0)
    };
    var tw = [[g('WR', 0), 0.26], [g('WR', 1), 0.2], [g('WR', 2), 0.14], [g('TE', 0), 0.17], [g('RB', 0), 0.11]];
    if (dc.WR[3]) tw.push([dc.WR[3], 0.04]);
    if (dc.TE[1]) tw.push([dc.TE[1], 0.04]);
    if (dc.RB[1]) tw.push([dc.RB[1], 0.04]);
    s.targets = tw.map(function (x) { return { p: x[0], w: x[1] * (0.6 + x[0].ovr / 100) }; });
    var tk = [[g('LB', 0), 0.2], [g('LB', 1), 0.15], [g('S', 0), 0.12], [g('S', 1), 0.1], [g('CB', 0), 0.08], [g('CB', 1), 0.08], [g('CB', 2), 0.06],
      [g('DT', 0), 0.07], [g('DT', 1), 0.05], [g('EDGE', 0), 0.05], [g('EDGE', 1), 0.04]];
    if (dc.LB[2]) tk.push([dc.LB[2], 0.05]);
    s.tacklers = tk.map(function (x) { return { p: x[0], w: x[1] }; });
    var rw = [[g('EDGE', 0), 0.24], [g('EDGE', 1), 0.2], [g('DT', 0), 0.15], [g('DT', 1), 0.1], [g('LB', 0), 0.08], [g('LB', 1), 0.05], [g('S', 0), 0.04], [g('CB', 0), 0.02]];
    if (dc.EDGE[2]) rw.push([dc.EDGE[2], 0.08]);
    if (dc.DT[2]) rw.push([dc.DT[2], 0.05]);
    s.rushers = rw.map(function (x) { return { p: x[0], w: x[1] * Math.pow(x[0].ovr / 75, 2) }; });
    s.cover = [[g('CB', 0), 0.28], [g('CB', 1), 0.24], [g('CB', 2), 0.16], [g('S', 0), 0.13], [g('S', 1), 0.11], [g('LB', 0), 0.05], [g('LB', 1), 0.03]]
      .map(function (x) { return { p: x[0], w: x[1] * (0.5 + x[0].ovr / 100) }; });
    // everyone dressed (for games played)
    s.dressed = N.teamPlayers(tid).filter(N.isAvailable);
    s.starterIds = {};
    N.POS.forEach(function (pos) { dc[pos].slice(0, N.STARTERS[pos]).forEach(function (p) { if (!p.fake) s.starterIds[p.id] = 1; }); });
    return s;
  }
  function pickW(list) { return N.weighted(list, function (x) { return x.w; }).p; }
  function short(p) {
    if (!p || !p.name) return '?';
    var parts = p.name.split(' ');
    return parts.length > 1 ? parts[0][0] + '.' + parts.slice(1).join(' ') : p.name;
  }
  function clockStr(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }

  // FG make probability by distance (yards) and kicker rating.
  function fgProb(d, kOvr) {
    var tbl = [[20, 0.995], [30, 0.975], [35, 0.95], [40, 0.9], [45, 0.84], [50, 0.75], [55, 0.62], [60, 0.45], [65, 0.25], [70, 0.08]];
    var p = 0.02;
    for (var i = 0; i < tbl.length - 1; i++) {
      if (d <= tbl[0][0]) { p = tbl[0][1]; break; }
      if (d >= tbl[i][0] && d <= tbl[i + 1][0]) { p = tbl[i][1] + (tbl[i + 1][1] - tbl[i][1]) * (d - tbl[i][0]) / (tbl[i + 1][0] - tbl[i][0]); break; }
    }
    return N.clamp(p + (kOvr - 75) * 0.004, 0.01, 0.998);
  }

  N.simGame = function (game, opts) {
    opts = opts || {};
    var L = N.L;
    var S = [sideSetup(game.home), sideSetup(game.away)];
    var playoff = game.type !== 'reg';
    var box = { players: {}, team: [newTeamStats(), newTeamStats()] };
    var log = opts.log ? [] : null;
    var drives = [];
    var score = [0, 0], qScores = [[], []];
    var inj = [];
    var st = { q: 1, clock: 900, poss: 0, ball: 25, down: 1, togo: 10, otPoss: [0, 0], ot: false };
    var homeAdv = game.neutral ? 0 : 1.6;

    function ps(p) {
      if (!p || p.fake || p.id < 0) return {};
      return box.players[p.id] || (box.players[p.id] = { tid: p.tid, name: p.name, pos: p.pos });
    }
    function inc(p, k, v) { if (!p || p.fake) return; var o = ps(p); o[k] = (o[k] || 0) + (v == null ? 1 : v); }
    function L_(txt) { if (log) log.push((st.ot ? 'OT' : 'Q' + st.q) + ' ' + clockStr(st.clock) + ' ' + txt); }
    function teamAbbr(i) { return L.teams[S[i].tid].abbr; }
    function fieldStr() { var b = st.ball; return b === 50 ? 'the 50' : b < 50 ? teamAbbr(st.poss) + ' ' + b : teamAbbr(1 - st.poss) + ' ' + (100 - b); }
    function maybeInjure(p, rate) {
      if (!p || p.fake || p.id < 0 || !N.chance(rate)) return;
      if (inj.some(function (x) { return x.p.id === p.id; })) return;
      var r = N.rand(), wk, type;
      if (r < 0.55) { wk = N.randInt(1, 2); type = N.pick(INJURIES.slice(0, 12)); }
      else if (r < 0.82) { wk = N.randInt(3, 6); type = N.pick(INJURIES.slice(0, 19)); }
      else if (r < 0.95) { wk = N.randInt(7, 12); type = N.pick(INJURIES.slice(12, 21)); }
      else { wk = N.randInt(20, 40); type = N.pick(INJURIES.slice(19)); }
      inj.push({ p: p, weeks: wk, type: type });
      L_('INJURY: ' + short(p) + ' (' + type + ') is down');
    }
    function tackle(d) { var t = pickW(S[d].tacklers); inc(t, 'tk'); maybeInjure(t, 0.0035); return t; }

    function elapsed(kind) {
      var hurry = isHurry(), base;
      if (kind === 'inc') base = 6;
      else if (kind === 'oob') base = hurry ? 7 : 14;
      else base = hurry ? N.randInt(13, 22) : N.randInt(31, 44);
      return base;
    }
    function isHurry() {
      var trailing = score[st.poss] < score[1 - st.poss];
      return (st.q === 2 && st.clock < 120) || (st.q === 4 && st.clock < 240 && trailing) || (st.ot && (trailing || st.clock < 240));
    }
    function tick(sec) {
      st.clock -= sec;
      box.team[st.poss].top += Math.min(sec, st.clock + sec);
    }

    // ---- Special teams ----
    function kickoff(kicking) {
      var recv = 1 - kicking;
      st.poss = recv;
      if (N.chance(0.003)) {
        var ret = pickW(S[recv].targets.slice(0, 3));
        L_(teamAbbr(kicking) + ' kicks off. ' + short(ret) + ' returns it for a TOUCHDOWN!');
        inc(ret, 'kr_td');
        scoreTD(recv, ret, 'kick return');
        return;
      }
      if (N.chance(0.62)) { st.ball = 35; L_(teamAbbr(kicking) + ' kicks off, touchback.'); }
      else { st.ball = N.clamp(Math.round(N.gauss(29, 7)), 8, 60); L_(teamAbbr(kicking) + ' kicks off, returned to ' + fieldStr() + '.'); }
      st.down = 1; st.togo = 10;
      tick(N.randInt(4, 7));
    }
    function scoreTD(side, scorer, how) {
      score[side] += 6;
      box.team[side].td++;
      // PAT or two
      var diff = score[side] - score[1 - side];
      var goFor2 = st.q >= 4 && (diff === -2 || diff === -5 || diff === -10 || diff === 1 || diff === 5) && st.clock < 900;
      if (S[side].hc && S[side].hc.aggr > 75 && N.chance(0.08)) goFor2 = true;
      if (goFor2) {
        var ok = N.chance(0.48);
        if (ok) score[side] += 2;
        L_('Two-point attempt ' + (ok ? 'GOOD' : 'fails') + '. ' + scoreline());
      } else {
        var k = S[side].k, ok2 = N.chance(N.clamp(0.945 + (k.ovr - 75) * 0.003, 0.85, 0.995));
        inc(k, 'xpa'); if (ok2) { inc(k, 'xpm'); score[side] += 1; }
        L_('Extra point ' + (ok2 ? 'good' : 'NO GOOD') + '. ' + scoreline());
      }
      if (!st.ot) kickoff(side);
      else st.otScored = true;
    }
    function scoreline() { return teamAbbr(0) + ' ' + score[0] + ', ' + teamAbbr(1) + ' ' + score[1]; }
    function turnover(newBallFromOffenseView) {
      st.poss = 1 - st.poss;
      st.ball = N.clamp(100 - newBallFromOffenseView, 1, 99);
      st.down = 1; st.togo = Math.min(10, 100 - st.ball);
    }

    // ---- One play. Returns 'score' | 'turnover' | 'continue' | 'end' ----
    function play() {
      var off = S[st.poss], def = S[1 - st.poss], o = st.poss, d = 1 - o;
      var ha = (o === 0 ? homeAdv : -homeAdv) * 0.5;
      var trailing = score[o] - score[d];
      var late = (st.q === 4 && st.clock < 300) || st.ot;
      box.team[o].plays++;

      // Kneel to end game
      if (st.q === 4 && !st.ot && trailing > 0 && st.down <= 3 && st.clock < 40 * (4 - st.down)) {
        L_(short(off.qb) + ' kneels.');
        tick(40); st.down++; st.ball = Math.max(1, st.ball - 1); st.togo += 1;
        return 'continue';
      }

      // Last-second field goal to win or tie (any down)
      if ((st.ot || st.q === 4) && trailing <= 0 && trailing >= -3 && st.clock < 22 && st.down < 4) {
        var lastFg = 100 - st.ball + 17;
        if (lastFg <= 52 + Math.max(0, (off.k.ovr - 70) / 3)) return fieldGoal(lastFg);
      }
      // 4th down decision
      if (st.down === 4) {
        var fgDist = 100 - st.ball + 17;
        var kOk = fgDist <= 50 + Math.max(0, (off.k.ovr - 70) / 3);
        var aggr = (off.hc && off.hc.aggr) || 50;
        var goP = 0;
        if (st.togo <= 1 && st.ball >= 30) goP = 0.4 + aggr / 200;
        else if (st.togo <= 3 && st.ball >= 55 && !kOk) goP = 0.3 + aggr / 250;
        else if (st.togo <= 2 && st.ball >= 60) goP = 0.15 + aggr / 300;
        if (late && trailing < 0 && (trailing < -3 || !kOk || st.clock < 120)) goP = trailing < -8 && st.clock > 400 ? 0.4 : 0.95;
        if (late && trailing < 0 && kOk && trailing >= -3 && st.clock < 40) goP = 0;
        if (st.ot && trailing === 0 && !kOk && st.clock < 150 && (st.otDrives || 0) >= 2) goP = 0.9;
        if (!N.chance(goP)) {
          if (kOk) return fieldGoal(fgDist);
          return punt();
        }
        L_(teamAbbr(o) + ' going for it on 4th & ' + st.togo + '.');
      }

      // Play call
      var passP = 0.56;
      if (st.down === 3 && st.togo >= 7) passP = 0.86;
      else if (st.down === 3 && st.togo >= 4) passP = 0.7;
      else if (st.togo <= 2 && st.down >= 3) passP = 0.38;
      else if (st.down === 1) passP = 0.5;
      else if (st.down === 2 && st.togo >= 8) passP = 0.62;
      if (late && trailing < 0) passP = 0.82;
      if (st.ot && trailing === 0 && st.clock < 240) passP = Math.max(passP, 0.72);
      if (st.q === 2 && st.clock < 120) passP = Math.max(passP, 0.75);
      if (late && trailing > 0) passP = 0.28;
      passP += (off.r.passOff - off.r.runOff) * 0.003;
      passP = N.clamp(passP, 0.15, 0.93);

      var yards = 0, kind = 'inb', desc = '', first = false;
      if (N.chance(passP)) {
        // ---- PASS ----
        var pressP = N.clamp(0.27 + (def.r.passRush - off.r.ol) * 0.007, 0.12, 0.48);
        var pressured = N.chance(pressP);
        if (pressured && N.chance(0.235 - (off.qb.ovr - 75) * 0.003)) {
          var rusher = pickW(def.rushers);
          yards = -N.randInt(3, 11);
          inc(off.qb, 'sk_taken'); inc(rusher, 'sk'); inc(rusher, 'tk');
          box.team[o].sacked++;
          desc = short(off.qb) + ' SACKED by ' + short(rusher) + ' for ' + yards + '.';
          if (N.chance(0.11)) {
            inc(off.qb, 'fum'); inc(rusher, 'ff');
            if (N.chance(0.55)) {
              L_(desc + ' FUMBLE, recovered by ' + teamAbbr(d) + '!');
              box.team[o].to++;
              tick(elapsed('inb'));
              turnover(st.ball + yards);
              return 'turnover';
            }
          }
          maybeInjure(off.qb, 0.008);
        } else if (N.chance(0.035)) {
          // scramble
          yards = Math.round(N.gauss(5 + (off.qb.ovr - 75) * 0.03, 5));
          yards = N.clamp(yards, -2, 40);
          inc(off.qb, 'ru_att'); inc(off.qb, 'ru_yd', yards);
          box.team[o].rushYds += yards;
          desc = short(off.qb) + ' scrambles for ' + yards + '.';
          if (N.chance(0.4)) kind = 'oob';
        } else {
          var tgt = pickW(off.targets);
          var depthR = N.rand(), depthK = depthR < 0.12 ? 'deep' : depthR < 0.4 ? 'mid' : 'short';
          if (late && trailing < 0 && depthK === 'short' && N.chance(0.4)) depthK = 'mid';
          var cov = pickW(def.cover);
          var compP = 0.705 + (off.qb.ovr - 75) * 0.0048 + (tgt.ovr - 72) * 0.0022 - (def.r.cover - 72) * 0.0042 - (pressured ? 0.17 : 0) + ha * 0.01;
          compP *= depthK === 'deep' ? 0.58 : depthK === 'mid' ? 0.86 : 1.1;
          compP = N.clamp(compP, 0.15, 0.92);
          var intP = 0.021 + (def.r.cover - off.qb.ovr) * 0.0006 + (pressured ? 0.014 : 0) + (depthK === 'deep' ? 0.016 : 0) + (late && trailing < -8 ? 0.02 : 0);
          intP = N.clamp(intP, 0.006, 0.07);
          inc(off.qb, 'pa_att'); inc(tgt, 're_tgt');
          if (N.chance(intP)) {
            var picker = N.chance(0.8) ? cov : pickW(def.tacklers);
            inc(off.qb, 'pa_int'); inc(picker, 'int'); inc(picker, 'pd');
            box.team[o].to++;
            var ret = Math.max(0, Math.round(N.gauss(8, 10)));
            var air = depthK === 'deep' ? N.randInt(20, 40) : depthK === 'mid' ? N.randInt(8, 18) : N.randInt(1, 8);
            var spot = Math.min(99, st.ball + air);
            L_(short(off.qb) + ' pass intended for ' + short(tgt) + ' INTERCEPTED by ' + short(picker) + ', returned ' + ret + ' yards.');
            tick(elapsed('inb'));
            turnover(spot);
            st.ball = Math.min(100, st.ball + ret);
            if (st.ball >= 100 || N.chance(0.035)) { L_('PICK SIX!'); inc(picker, 'def_td'); return scoreTDWrap(st.poss, picker); }
            st.ball = Math.min(st.ball, 99);
            return 'turnover';
          }
          if (N.chance(compP)) {
            var airY = depthK === 'deep' ? N.randInt(19, 38) : depthK === 'mid' ? N.randInt(8, 16) : N.randInt(-1, 7);
            if (st.down >= 3 && airY < st.togo && st.togo <= 12 && N.chance(0.5)) airY = st.togo + N.randInt(0, 2);
            var yac = depthK === 'deep' ? Math.max(0, N.gauss(3, 7)) : Math.max(0, N.gauss(depthK === 'mid' ? 2.2 : 3.4, 3.4));
            if (N.chance(0.014 + (tgt.ovr - 70) * 0.0006)) yac += N.randInt(12, 45);
            yards = Math.round(airY + yac);
            inc(off.qb, 'pa_cmp'); inc(off.qb, 'pa_yd', Math.min(yards, 100 - st.ball)); inc(tgt, 're_rec'); inc(tgt, 're_yd', Math.min(yards, 100 - st.ball));
            box.team[o].passYds += Math.min(yards, 100 - st.ball);
            desc = short(off.qb) + ' pass complete to ' + short(tgt) + ' for ' + yards + '.';
            if (st.ball + yards < 100) { tackle(d); maybeInjure(tgt, 0.004); }
            if (N.chance(0.006)) {
              inc(tgt, 'fum');
              if (N.chance(0.55)) {
                L_(desc + ' FUMBLE recovered by ' + teamAbbr(d) + '!');
                box.team[o].to++; tick(elapsed('inb'));
                turnover(Math.min(99, st.ball + yards)); return 'turnover';
              }
            }
            if (N.chance(0.22)) kind = 'oob';
            st.lastScorer = tgt;
          } else {
            yards = 0; kind = 'inc';
            if (N.chance(0.38)) inc(cov, 'pd');
            desc = short(off.qb) + ' pass incomplete' + (depthK === 'deep' ? ' deep' : '') + ' to ' + short(tgt) + '.';
          }
        }
      } else {
        // ---- RUN ----
        var rb = N.chance(0.08) ? off.qb : (N.chance(0.7) ? off.rbs[0] : off.rbs[1]);
        var mean = 4.0 + (off.r.runOff - def.r.runDef) * 0.07 + (rb.ovr - 75) * 0.02 + ha * 0.15;
        if (st.togo <= 2) mean -= 0.8;
        yards = Math.round(N.gauss(mean, 2.9));
        if (N.chance(0.022 + (rb.ovr - 70) * 0.0007)) yards += N.randInt(9, 45);
        yards = Math.max(-5, yards);
        if (st.togo <= 1 && yards < 1 && N.chance(0.45 + (off.r.ol - def.r.dt) * 0.01)) yards = 1;
        if (st.ball >= 96 && yards < 100 - st.ball && N.chance(0.3 + (off.r.runOff - def.r.runDef) * 0.01)) yards = 100 - st.ball;
        var yy = Math.min(yards, 100 - st.ball);
        inc(rb, 'ru_att'); inc(rb, 'ru_yd', yy);
        box.team[o].rushYds += yy;
        desc = short(rb) + ' runs for ' + yards + '.';
        if (st.ball + yards < 100) tackle(d);
        maybeInjure(rb, 0.006);
        if (N.chance(0.0085)) {
          inc(rb, 'fum');
          if (N.chance(0.55)) {
            var ff = pickW(def.tacklers); inc(ff, 'ff');
            L_(desc + ' FUMBLE forced by ' + short(ff) + ', ' + teamAbbr(d) + ' recovers!');
            box.team[o].to++; tick(elapsed('inb'));
            turnover(Math.min(99, st.ball + yards)); return 'turnover';
          }
        }
        if (N.chance(0.08)) kind = 'oob';
        st.lastScorer = rb;
      }

      // Penalty (simple)
      if (N.chance(0.055)) {
        if (N.chance(0.55)) { yards = Math.min(yards, 0) - 10; desc += ' PENALTY: offensive holding, 10 yards.'; box.team[o].pen++; }
        else { yards = Math.max(yards, 5); desc += ' PENALTY on defense, automatic first down.'; first = true; box.team[d].pen++; }
      }

      st.ball += yards;
      box.team[o].yds += yards;
      tick(elapsed(kind));

      if (st.ball >= 100) {
        var scorer = st.lastScorer || off.rbs[0];
        if (desc.indexOf('pass complete') >= 0) { inc(off.qb, 'pa_td'); inc(scorer, 're_td'); }
        else if (desc.indexOf('scrambles') >= 0) { inc(off.qb, 'ru_td'); scorer = off.qb; }
        else inc(scorer, 'ru_td');
        L_(desc + ' TOUCHDOWN ' + teamAbbr(o) + '!');
        return scoreTDWrap(o, scorer);
      }
      if (st.ball <= 0) {
        L_(desc + ' SAFETY!');
        score[d] += 2;
        st.poss = d; // free kick
        st.ball = N.clamp(Math.round(N.gauss(38, 6)), 25, 50); st.down = 1; st.togo = 10;
        return 'score';
      }
      st.lastScorer = null;
      if (yards >= st.togo || first) {
        st.down = 1; st.togo = Math.min(10, 100 - st.ball); box.team[o].fd++;
        L_(desc + ' First down at ' + fieldStr() + '.');
      } else {
        st.down++; st.togo -= yards;
        if (st.down > 4) {
          L_(desc + ' Turnover on downs.');
          turnover(st.ball);
          return 'turnover';
        }
        L_(desc);
      }
      return 'continue';
    }
    function scoreTDWrap(side, scorer) { scoreTD(side, scorer); return 'score'; }
    function fieldGoal(dist) {
      var off = S[st.poss], o = st.poss;
      var p = fgProb(dist, off.k.ovr);
      inc(off.k, 'fga');
      tick(5);
      if (N.chance(p)) {
        inc(off.k, 'fgm'); if (dist >= 50) inc(off.k, 'fg50');
        score[o] += 3;
        L_(short(off.k) + ' ' + dist + '-yard field goal is GOOD. ' + scoreline());
        if (!st.ot) kickoff(o); else st.otScored = true;
        return 'score';
      }
      L_(short(off.k) + ' ' + dist + '-yard field goal is NO GOOD.');
      turnover(st.ball - 7);
      st.ball = Math.max(20, st.ball);
      return 'turnover';
    }
    function punt() {
      var off = S[st.poss];
      var net = Math.round(N.gauss(41 + (off.p.ovr - 70) * 0.15, 7));
      inc(off.p, 'pu'); inc(off.p, 'pu_yd', net);
      var land = st.ball + net;
      tick(N.randInt(6, 10));
      var kicker = st.poss;
      st.poss = 1 - st.poss; st.down = 1; st.togo = 10;
      if (land >= 100) { st.ball = 20; L_(short(off.p) + ' punts into the end zone, touchback.'); }
      else { st.ball = N.clamp(100 - land, 1, 99); L_(short(off.p) + ' punts ' + net + ' yards. ' + teamAbbr(st.poss) + ' ball at ' + fieldStr() + '.'); }
      if (N.chance(0.002)) { L_('PUNT RETURN TOUCHDOWN!'); scoreTD(st.poss, pickW(S[st.poss].targets.slice(0, 3))); return 'score'; }
      void kicker;
      return 'turnover';
    }

    // ---- Game loop ----
    var firstRecv = N.chance(0.5) ? 0 : 1;
    kickoff(1 - firstRecv);
    var driveStart = { side: st.poss, ball: st.ball, q: st.q, clock: st.clock, plays: 0 };
    function endDrive(result) {
      drives.push({ side: driveStart.side, q: driveStart.q, start: driveStart.ball, plays: driveStart.plays, yds: 0, result: result });
      driveStart = { side: st.poss, ball: st.ball, q: st.q, clock: st.clock, plays: 0 };
    }
    var safety = 0;
    while (safety++ < 400) {
      var res = play();
      driveStart.plays++;
      if (res === 'score') endDrive('Score');
      else if (res === 'turnover') endDrive('Change of possession');
      if (st.ot && (res === 'score' || res === 'turnover')) {
        st.otDrives = (st.otDrives || 0) + 1;
        if (score[0] !== score[1] && st.otDrives >= 2) break;
        if (res === 'score') { st.poss = 1 - st.poss; st.ball = 35; st.down = 1; st.togo = 10; }
      }
      if (st.clock <= 0) {
        if (st.ot) {
          if (playoff && score[0] === score[1]) { st.clock = 900; continue; }
          break;
        }
        qScores[0].push(score[0]); qScores[1].push(score[1]);
        if (st.q === 2) {
          L_('--- Halftime: ' + scoreline() + ' ---');
          st.q = 3; st.clock = 900; kickoff(firstRecv); endDrive('End of half');
        } else if (st.q === 4) {
          if (score[0] !== score[1]) break;
          st.ot = true; st.q = 5; st.clock = 600; st.otDrives = 0;
          L_('--- OVERTIME ---');
          kickoff(N.chance(0.5) ? 0 : 1);
          endDrive('End of regulation');
        } else { st.q++; st.clock = 900; L_('--- End of Q' + (st.q - 1) + ' ---'); }
      }
    }
    if (st.ot) { qScores[0].push(score[0]); qScores[1].push(score[1]); }

    // Quarter-by-quarter from cumulative
    var qs = [[], []];
    for (var sd = 0; sd < 2; sd++) for (var qi = 0; qi < qScores[sd].length; qi++) qs[sd].push(qScores[sd][qi] - (qi ? qScores[sd][qi - 1] : 0));

    // Games played / started
    S.forEach(function (s) {
      s.dressed.forEach(function (p) {
        var o = ps(p); o.gp = 1; if (s.starterIds[p.id]) o.gs = 1;
      });
    });
    box.team[0].pts = score[0]; box.team[1].pts = score[1];
    return { hs: score[0], as: score[1], box: box, log: log, drives: drives, inj: inj, qs: qs, ot: st.ot };
  };

  function newTeamStats() { return { pts: 0, yds: 0, passYds: 0, rushYds: 0, plays: 0, fd: 0, to: 0, sacked: 0, pen: 0, top: 0, td: 0 }; }
})(this.NFL = this.NFL || {});
