// Coaching staffs and front offices: head coaches, offensive/defensive coordinators and GMs are persistent people
// with ages, ratings and careers. Each offseason they can retire, be fired, sit in the unemployed pool, be rehired
// by another team, or (coordinators) be promoted to head coach. Some retiring players become coaches.
(function (N) {
  'use strict';
  var S = N.Staff = {};
  var HC_STYLES = ['offensive guru', 'defensive mastermind', 'CEO type', 'players\' coach', 'disciplinarian', 'analytics-forward'];
  var ROLE_NAME = { HC: 'head coach', OC: 'offensive coordinator', DC: 'defensive coordinator', GM: 'general manager' };
  S.ROLE_NAME = ROLE_NAME;

  function L() { return N.L; }
  function seq() { var l = L(); l.staffSeq = (l.staffSeq || 0) + 1; return l.staffSeq; }
  function rnd(a, b) { return N.randInt(a, b); }
  function cl(x) { return Math.round(N.clamp(x, 45, 97)); }

  // ---------- Creation ----------
  S.add = function (o) {
    var l = L();
    l.staff = l.staff || {};
    var c = Object.assign({ id: seq(), w: 0, l: 0, t: 0, champs: 0, rings: 0, tid: -1, career: [], hcSeasons: 0 }, o);
    l.staff[c.id] = c;
    return c;
  };
  S.genCoach = function (role, opts) {
    opts = opts || {};
    var off, def, style;
    if (role === 'OC') { off = cl(N.gauss(74, 6)); def = cl(N.gauss(62, 5)); style = 'offensive coordinator'; }
    else if (role === 'DC') { def = cl(N.gauss(74, 6)); off = cl(N.gauss(62, 5)); style = 'defensive coordinator'; }
    else {
      style = N.pick(HC_STYLES);
      off = rnd(62, 80); def = rnd(62, 80);
      if (style === 'offensive guru') off = rnd(76, 88);
      if (style === 'defensive mastermind') def = rnd(76, 88);
    }
    return S.add({ name: opts.name || N.randName(), age: opts.age || rnd(role === 'HC' ? 40 : 34, role === 'HC' ? 58 : 56), role: role, off: off, def: def,
      aggr: style === 'analytics-forward' ? rnd(70, 95) : rnd(30, 78), style: style, tid: -1, generated: true });
  };
  S.genGM = function () {
    var st = N.pick(N.AI_GM_STYLES);
    return S.add(Object.assign({}, st, { name: N.randName(), age: rnd(36, 55), role: 'GM', tid: -1, generated: true, w: 0, l: 0, t: 0 }));
  };
  function startJob(c, tid, role, season) {
    c.tid = tid; c.role = role; c.since = season; c.fired = null;
    c.career = c.career || [];
    c.career.push({ tid: tid, role: role, from: season, to: null });
    var t = L().teams[tid];
    if (role === 'HC') t.hc = c; else if (role === 'OC') t.oc = c; else if (role === 'DC') t.dc = c; else if (role === 'GM') t.gm = c;
  }
  function endJob(c, season, how) {
    var last = c.career && c.career[c.career.length - 1];
    if (last && last.to == null) { last.to = season; last.how = how; }
    c.lastTid = c.tid; c.tid = how === 'retired' ? -3 : -1;
    if (how === 'fired') c.fired = season;
    if (how === 'retired') c.retired = season;
  }
  S.coaches = function (filter) { var out = [], st = L().staff || {}; for (var k in st) if (!filter || filter(st[k])) out.push(st[k]); return out; };

  // Build staffs for a new league (real HCs and GMs, generated coordinators).
  S.initLeague = function () {
    var l = L();
    l.staff = {}; l.staffSeq = 0;
    l.teams.forEach(function (t) {
      var hc = t.hc;
      var c = S.add(Object.assign({}, hc, { age: N.STAFF_AGE[hc.name] || rnd(40, 60), role: 'HC', tid: t.id, real: true }));
      c.career = [{ tid: t.id, role: 'HC', from: hc.since || l.season, to: null }];
      t.hc = c;
      var g = t.gm;
      var gm = S.add(Object.assign({}, g, { age: N.STAFF_AGE[g.name] || rnd(40, 60), role: 'GM', tid: t.id, real: true, owner: !!N.OWNER_GMS[g.name], since: g.since || l.season }));
      gm.career = [{ tid: t.id, role: 'GM', from: gm.since, to: null }];
      t.gm = gm;
      ['OC', 'DC'].forEach(function (r) { var x = S.genCoach(r); startJob(x, t.id, r, l.season); x.career[0].from = l.season - rnd(0, 3); });
    });
    // A starting pool of unemployed coaches and executives.
    for (var i = 0; i < 10; i++) S.genCoach(N.pick(['OC', 'DC']));
    for (var j = 0; j < 5; j++) S.genGM();
  };

  // Relink team pointers after loading; build staff for leagues saved before staffs existed.
  S.migrate = function (Lg) {
    var prev = N.L; N.L = Lg;
    try {
      if (!Lg.staff) {
        Lg.staff = {}; Lg.staffSeq = 0;
        Lg.teams.forEach(function (t) {
          var hc = S.add(Object.assign({}, t.hc, { age: t.hc.age || N.STAFF_AGE[t.hc.name] || rnd(40, 60), role: 'HC', tid: t.id }));
          hc.career = [{ tid: t.id, role: 'HC', from: hc.since || Lg.season, to: null }];
          t.hc = hc;
          var gm = S.add(Object.assign({}, t.gm, { age: N.STAFF_AGE[t.gm.name] || rnd(40, 60), role: 'GM', tid: t.id, owner: !!N.OWNER_GMS[t.gm.name] }));
          gm.since = gm.since || Lg.season; gm.career = [{ tid: t.id, role: 'GM', from: gm.since, to: null }];
          t.gm = gm;
          ['OC', 'DC'].forEach(function (r) { startJob(S.genCoach(r), t.id, r, Lg.season); });
        });
        (Lg.coachPool || []).forEach(function (c) {
          if (c.hired) return;
          var x = S.add({ name: c.name, age: c.age || rnd(45, 60), role: 'HC', off: c.off, def: c.def, aggr: c.aggr, style: c.style, w: c.w || 0, l: c.l || 0, t: c.t || 0, champs: c.champs || 0, rings: c.rings || 0, tid: -1, lastTid: c.lastTid, fired: Lg.season });
          x.career = [{ tid: c.lastTid, role: 'HC', from: c.since || Lg.season - 2, to: Lg.season, how: 'fired' }];
        });
        Lg.coachPool = [];
        for (var i = 0; i < 8; i++) S.genCoach(N.pick(['OC', 'DC']));
        for (var j = 0; j < 4; j++) S.genGM();
      } else {
        Lg.teams.forEach(function (t) {
          ['hc', 'oc', 'dc', 'gm'].forEach(function (k) { if (t[k] && t[k].id && Lg.staff[t[k].id]) t[k] = Lg.staff[t[k].id]; });
        });
      }
    } finally { N.L = prev; }
  };
  N.migrations = N.migrations || [];
  N.migrations.push(S.migrate);

  // Coaching effect used by team ratings: head coach plus coordinator.
  S.scheme = function (t) {
    var hc = t.hc || { off: 70, def: 70 };
    var off = t.oc ? hc.off * 0.5 + t.oc.off * 0.5 : hc.off;
    var def = t.dc ? hc.def * 0.5 + t.dc.def * 0.5 : hc.def;
    return { off: off, def: def };
  };

  // ---------- Retired players who go into coaching ----------
  S.playerToCoach = function (p) {
    var l = L();
    if (p.age < 29 || (p.yrsPro || 0) < 5 || p.pos === 'K' || p.pos === 'P') return;
    var base = { QB: 0.22, LB: 0.12, S: 0.1, CB: 0.08, TE: 0.08, IOL: 0.07, OT: 0.06, DT: 0.06, EDGE: 0.05, WR: 0.06, RB: 0.05 }[p.pos] || 0.04;
    if (p.ovr >= 80) base *= 1.3;
    if (!N.chance(base)) return;
    var offSide = !!N.OFF[p.pos], role = offSide ? 'OC' : 'DC';
    var c = S.add({ name: p.name, age: p.age, role: role, off: cl(offSide ? N.gauss(70, 6) : N.gauss(60, 5)), def: cl(offSide ? N.gauss(60, 5) : N.gauss(70, 6)),
      aggr: rnd(35, 80), style: role === 'OC' ? 'offensive coordinator' : 'defensive coordinator', tid: -1, exPid: p.id, exPos: p.pos, ready: l.season + 2 });
    p.coachId = c.id;
    if (p.real || p.ovr >= 78) N.news(N.pdesc(p) + ', retired after ' + ((p.yrsPro || 0) + 1) + ' seasons, is joining the coaching ranks', 'coach', p.lastTid != null ? p.lastTid : null, { pid: p.id });
  };

  // ---------- Offseason carousel ----------
  function teamRecord(t, season) { return t.seasons.find(function (s) { return s.season === season; }); }
  function winPct(c) { var g = c.w + c.l + c.t; return g ? (c.w + c.t / 2) / g : 0.5; }
  function rateHC(c) { return (c.off + c.def) / 2 + Math.max(c.off, c.def) * 0.15; }

  S.carousel = function () {
    var l = L(), season = l.season, rec = N.standings();
    var newsQ = [];
    // unit rankings this season (points scored / allowed)
    var offRank = l.teams.slice().sort(function (a, b) { return rec[b.id].pf - rec[a.id].pf; }).map(function (t) { return t.id; });
    var defRank = l.teams.slice().sort(function (a, b) { return rec[a.id].pa - rec[b.id].pa; }).map(function (t) { return t.id; });
    var champ = l.playoffs && l.playoffs.champion;

    // 1. Coordinator records and development
    l.teams.forEach(function (t) {
      var orank = offRank.indexOf(t.id) + 1, drank = defRank.indexOf(t.id) + 1;
      if (t.oc) { t.oc.lastRank = orank; t.oc.off = cl(t.oc.off + (orank <= 5 ? 1.5 : orank >= 28 ? -1.2 : 0) + (t.oc.age < 45 ? N.gauss(0.6, 1.4) : t.oc.age > 60 ? -0.8 : N.gauss(0, 1))); }
      if (t.dc) { t.dc.lastRank = drank; t.dc.def = cl(t.dc.def + (drank <= 5 ? 1.5 : drank >= 28 ? -1.2 : 0) + (t.dc.age < 45 ? N.gauss(0.6, 1.4) : t.dc.age > 60 ? -0.8 : N.gauss(0, 1))); }
      var r = rec[t.id];
      if (t.gm) { t.gm.w = (t.gm.w || 0) + r.w; t.gm.l = (t.gm.l || 0) + r.l; t.gm.t = (t.gm.t || 0) + r.t; }
      if (t.hc) t.hc.hcSeasons = (t.hc.hcSeasons || 0) + 1;
    });
    if (champ != null && l.teams[champ].gm) l.teams[champ].gm.champs = (l.teams[champ].gm.champs || 0) + 1;

    // 2. Retirements (employed and unemployed)
    S.coaches(function (c) { return c.tid !== -3; }).forEach(function (c) {
      var a = c.age || 50, p = 0;
      if (c.role === 'GM') p = a >= 72 ? 0.25 + (a - 72) * 0.08 : a >= 66 ? 0.08 : 0.01;
      else p = a >= 68 ? 0.22 + (a - 68) * 0.08 : a >= 63 ? 0.08 : a >= 58 ? 0.03 : 0.005;
      if (c.owner) p = a >= 88 ? 0.3 : 0;
      if (c.tid === -1) { p = Math.max(p, a >= 60 ? 0.35 : 0.04); if (c.fired != null && season - c.fired >= 3) p = Math.max(p, 0.5); if (c.exPid && c.ready > season) p = 0; }
      if (c.tid >= 0 && champ === c.tid && c.role === 'HC' && a >= 62) p *= 1.6; // go out on top
      if (!N.chance(p)) return;
      var tid = c.tid;
      endJob(c, season, 'retired');
      if (tid >= 0) {
        var t = l.teams[tid];
        if (c.role === 'HC') { t.hc = null; t._newRegime = true; N.news(N.teamName(tid) + ' head coach ' + c.name + ' (' + c.age + ') retires after ' + careerSpan(c) + (c.champs ? ', with ' + c.champs + ' Super Bowl title' + (c.champs > 1 ? 's' : '') + ' in this league' : '') + '. Career record: ' + c.w + '-' + c.l + (c.t ? '-' + c.t : ''), 'coach', tid); }
        else if (c.role === 'GM') { t.gm = null; N.news(N.teamName(tid) + ' GM ' + c.name + ' retires', 'front', tid); }
        else { if (c.role === 'OC') t.oc = null; else t.dc = null; }
      } else if (c.hcSeasons >= 3 || c.real) N.news('Former head coach ' + c.name + ' (' + c.age + ') has retired from coaching', 'coach', null);
    });

    // 3. Head coach firings (job security: titles, tenure, owner patience)
    l.teams.forEach(function (t) {
      var hc = t.hc; if (!hc) return;
      var last = teamRecord(t, season); if (!last) return;
      var tenure = season - hc.since + 1;
      var recent = t.seasons.filter(function (s) { return s.hc === hc.name && s.season > season - 3; });
      var pct = N.avg(recent, function (s) { return (s.w + s.t / 2) / 17; });
      var madePO = recent.some(function (s) { return s.playoff >= 0; });
      var heat = (0.5 - pct) * 3 + (madePO ? -0.6 : 0.3) + (6 - t.owner.patience) * 0.12 - (hc.champs || 0) * 0.8 - (hc.rings || 0) * 0.6;
      if (tenure <= 1) heat -= 1.6; else if (tenure === 2) heat -= 0.4;
      if (tenure > 3 && pct >= 0.5) heat -= Math.min(0.9, (tenure - 3) * 0.12);
      var pFire = N.clamp(heat * 0.62 + 0.03, 0, 0.95);
      if (last.w <= 3 && tenure >= 2 && !(hc.rings || hc.champs)) pFire = Math.max(pFire, 0.7);
      if (!N.chance(pFire)) return;
      var withTeam = t.seasons.filter(function (s) { return s.hc === hc.name; });
      var tw = N.sum(withTeam, function (s) { return s.w; }), tl = N.sum(withTeam, function (s) { return s.l; });
      N.news(N.teamName(t.id) + ' fire head coach ' + hc.name + ' after a ' + last.w + '-' + last.l + (last.t ? '-' + last.t : '') + ' season (hired ' + hc.since + (withTeam.length > 1 ? '; ' + tw + '-' + tl + ' with the team' : '') + ')', 'coach', t.id);
      endJob(hc, season, 'fired');
      t.hc = null;
      t._newRegime = true;
      // GM may go too
      var gm = t.gm;
      if (gm && !gm.owner && season - gm.since + 1 >= 3 && pct < 0.45 && N.chance(0.45)) {
        N.news(N.teamName(t.id) + ' also part ways with GM ' + gm.name, 'front', t.id);
        endJob(gm, season, 'fired'); t.gm = null;
      }
    });
    // 4. GM firings on their own (long stretches without winning)
    l.teams.forEach(function (t) {
      var gm = t.gm; if (!gm || gm.owner) return;
      var tenure = season - gm.since + 1;
      if (tenure < 3) return;
      var recent = t.seasons.filter(function (s) { return s.season > season - 4; });
      var pct = N.avg(recent, function (s) { return (s.w + s.t / 2) / 17; });
      var po = recent.filter(function (s) { return s.playoff >= 0; }).length;
      var heat = (0.45 - pct) * 3.5 - po * 0.35 - (gm.champs || 0) * 0.8 + (6 - t.owner.patience) * 0.08 - Math.max(0, tenure - 6) * 0.05;
      if (!N.chance(N.clamp(heat * 0.45, 0, 0.8))) return;
      N.news(N.teamName(t.id) + ' fire general manager ' + gm.name + ' after ' + tenure + ' seasons', 'front', t.id);
      endJob(gm, season, 'fired'); t.gm = null;
    });
    // 5. Coordinator turnover: units that collapsed, and new head coaches bringing their own staff
    l.teams.forEach(function (t) {
      [['oc', 'OC', offRank], ['dc', 'DC', defRank]].forEach(function (x) {
        var c = t[x[0]]; if (!c) return;
        var rank = x[2].indexOf(t.id) + 1, tenure = season - c.since + 1;
        var p = t._newRegime ? 0.7 : (rank >= 28 && tenure >= 2 ? 0.45 : rank >= 24 && tenure >= 3 ? 0.2 : 0);
        if (!N.chance(p)) return;
        if (!t._newRegime) N.news(N.teamName(t.id) + ' fire ' + ROLE_NAME[x[1]] + ' ' + c.name + ' (' + (x[1] === 'OC' ? 'offense' : 'defense') + ' ranked ' + N.ordinal(rank) + ' in points)', 'coach', t.id);
        endJob(c, season, 'fired'); t[x[0]] = null;
      });
    });

    // 6. Hiring: GMs first, then head coaches, then coordinators (promotions open new coordinator jobs).
    S.fillGMs(season);
    S.fillHCs(season, rec, offRank, defRank);
    S.fillCoordinators(season);
    l.teams.forEach(function (t) { delete t._newRegime; });

    // 7. Age everyone, and keep the unemployed pool a sensible size
    S.coaches(function (c) { return c.tid !== -3; }).forEach(function (c) { c.age = (c.age || 50) + 1; });
    var pool = S.coaches(function (c) { return c.tid === -1; }).sort(function (a, b) { return poolValue(b) - poolValue(a); });
    pool.slice(90).forEach(function (c) { endJob(c, season, 'retired'); });
    // forget long-retired generated nobodies
    S.coaches(function (c) { return c.tid === -3 && c.generated && !c.hcSeasons && season - (c.retired || season) > 3; }).forEach(function (c) { delete l.staff[c.id]; });
    void newsQ;
  };
  function careerSpan(c) { var n = c.hcSeasons || 0; return n ? n + ' season' + (n > 1 ? 's' : '') + ' as a head coach' : 'his coaching career'; }
  function poolValue(c) { return (c.role === 'GM' ? 70 : Math.max(c.off, c.def)) - Math.max(0, (c.age || 50) - 55) + (c.hcSeasons ? 3 : 0); }
  function recentlyFiredBy(c, tid, season) { return (c.career || []).some(function (j) { return j.tid === tid && j.how === 'fired' && season - j.to < 4; }); }

  S.fillGMs = function (season) {
    var l = L();
    l.teams.filter(function (t) { return !t.gm; }).forEach(function (t) {
      var cands = S.coaches(function (c) { return c.role === 'GM' && c.tid === -1 && !recentlyFiredBy(c, t.id, season); });
      cands = cands.concat([S.genGM(), S.genGM(), S.genGM()]);
      cands.forEach(function (c) { var g = c.w + c.l; c._sc = 60 + (g ? (winPct(c) - 0.5) * 40 : N.gauss(0, 6)) + (c.champs || 0) * 6 - Math.max(0, (c.age || 50) - 62) * 2 + N.rand() * 10; });
      cands.sort(function (a, b) { return b._sc - a._sc; });
      var pick = cands[0];
      var was = pick.career && pick.career.length;
      startJob(pick, t.id, 'GM', season + 1);
      N.news(N.teamName(t.id) + ' hire ' + pick.name + ' as general manager (' + pick.style + (was ? '; formerly ' + lastJobText(pick) : '') + ')', 'front', t.id);
    });
  };
  function lastJobText(c) {
    var j = (c.career || []).filter(function (x) { return x.to != null; }).slice(-1)[0];
    return j ? ROLE_NAME[j.role] + ' of the ' + N.L.teams[j.tid].name : '';
  }

  S.fillHCs = function (season, rec, offRank, defRank) {
    var l = L();
    N.shuffle(l.teams.filter(function (t) { return !t.hc; })).forEach(function (t) {
      var cands = [];
      // former head coaches (rehires), not by the team that just fired them
      S.coaches(function (c) { return c.tid === -1 && c.hcSeasons > 0 && c.role !== 'GM' && !recentlyFiredBy(c, t.id, season) && (c.age || 50) <= 68; })
        .forEach(function (c) { cands.push({ c: c, sc: rateHC(c) + 4 + (c.champs || 0) * 4 + (winPct(c) - 0.5) * 20 - Math.max(0, (c.age || 50) - 62) * 1.5 + N.gauss(0, 4), how: 'rehire' }); });
      // coordinators around the league (promotion), including the team's own
      l.teams.forEach(function (o) {
        [o.oc, o.dc].forEach(function (c) {
          if (!c || c.tid !== o.id) return;
          var spec = c.role === 'OC' ? c.off : c.def;
          if (spec < 76 && o.id !== t.id) return;
          var unit = c.role === 'OC' ? offRank.indexOf(o.id) + 1 : defRank.indexOf(o.id) + 1;
          cands.push({ c: c, sc: spec * 0.85 + (c.role === 'OC' ? c.def : c.off) * 0.15 + 5 + (unit <= 5 ? 4 : unit <= 10 ? 2 : 0) + (o.id === t.id ? 2 : 0) - Math.max(0, (c.age || 50) - 58) + N.gauss(0, 3), how: 'promote', from: o.id });
        });
      });
      // unemployed coordinators and outsiders (college coaches)
      S.coaches(function (c) { return c.tid === -1 && !c.hcSeasons && c.role !== 'GM' && (!c.ready || c.ready <= season); }).forEach(function (c) {
        cands.push({ c: c, sc: Math.max(c.off, c.def) * 0.85 + Math.min(c.off, c.def) * 0.15 + 4 + N.gauss(0, 3), how: 'promote' });
      });
      for (var i = 0; i < 2; i++) { var g = S.genCoach('HC'); g.college = true; cands.push({ c: g, sc: rateHC(g) + N.gauss(0, 4), how: 'college' }); }
      cands.sort(function (a, b) { return b.sc - a.sc; });
      var pick = cands[N.chance(0.6) ? 0 : N.chance(0.6) ? 1 : 2] || cands[0];
      var c = pick.c, fromTid = c.tid;
      if (fromTid >= 0) {
        var ft = l.teams[fromTid];
        endJob(c, season, 'promoted');
        if (ft.oc === c) ft.oc = null; if (ft.dc === c) ft.dc = null;
      }
      var oldRole = c.role;
      if (c.role !== 'HC') { c.style = c.role === 'OC' ? (c.off >= 80 ? 'offensive guru' : N.pick(['players\' coach', 'offensive guru', 'analytics-forward'])) : (c.def >= 80 ? 'defensive mastermind' : N.pick(['disciplinarian', 'defensive mastermind', 'CEO type'])); }
      startJob(c, t.id, 'HC', season + 1);
      var why = pick.how === 'rehire' ? 'former ' + lastJobText(c) + ', ' + c.w + '-' + c.l + ' career record' :
        fromTid >= 0 ? (fromTid === t.id ? 'promoted from ' + ROLE_NAME[oldRole] : N.teamName(fromTid) + ' ' + ROLE_NAME[oldRole]) :
        c.exPid ? 'former ' + (c.exPos || '') + ' and ex-' + ROLE_NAME[oldRole] : c.college ? 'college head coach' : 'former ' + ROLE_NAME[oldRole];
      N.news(N.teamName(t.id) + ' hire ' + c.name + ' as head coach (' + why + ')', 'coach', t.id, c.exPid ? { pid: c.exPid } : null);
      t._newRegime = true;
    });
  };

  S.fillCoordinators = function (season) {
    var l = L();
    for (var pass = 0; pass < 3; pass++) {
      l.teams.forEach(function (t) {
        ['OC', 'DC'].forEach(function (role) {
          var key = role.toLowerCase();
          if (t[key]) return;
          var cands = S.coaches(function (c) {
            if (c.tid !== -1 || c.role === 'GM' || (c.ready && c.ready > season)) return false;
            if (recentlyFiredBy(c, t.id, season)) return false;
            var spec = role === 'OC' ? c.off : c.def;
            if (c.hcSeasons && !N.chance(0.5)) return false; // some ex-head coaches take coordinator jobs
            return spec >= 62;
          });
          cands.push(S.genCoach(role), S.genCoach(role));
          cands.forEach(function (c) { c._sc = (role === 'OC' ? c.off : c.def) + (c.hcSeasons ? 2 : 0) - Math.max(0, (c.age || 50) - 62) + N.gauss(0, 3); });
          cands.sort(function (a, b) { return b._sc - a._sc; });
          var c = cands[0];
          var wasHC = c.hcSeasons > 0;
          startJob(c, t.id, role, season + 1);
          if (wasHC || c.exPid || c.real) N.news(N.teamName(t.id) + ' name ' + c.name + ' ' + ROLE_NAME[role] + (wasHC ? ' (former head coach)' : c.exPid ? ' (former ' + (c.exPos || 'player') + ')' : ''), 'coach', t.id, c.exPid ? { pid: c.exPid } : null);
        });
      });
    }
  };
})(this.NFL = this.NFL || {});
