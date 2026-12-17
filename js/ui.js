// UI: hash-routed views, sim controls, save management. Plain DOM + template strings.
(function (N) {
  'use strict';
  var U = N.UI = {};
  var $ = function (s) { return document.querySelector(s); };
  var E = N.esc;
  var busy = false;
  U.settings = { autosave: true };
  try { var st = JSON.parse(localStorage.getItem('nflsim:ui') || '{}'); Object.assign(U.settings, st); } catch (e) { /* ignore */ }
  function saveUISettings() { try { localStorage.setItem('nflsim:ui', JSON.stringify(U.settings)); } catch (e) { /* ignore */ } }

  // ---------- Small render helpers ----------
  function team(tid) { return N.L.teams[tid]; }
  function chip(tid, full) {
    var t = team(tid);
    if (!t) return '<span class="dim">FA</span>';
    return '<a class="chip" href="#/team/' + tid + '"><span class="sw" style="background:' + t.colors[0] + ';box-shadow:inset -4px 0 0 ' + t.colors[1] + '"></span>' + E(full ? t.city + ' ' + t.name : t.abbr) + '</a>';
  }
  // Player link with his current rating beside the name (pass false where the table already has an OVR column).
  function plink(p, showOvr) {
    if (!p) return '-';
    var r = showOvr === false || p.tid === -2 || p.fake ? '' : ' <span class="prate ' + ovrCls(p.ovr) + '">' + p.ovr + '</span>';
    return '<a href="#/player/' + p.id + '">' + E(p.name) + '</a>' + r;
  }
  function ovrCls(v) { return v >= 90 ? 'o90' : v >= 80 ? 'o80' : v >= 70 ? 'o70' : v >= 60 ? 'o60' : 'o0'; }
  function ovr(v) { var c = v >= 90 ? 'o90' : v >= 80 ? 'o80' : v >= 70 ? 'o70' : v >= 60 ? 'o60' : 'o0'; return '<span class="ovr ' + c + '">' + v + '</span>'; }
  function rec(r) { return r.w + '-' + r.l + (r.t ? '-' + r.t : ''); }
  function num(v, d) { if (v == null || v === '') return '0'; return d ? (+v).toFixed(d) : String(Math.round(v)); }
  function card(title, body, cls) { return '<div class="card ' + (cls || '') + '">' + (title ? '<h3>' + title + '</h3>' : '') + body + '</div>'; }
  function table(headers, rows, opts) {
    opts = opts || {};
    var h = '<div class="scroll' + (opts.tall ? ' tall' : '') + '"><table class="' + (opts.sortable === false ? '' : 'sortable') + '"><thead><tr>' +
      headers.map(function (x) { var n = typeof x === 'string' ? { t: x } : x; return '<th class="' + (n.num ? 'num' : '') + '">' + n.t + '</th>'; }).join('') + '</tr></thead><tbody>';
    h += rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { var hh = headers[i], isNum = hh && hh.num; return '<td class="' + (isNum ? 'num' : '') + '">' + (c == null ? '' : c) + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="' + headers.length + '" class="empty">Nothing here yet.</td></tr>';
    return h + '</tbody></table></div>';
  }
  function toast(msg) {
    var t = $('#toast'); t.innerHTML = msg; t.classList.remove('hidden');
    clearTimeout(U._tt); U._tt = setTimeout(function () { t.classList.add('hidden'); }, 3500);
  }
  U.toast = toast;
  function newsType(t) { return { tx: 'Move', sign: 'Signing', resign: 'Re-sign', extend: 'Extension', tag: 'Tag', option: 'Option', trade: 'Trade', release: 'Release', restructure: 'Restructure', injury: 'Injury', award: 'Award', champ: 'Champion', record: 'Record', coach: 'Coaching', front: 'Front office', draft: 'Draft', game: 'Game', perf: 'Big game', retire: 'Retired', league: 'League', player: 'Camp', news: 'News' }[t] || t; }
  function newsList(items) {
    if (!items.length) return '<div class="empty">No news yet.</div>';
    return items.map(function (n) {
      var txt = E(n.text);
      if (n.gid) txt = '<a href="#/game/' + n.gid + '">' + txt + '</a>';
      else if (n.pid && N.L.players[n.pid]) txt = '<a href="#/player/' + n.pid + '" style="color:inherit">' + txt + '</a>';
      return '<div class="news-item"><div class="news-when">' + n.season + ' · ' + E(n.when) + '</div><div class="news-type t-' + n.type + '">' + newsType(n.type) + '</div><div>' + txt + '</div></div>';
    }).join('');
  }
  function allPlayers() { var P = N.L.players, out = []; for (var k in P) out.push(P[k]); return out; }
  function pAge(p) { return p.age; }

  // ---------- Top bar & controls ----------
  function phaseText() {
    var L = N.L;
    var p = N.PHASES[L.phase];
    if (L.phase === 'regular') p += ' · Week ' + L.week + ' of 18' + (L.week <= N.TRADE_DEADLINE_WEEK ? ' · Trade deadline after Wk ' + N.TRADE_DEADLINE_WEEK : '');
    if (L.phase === 'playoffs') p += ' · ' + N.ROUND_NAMES[L.playoffs.round];
    if (L.phase === 'fa') p += ' · ' + N.FA_DAYS[L.faDay];
    if (L.phase === 'draft' && L.draft) p += ' · Pick ' + Math.min(L.draft.idx + 1, L.draft.picks.length) + ' of ' + L.draft.picks.length;
    return p;
  }
  var SIMS = {
    deadline: { label: 'Sim to Trade Deadline', until: function (L) { return L.phase === 'regular' && L.week > N.TRADE_DEADLINE_WEEK; }, show: function (L) { return L.phase === 'preseason' || (L.phase === 'regular' && L.week <= N.TRADE_DEADLINE_WEEK); } },
    playoffs: { label: 'Sim to Playoffs', until: function (L) { return L.phase === 'playoffs'; }, show: function (L) { return L.phase === 'preseason' || L.phase === 'regular'; } },
    champion: { label: 'Sim Through Super Bowl', until: function (L) { return L.phase === 'awards'; }, show: function (L) { return L.phase === 'preseason' || L.phase === 'regular' || L.phase === 'playoffs'; } },
    fa: { label: 'Sim to Free Agency', until: function (L) { return L.phase === 'fa'; }, show: function (L) { return L.phase === 'awards' || L.phase === 'resign'; } },
    draft: { label: 'Sim to Draft', until: function (L) { return L.phase === 'draft'; }, show: function (L) { return L.phase === 'awards' || L.phase === 'resign' || L.phase === 'fa'; } },
    nextseason: { label: 'Sim to Next Season', until: function (L, s0) { return L.phase === 'preseason' && L.season > s0; }, show: function () { return true; } }
  };
  function renderTop() {
    var L = N.L;
    if (!L) { $('#phaseInfo').innerHTML = '<div class="season">No league loaded</div>'; $('#controls').innerHTML = ''; return; }
    $('#phaseInfo').innerHTML = '<div class="season">' + L.season + ' Season <span class="muted" style="font-weight:400;font-size:13px">· ' + E(L.name) + '</span></div><div class="phase">' + phaseText() + '</div>';
    var h = '';
    if (L.phase === 'draft') {
      h += '<button data-act="draft-pick">Next Pick</button><button class="primary" data-act="advance">Next Round</button><button data-act="draft-all">Finish Draft</button>';
    } else {
      h += '<button class="primary" data-act="advance">' + E(N.advanceLabel()) + '</button>';
    }
    h += '<select id="simTo"><option value="">Sim ahead…</option>';
    Object.keys(SIMS).forEach(function (k) { if (SIMS[k].show(L)) h += '<option value="' + k + '">' + SIMS[k].label + '</option>'; });
    h += '<option value="years3">Sim 3 Seasons</option><option value="years10">Sim 10 Seasons</option></select>';
    h += '<button data-act="quicksave" title="Save to current slot">Save</button>';
    $('#controls').innerHTML = h;
    storyBadge();
    $('#sideFoot').innerHTML = (L.slotId ? 'Slot: ' + E(L.name) : 'Unsaved league') + '<br>' + (U.settings.autosave ? 'Autosave on' : 'Autosave off');
  }

  function nextFrame() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function overlay(on, text, frac) {
    var o = $('#overlay');
    if (on) { o.classList.remove('hidden'); $('#overlayText').textContent = text || 'Simulating…'; $('#overlayBar').style.width = Math.round((frac || 0) * 100) + '%'; }
    else o.classList.add('hidden');
  }
  // Run advance steps until predicate is true. est = estimated steps for progress bar.
  U.run = async function (until, est, mode) {
    if (busy || !N.L) return;
    busy = true;
    var L0season = N.L.season, steps = 0, ok = true;
    var L0 = N.L, before = { newsId: L0.newsId, phase: L0.phase, week: L0.week, season: L0.season, faDay: L0.faDay, trades: (L0.tradeLog || []).length, draftIdx: L0.draft ? L0.draft.idx : 0, round: L0.playoffs ? L0.playoffs.round : 0 };
    try {
      do {
        overlay(true, 'Simulating: ' + phaseText(), est ? steps / est : 0);
        await nextFrame();
        N.advance(mode);
        steps++;
        if (steps > 2000) break;
      } while (until && !until(N.L, L0season));
    } catch (e) {
      console.error(e); ok = false;
      toast('<span class="bad">Simulation error:</span> ' + E(e.message));
    }
    if (ok && steps === 1 && !until && N.L === L0) N.Story.afterStep(before, mode);
    overlay(false);
    busy = false;
    if (U.settings.autosave && N.L.slotId) await quickSave(true);
    renderTop();
    route();
  };
  function estSteps(k) {
    var L = N.L;
    var toPO = L.phase === 'preseason' ? 19 : L.phase === 'regular' ? 19 - L.week : 0;
    if (k === 'deadline') return Math.max(1, N.TRADE_DEADLINE_WEEK + 1 - (L.week || 0));
    if (k === 'playoffs') return toPO;
    if (k === 'champion') return toPO + 4;
    return 30;
  }
  U.quickSave = function (silent) { return quickSave(silent); };
  U.isBusy = function () { return busy; };
  // A story finished writing: save it if autosave is on and no sim is running (the sim saves at its end).
  U.storySaved = function () { if (U.settings.autosave && N.L && N.L.slotId && !busy) quickSave(true); };
  async function quickSave(silent) {
    var L = N.L;
    if (!L) return;
    if (!L.slotId) L.slotId = N.Save.newId();
    try { await N.Save.write(L.slotId, L.name); if (!silent) toast('Saved <b>' + E(L.name) + '</b>'); }
    catch (e) { toast('<span class="bad">Save failed:</span> ' + E(e.message)); }
    renderTop();
  }

  document.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-menu]')) { document.body.classList.toggle('nav-open'); return; }
    if (ev.target.closest('#backBtn')) { U.back(); return; }
    if (ev.target.closest('#nav a')) document.body.classList.remove('nav-open');
    var b = ev.target.closest('[data-act]');
    if (b) {
      var act = b.getAttribute('data-act');
      if (act === 'advance') { var L = N.L; if (L.phase === 'draft') U.run(null, 0, 'round'); else U.run(null, 0); }
      else if (act === 'draft-pick') U.run(null, 0, 'pick');
      else if (act === 'draft-all') U.run(null, 0, 'all');
      else if (act === 'quicksave') quickSave(false);
      else if (U.actions[act]) U.actions[act](b, ev);
      return;
    }
    var th = ev.target.closest('table.sortable th');
    if (th) sortTable(th);
    var gc = ev.target.closest('[data-game]');
    if (gc) location.hash = '#/game/' + gc.getAttribute('data-game');
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'simTo') {
      var k = ev.target.value; ev.target.value = '';
      if (!k) return;
      if (k === 'years3' || k === 'years10') {
        var n = k === 'years3' ? 3 : 10, s0 = N.L.season;
        U.run(function (L) { return L.phase === 'preseason' && L.season >= s0 + n; }, n * 40, 'all');
      } else U.run(SIMS[k].until, estSteps(k), 'all');
    }
    var f = ev.target.closest('[data-filter]');
    if (f) route();
  });
  function sortTable(th) {
    var tbl = th.closest('table'), idx = Array.prototype.indexOf.call(th.parentNode.children, th);
    var asc = th.getAttribute('data-dir') !== 'asc';
    Array.prototype.forEach.call(th.parentNode.children, function (x) { x.removeAttribute('data-dir'); });
    th.setAttribute('data-dir', asc ? 'asc' : 'desc');
    var tb = tbl.tBodies[0], rows = Array.prototype.slice.call(tb.rows);
    function val(r) { var c = r.cells[idx]; if (!c) return ''; var t = c.getAttribute('data-v') || c.textContent.trim().replace(/[$,M%]/g, ''); var n = parseFloat(t); return isNaN(n) ? t.toLowerCase() : n; }
    rows.sort(function (a, b) { var x = val(a), y = val(b); if (x < y) return asc ? -1 : 1; if (x > y) return asc ? 1 : -1; return 0; });
    if (typeof val(rows[0]) === 'number' && !th.hasAttribute('data-firstclick')) { rows.reverse(); th.setAttribute('data-firstclick', 1); th.setAttribute('data-dir', asc ? 'desc' : 'asc'); }
    rows.forEach(function (r) { tb.appendChild(r); });
  }

  // ---------- Router ----------
  U.actions = {};
  // Navigation trail for the Back button (the Home Screen app has no browser back button).
  var trail = [], scrollMem = {}, goingBack = false;
  var PAGE_NAMES = { home: 'Dashboard', standings: 'Standings', schedule: 'Schedule', playoffs: 'Playoffs', teams: 'Teams', team: 'Team', power: 'Power Rankings', leaders: 'Stat Leaders', players: 'Player Search', freeagents: 'Free Agents', news: 'News', newsroom: 'Newsroom', trades: 'Trade Log', draft: 'Draft', history: 'League History', records: 'Records', saves: 'Saves', player: 'Player', game: 'Box Score', coaches: 'Coaches' };
  function pageLabel(h) {
    var parts = h.split('/'), name = parts[0] || 'home', L = N.L;
    if (L && name === 'team' && L.teams[+parts[1]]) return L.teams[+parts[1]].name;
    if (L && name === 'player' && L.players[+parts[1]]) return L.players[+parts[1]].name;
    return PAGE_NAMES[name] || 'Back';
  }
  function renderBack() {
    var b = $('#backBtn'); if (!b) return;
    if (trail.length) { b.style.display = ''; b.innerHTML = '‹ <span class="back-label">' + E(pageLabel(trail[trail.length - 1])) + '</span>'; }
    else b.style.display = 'none';
  }
  U.back = function () { if (!trail.length) return; goingBack = true; location.hash = '#/' + trail.pop(); };
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    var name = parts[0] || 'home';
    document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === name); });
    if (!N.L && name !== 'saves') { renderWelcome(); return; }
    var fn = V[name] || V.home;
    var v = $('#view');
    var sc = v.scrollTop, same = U._lastRoute === h;
    if (U._lastRoute != null && !same) {
      scrollMem[U._lastRoute] = sc;
      if (goingBack) { /* trail already popped */ }
      else if (trail[trail.length - 1] === h) { trail.pop(); goingBack = true; } // browser/OS back gesture
      else { trail.push(U._lastRoute); if (trail.length > 40) trail.shift(); }
    }
    try { v.innerHTML = fn(parts.slice(1)); }
    catch (e) { console.error(e); v.innerHTML = card('Error', '<pre>' + E(e.stack) + '</pre>'); }
    v.scrollTop = same ? sc : goingBack && scrollMem[h] != null ? scrollMem[h] : 0;
    goingBack = false;
    U._lastRoute = h;
    renderBack();
    if (V['_after_' + name]) V['_after_' + name](parts.slice(1));
  }
  U.route = route;
  window.addEventListener('hashchange', function () { document.body.classList.remove('nav-open'); route(); });
  // Ask the browser to keep saves even when storage is low (Safari can otherwise clear site data).
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  var V = {};

  // ---------- Welcome ----------
  function renderWelcome() {
    renderTop();
    N.Save.list().then(function (saves) {
      var last = N.Save.lastId();
      var h = '<div class="welcome"><div class="card"><h1>Front Office: NFL League Simulator</h1>' +
        '<p class="muted">Start from the real 2026 league with ' + 'real rosters, contracts, coaches and draft classes. 32 AI front offices handle free agency, the draft, trades, cuts, extensions and coaching changes while you watch and advance the calendar.</p>' +
        '<div class="row" style="margin:14px 0"><input type="text" id="newName" value="My League" placeholder="League name"> <input type="number" id="newSeed" placeholder="Seed (optional)" style="width:150px"> <button class="primary" data-act="newLeague">Start 2026 League</button></div>';
      if (saves.length) {
        h += '<h3 style="margin-top:18px">Saved leagues</h3>' + table(['League', 'Season', 'Phase', 'Saved', ''], saves.map(function (s) {
          return [E(s.name) + (s.id === last ? ' <span class="badge good">last played</span>' : ''), s.season, E(s.phase), new Date(s.updated).toLocaleString(), '<button class="small primary" data-act="load" data-id="' + E(s.id) + '">Load</button>'];
        }), { sortable: false });
      }
      h += '<div class="row" style="margin-top:14px"><label class="btn">Import save file <input type="file" id="importFile" accept=".json" style="display:none"></label></div>';
      h += '<p class="dim" style="margin-top:14px;font-size:12px">Real-world data: 2026 projected starters, key backups, kickers/punters and the 2026 draft (rounds 1–2) for all 32 teams, 2026 head coaches and GMs, and 2025 standings (used for the schedule formula). Ratings and most contract numbers are estimates. Remaining roster spots are generated players.</p></div></div>';
      $('#view').innerHTML = h;
      var fi = $('#importFile'); if (fi) fi.onchange = importHandler;
    });
  }
  function importHandler(ev) {
    var f = ev.target.files[0]; if (!f) return;
    N.Save.importFile(f).then(function () { toast('Imported.'); location.hash = '#/'; renderTop(); route(); })
      .catch(function (e) { toast('<span class="bad">Import failed:</span> ' + E(e.message)); });
  }
  U.actions.newLeague = function () {
    var name = ($('#newName') && $('#newName').value.trim()) || 'My League';
    var seedV = $('#newSeed') && $('#newSeed').value;
    overlay(true, 'Building the 2026 league…', 0.3);
    setTimeout(function () {
      try {
        N.newLeague({ name: name, seed: seedV ? (+seedV | 0) : undefined });
        N.L.slotId = N.Save.newId();
        quickSave(true);
      } catch (e) { console.error(e); toast('<span class="bad">Error:</span> ' + E(e.message)); }
      overlay(false);
      location.hash = '#/';
      renderTop(); route();
    }, 30);
  };
  U.actions.load = function (b) {
    N.Save.load(b.getAttribute('data-id')).then(function () { toast('Loaded <b>' + E(N.L.name) + '</b>'); location.hash = '#/'; renderTop(); route(); })
      .catch(function (e) { toast('<span class="bad">Load failed:</span> ' + E(e.message)); });
  };

  // ---------- Dashboard ----------
  V.home = function () {
    var L = N.L, st = N.standings();
    var h = '<div class="grid g3">';
    // Left: what's happening
    var hdr = '';
    if (L.phase === 'preseason') hdr = 'Training camp is open. Rosters are set at 53. Press <b>Start Regular Season</b> to kick off Week 1.';
    else if (L.phase === 'regular') hdr = 'Week ' + L.week + ' is up next. Trades are ' + (L.week <= N.TRADE_DEADLINE_WEEK ? 'open until after Week ' + N.TRADE_DEADLINE_WEEK : 'closed until the offseason') + '.';
    else if (L.phase === 'playoffs') hdr = 'Playoffs: ' + N.ROUND_NAMES[L.playoffs.round] + ' is next. <a href="#/playoffs">View bracket</a>.';
    else if (L.phase === 'awards') { var hs = L.history[L.history.length - 1]; hdr = '🏆 ' + chip(hs.champ, true) + ' are champions. Awards are in; coaching changes have been made. Next: re-signing and franchise tags.'; }
    else if (L.phase === 'resign') hdr = 'Teams have made re-signing, extension, fifth-year option and franchise tag decisions. Next: the new league year and free agency.';
    else if (L.phase === 'fa') hdr = 'Free agency, ' + N.FA_DAYS[L.faDay] + ' is next. <a href="#/freeagents">Best available</a>.';
    else if (L.phase === 'draft') hdr = 'The draft is live. <a href="#/draft">Draft board</a>.';
    else if (L.phase === 'postdraft') hdr = 'The draft is complete and UDFAs have signed. Next: progression in training camp and the new schedule.';
    h += '<div style="grid-column: span 2">' + card('Status', '<div>' + hdr + '</div>');
    // Last week's games
    if (L.lastWeekGames && L.lastWeekGames.length) {
      h += '<div style="height:16px"></div>' + card(L.phase === 'playoffs' || L.phase === 'awards' ? 'Latest playoff results' : 'Week ' + (L.week - 1 || 18) + ' results', gamesGrid(L.lastWeekGames.map(function (id) { return gameById(id); }).filter(Boolean)));
    }
    if (L.phase === 'regular') {
      var up = L.schedule.filter(function (g) { return g.week === L.week; });
      h += '<div style="height:16px"></div>' + card('Week ' + L.week + ' matchups', gamesGrid(up));
    }
    var lastStories = (L.stories || []).filter(function (s) { return s.status === 'done'; }).slice(-3).reverse();
    if (lastStories.length) h += '<div style="height:16px"></div>' + card('From the Newsroom', lastStories.map(function (s) { return '<div class="story-link"><a href="#/newsroom/' + s.id + '">' + E(s.title) + '</a><div class="dim">' + s.season + ' · ' + E(s.when) + ' · ' + E(s.kind) + '</div></div>'; }).join(''));
    h += '<div style="height:16px"></div>' + card('Latest news', newsList(L.news.slice(-25).reverse()));
    h += '</div><div>';
    // Right: power rankings + leaders
    var pr = N.AI.powerRank().slice(0, 12);
    h += card('Power rankings', table(['#', 'Team', 'Rec', { t: 'OVR', num: true }], pr.map(function (x, i) { return [i + 1, chip(x.tid), rec(st[x.tid]), x.r.ovr.toFixed(1)]; }), { sortable: false }), 'tight');
    h += '<div style="height:16px"></div>';
    var seasonKey = L.phase === 'regular' || L.phase === 'playoffs' || L.phase === 'preseason' ? L.season : L.season - (L.phase === 'awards' ? 0 : 1);
    if (L.phase === 'awards') seasonKey = L.season;
    var mini = [['pa_yd', 'Pass yds'], ['ru_yd', 'Rush yds'], ['re_yd', 'Rec yds'], ['sk', 'Sacks']];
    var lh = mini.map(function (m) {
      var top = leaders(seasonKey, m[0], 1)[0];
      return top ? '<div class="spread"><span class="muted">' + m[1] + '</span><span>' + plink(top.p) + ' ' + chip(top.s.tid) + ' <b>' + num(top.v) + '</b></span></div>' : '';
    }).join('');
    h += card(seasonKey + ' leaders', lh || '<div class="dim">No games yet.</div>');
    if (L.history.length) {
      var last = L.history[L.history.length - 1];
      h += '<div style="height:16px"></div>' + card('Last champion', '<div class="spread"><span>' + chip(last.champ, true) + '</span><span class="muted">' + last.season + ' · ' + last.sbScore.join('-') + ' over ' + chip(last.runnerUp) + '</span></div>' + (last.awards.mvp ? '<div class="muted" style="margin-top:6px">MVP: ' + awardLink(last.awards.mvp) + '</div>' : ''));
    }
    h += '</div></div>';
    return h;
  };
  function awardLink(a) { if (!a) return '-'; var p = a.pid && N.L.players[a.pid]; return (p ? plink(p) : E(a.name)) + (a.pos ? ' <span class="dim">' + a.pos + '</span>' : '') + (a.tid != null ? ' ' + chip(a.tid) : ''); }
  function gameById(id) { var L = N.L; for (var i = L.schedule.length - 1; i >= 0; i--) if (L.schedule[i].id === +id) return L.schedule[i]; return null; }
  function gameLeaders(g) {
    var L = N.L, b = L.boxes[g.id]; if (!b) return '';
    var best = { pa: null, ru: null, re: null, df: null };
    for (var k in b.box.players) {
      var s = b.box.players[k];
      if ((s.pa_yd || 0) > ((best.pa && best.pa.pa_yd) || 0)) best.pa = Object.assign({ id: +k }, s);
      if ((s.ru_yd || 0) > ((best.ru && best.ru.ru_yd) || 0)) best.ru = Object.assign({ id: +k }, s);
      if ((s.re_yd || 0) > ((best.re && best.re.re_yd) || 0)) best.re = Object.assign({ id: +k }, s);
      var dv = (s.sk || 0) * 2 + (s.int || 0) * 2.5 + (s.def_td || 0) * 3;
      if (dv >= 3 && dv > ((best.df && best.df._v) || 0)) best.df = Object.assign({ id: +k, _v: dv }, s);
    }
    function nm(s) { var p = L.players[s.id]; var short = s.name.split(' '); short = short.length > 1 ? short[0][0] + '. ' + short.slice(1).join(' ') : s.name; return '<b>' + E(short) + '</b>' + (p ? ' <span class="prate ' + ovrCls(p.ovr) + '">' + p.ovr + '</span>' : '') + ' <span class="dim">' + N.teamAbbr(s.tid) + '</span>'; }
    var out = [];
    if (best.pa) out.push(nm(best.pa) + ' ' + (best.pa.pa_cmp || 0) + '/' + best.pa.pa_att + ', ' + best.pa.pa_yd + ' yds' + (best.pa.pa_td ? ', ' + best.pa.pa_td + ' TD' : '') + (best.pa.pa_int ? ', ' + best.pa.pa_int + ' INT' : ''));
    if (best.ru) out.push(nm(best.ru) + ' ' + best.ru.ru_att + ' car, ' + best.ru.ru_yd + ' yds' + (best.ru.ru_td ? ', ' + best.ru.ru_td + ' TD' : ''));
    if (best.re) out.push(nm(best.re) + ' ' + (best.re.re_rec || 0) + ' rec, ' + best.re.re_yd + ' yds' + (best.re.re_td ? ', ' + best.re.re_td + ' TD' : ''));
    if (best.df) out.push(nm(best.df) + ' ' + [best.df.sk ? best.df.sk + ' sk' : '', best.df.int ? best.df.int + ' INT' : '', best.df.def_td ? 'TD' : ''].filter(Boolean).join(', '));
    return out.length ? '<div class="gc-lead">' + out.join('<br>') + '</div>' : '';
  }
  function gamesGrid(games, opts) {
    opts = opts || {};
    if (!games.length) return '<div class="dim">No games.</div>';
    return '<div class="games">' + games.map(function (g) {
      var played = g.played, hw = g.hs > g.as, aw = g.as > g.hs;
      var lab = g.type === 'po' ? N.ROUND_NAMES[g.round] : opts.noWeek ? N.slotText(g) : 'Week ' + g.week + (g.slot ? ' · ' + (N.SLOTS[g.slot].prime ? N.SLOTS[g.slot].label : N.gameDate(g).split(',')[0] + ' ' + N.SLOTS[g.slot].time) : '');
      var line = (g.type === 'reg' || g.type === 'po') && N.gameLine ? N.lineText(g) : '';
      var cover = '';
      if (played && line && g.line != null) { var m = g.hs - g.as - g.line; cover = m === 0 ? ' push' : ' ' + N.teamAbbr(m > 0 ? g.home : g.away) + ' covers'; }
      return '<div class="game-card" ' + (played ? 'data-game="' + g.id + '"' : '') + '><div class="gc-top"><span>' + E(lab) + (g.ot ? ' · OT' : '') + '</span><span class="gc-line" title="Point spread">' + E(line) + '<span class="dim" style="font-weight:400">' + E(cover) + '</span></span></div><div class="scoreline">' +
        '<span class="' + (played ? (aw ? 'w' : 'l') : '') + '">' + chip(g.away, true) + '</span><span class="' + (aw ? 'w' : 'l') + '">' + (played ? g.as : '') + '</span>' +
        '<span class="' + (played ? (hw ? 'w' : 'l') : '') + '">' + (g.neutral ? 'vs ' : '@ ') + chip(g.home, true) + '</span><span class="' + (hw ? 'w' : 'l') + '">' + (played ? g.hs : '') + '</span></div>' + (played ? gameLeaders(g) : '') + '</div>';
    }).join('') + '</div>';
  }
  // Games grouped by day and TV window (schedule page).
  function gamesByDay(games) {
    var groups = [];
    games.forEach(function (g) {
      var d = N.gameDate(g), S = N.SLOTS[g.slot] || {}, key = d + '|' + (S.prime ? g.slot : 'day');
      var grp = groups.find(function (x) { return x.key === key; });
      if (!grp) groups.push(grp = { key: key, date: d, tv: S.prime ? S.label : g.slot === 'SAT' ? '' : '', games: [] });
      grp.games.push(g);
    });
    return groups.map(function (x) { return '<div class="day-h">' + E(x.date || 'TBD') + (x.tv ? '<span class="tv">' + E(x.tv) + '</span>' : '') + '</div>' + gamesGrid(x.games, { noWeek: true }); }).join('');
  }

  // ---------- Standings ----------
  V.standings = function () {
    var L = N.L, st = N.standings();
    var h = '<h1>' + L.season + ' Standings</h1>';
    if (L.phase !== 'regular' && L.phase !== 'playoffs' && L.phase !== 'preseason' && L.history.length) h = '<h1>' + L.history[L.history.length - 1].season + ' Final Standings</h1><p class="muted">Standings reset when the next regular season starts.</p>' ;
    var DIVS = ['East', 'North', 'South', 'West'];
    for (var c = 0; c < 2; c++) {
      h += '<h2 style="margin-top:10px">' + (c ? 'NFC' : 'AFC') + '</h2><div class="grid g4">';
      var seeds = N.seeds(c, st);
      for (var d = 0; d < 4; d++) {
        var order = N.divisionOrder(c, d, st);
        h += card((c ? 'NFC ' : 'AFC ') + DIVS[d], table(['Team', { t: 'W-L', num: true }, { t: 'Div', num: true }, { t: 'PF', num: true }, { t: 'PA', num: true }, { t: 'Strk', num: true }], order.map(function (tid) {
          var r = st[tid], sd = seeds.indexOf(tid);
          return [chip(tid) + (sd >= 0 && (r.w + r.l + r.t) > 0 ? ' <span class="badge ' + (sd < 4 ? 'good' : 'blue') + '">' + (sd + 1) + '</span>' : ''), rec(r), r.dw + '-' + r.dl + (r.dt ? '-' + r.dt : ''), r.pf, r.pa, r.streak];
        }), { sortable: false }), 'tight');
      }
      h += '</div>';
    }
    return h;
  };

  // ---------- Schedule ----------
  V.schedule = function (args) {
    var L = N.L;
    var wk = args[0] ? +args[0] : (L.phase === 'regular' ? Math.max(1, L.week - 1 || 1) : 1);
    if (L.phase === 'regular' && !args[0]) wk = L.week > 1 ? L.week - 1 : 1;
    var h = '<div class="spread"><h1>' + L.season + ' Schedule</h1><div class="row">';
    for (var w = 1; w <= 18; w++) h += '<a class="btn' + (w === wk ? ' primary' : '') + '" style="padding:3px 8px' + (w === wk ? ';background:var(--accent2)' : '') + '" href="#/schedule/' + w + '">' + w + '</a>';
    h += '</div></div>';
    var games = L.schedule.filter(function (g) { return g.week === wk && g.type === 'reg'; });
    var bye = L.teams.filter(function (t) { return !games.some(function (g) { return g.home === t.id || g.away === t.id; }); });
    var cal = N.seasonCalendar(L.season);
    var note = wk === 1 ? 'Kickoff weekend' : wk === cal.thanksgivingWeek ? 'Thanksgiving week' : wk === cal.xmasWeek ? 'Christmas week' : wk === 18 ? 'All division games' : '';
    h += card('Week ' + wk + (note ? ' <span class="muted" style="text-transform:none;letter-spacing:0">· ' + note + '</span>' : ''), gamesByDay(games) + (bye.length ? '<div class="muted" style="margin-top:10px">Bye: ' + bye.map(function (t) { return chip(t.id); }).join(' ') + '</div>' : ''));
    return h;
  };

  // ---------- Box score / play-by-play ----------
  V.game = function (args) {
    var L = N.L, g = gameById(args[0]);
    if (!g) return card('', 'Game not found.');
    var b = L.boxes[g.id];
    var h = '<div class="hero" style="background:linear-gradient(90deg,' + team(g.away).colors[0] + '33,transparent 40%,transparent 60%,' + team(g.home).colors[0] + '33)">' +
      '<div><div class="muted">' + (g.type === 'po' ? N.ROUND_NAMES[g.round] : 'Week ' + g.week + ' · ' + E(N.gameDate(g)) + (g.slot && N.SLOTS[g.slot].prime ? ' · ' + E(N.SLOTS[g.slot].label) : '')) + ' · ' + L.season + (g.ot ? ' · Overtime' : '') + ' · Line: ' + E(N.lineText(g)) + '</div>' +
      '<div class="big">' + chip(g.away, true) + ' ' + g.as + '</div><div class="big">' + chip(g.home, true) + ' ' + g.hs + '</div></div>';
    if (g.qs) {
      h += '<div>' + table(['', 'Q1', 'Q2', 'Q3', 'Q4'].concat(g.qs[0].length > 4 ? ['OT'] : []).concat(['T']), [
        [team(g.away).abbr].concat(g.qs[1]).concat([g.as]), [team(g.home).abbr].concat(g.qs[0]).concat([g.hs])
      ], { sortable: false }) + '</div>';
    }
    h += '</div>';
    if (!b) return h + card('', '<div class="dim">Box score not kept for past seasons.</div>');
    var box = b.box;
    var ts = box.team;
    if (N.Story.ready()) h += '<div class="row" style="margin-bottom:12px"><button class="small" data-act="storyGame" data-gid="' + g.id + '">✍ Have Claude write a recap</button></div>';
    h += '<div class="grid g2">';
    h += card('Team stats', table(['', team(g.away).abbr, team(g.home).abbr], [
      ['Total yards', ts[1].yds, ts[0].yds], ['Passing', ts[1].passYds, ts[0].passYds], ['Rushing', ts[1].rushYds, ts[0].rushYds],
      ['First downs', ts[1].fd, ts[0].fd], ['Turnovers', ts[1].to, ts[0].to], ['Sacked', ts[1].sacked, ts[0].sacked], ['Penalties', ts[1].pen, ts[0].pen],
      ['Possession', mmss(ts[1].top), mmss(ts[0].top)]
    ], { sortable: false }));
    var log = L.logs[g.id];
    h += card('Play-by-play' + (log ? ' <button class="small" data-act="watch" data-gid="' + g.id + '">▶ Watch live</button>' : ''), log ? '<div class="pbp" id="pbp">' + log.map(pbpLine).join('') + '</div>' : '<div class="dim">Play-by-play is kept for the most recent week only.</div>');
    h += '</div>';
    [g.away, g.home].forEach(function (tid) {
      var pl = Object.keys(box.players).map(function (k) { var s = box.players[k]; s.id = +k; return s; }).filter(function (s) { return s.tid === tid; });
      var pass = pl.filter(function (s) { return s.pa_att; }), rush = pl.filter(function (s) { return s.ru_att; }), recv = pl.filter(function (s) { return s.re_tgt; }), def = pl.filter(function (s) { return s.tk || s.sk || s.int || s.pd; }), kick = pl.filter(function (s) { return s.fga || s.xpa || s.pu; });
      function pn(s) { var pl = L.players[s.id]; return (pl ? plink(pl) : E(s.name)) + ' <span class="dim">' + s.pos + '</span>'; }
      h += '<h2 style="margin-top:18px">' + chip(tid, true) + '</h2><div class="grid g2">';
      h += card('Passing', table(['Player', { t: 'C/A', num: true }, { t: 'Yds', num: true }, { t: 'TD', num: true }, { t: 'INT', num: true }, { t: 'Sk', num: true }],
        pass.map(function (s) { return [pn(s), (s.pa_cmp || 0) + '/' + s.pa_att, s.pa_yd || 0, s.pa_td || 0, s.pa_int || 0, s.sk_taken || 0]; })), 'tight');
      h += card('Rushing', table(['Player', { t: 'Att', num: true }, { t: 'Yds', num: true }, { t: 'Avg', num: true }, { t: 'TD', num: true }],
        rush.sort(function (a, b) { return b.ru_yd - a.ru_yd; }).map(function (s) { return [pn(s), s.ru_att, s.ru_yd || 0, ((s.ru_yd || 0) / s.ru_att).toFixed(1), s.ru_td || 0]; })), 'tight');
      h += card('Receiving', table(['Player', { t: 'Rec', num: true }, { t: 'Tgt', num: true }, { t: 'Yds', num: true }, { t: 'TD', num: true }],
        recv.sort(function (a, b) { return (b.re_yd || 0) - (a.re_yd || 0); }).map(function (s) { return [pn(s), s.re_rec || 0, s.re_tgt, s.re_yd || 0, s.re_td || 0]; })), 'tight');
      h += card('Defense & kicking', table(['Player', { t: 'Tkl', num: true }, { t: 'Sck', num: true }, { t: 'INT', num: true }, { t: 'PD', num: true }, { t: 'FG', num: true }, { t: 'XP', num: true }, { t: 'Punts', num: true }],
        def.concat(kick.filter(function (k) { return def.indexOf(k) < 0; })).sort(function (a, b) { return (b.tk || 0) + (b.sk || 0) * 3 - (a.tk || 0) - (a.sk || 0) * 3; }).slice(0, 14).map(function (s) {
          return [pn(s), s.tk || 0, s.sk || 0, s.int || 0, s.pd || 0, s.fga ? (s.fgm || 0) + '/' + s.fga : '', s.xpa ? (s.xpm || 0) + '/' + s.xpa : '', s.pu || ''];
        })), 'tight');
      h += '</div>';
    });
    return h;
  };
  function mmss(s) { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function pbpLine(l) {
    var cls = /TOUCHDOWN|GOOD\.|PICK SIX|SAFETY/.test(l) && !/NO GOOD/.test(l) ? 'td' : /INTERCEPTED|FUMBLE|Turnover on downs|NO GOOD/.test(l) ? 'to' : /^(Q\d|OT) [\d:]+ ---/.test(l) ? 'hdr' : '';
    return '<div class="' + cls + '">' + E(l) + '</div>';
  }
  U.actions.watch = function (b) {
    var gid = +b.getAttribute('data-gid'), log = N.L.logs[gid], el = $('#pbp');
    if (!log || !el) return;
    clearInterval(U._watch);
    el.innerHTML = '';
    var i = 0;
    b.textContent = 'Watching…'; b.disabled = true;
    U._watch = setInterval(function () {
      if (!document.body.contains(el) || i >= log.length) { clearInterval(U._watch); b.textContent = '▶ Watch live'; b.disabled = false; return; }
      el.insertAdjacentHTML('beforeend', pbpLine(log[i++]));
      el.scrollTop = el.scrollHeight;
    }, 220);
  };

  // ---------- Playoffs (bracket) ----------
  V.playoffs = function () {
    var L = N.L, P = L.playoffs;
    if (!P) return '<h1>Playoffs</h1>' + card('', '<div class="dim">The playoff field is set after Week 18. Current seeds are shown on the standings page.</div>');
    var season = P.season || (L.phase === 'playoffs' || L.phase === 'awards' || L.phase === 'resign' ? L.season : L.season - 1);
    var live = L.phase === 'playoffs';
    var upcoming = live ? N.playoffMatchups() : [];
    function seedOf(tid) { for (var c = 0; c < 2; c++) { var i = P.seeds[c].indexOf(tid); if (i >= 0) return i + 1; } return ''; }
    function row(tid, score, win, played) {
      if (tid == null) return '<div class="bk-row tbd"><span class="bk-seed"></span><span class="dim">TBD</span><span></span></div>';
      return '<div class="bk-row' + (played ? (win ? ' win' : ' lose') : '') + '"><span class="bk-seed">' + seedOf(tid) + '</span>' + chip(tid, true) + '<span class="bk-score">' + (played ? score : '') + '</span></div>';
    }
    function box(g, note) {
      if (!g) return '<div class="bk-game">' + row(null) + row(null) + '</div>';
      var played = !!g.played, line = N.lineText(g, g.line != null ? g.line : N.computeLine(g));
      return '<div class="bk-game' + (played ? ' played" data-game="' + g.id : '') + '">' + row(g.away, g.as, g.as > g.hs, played) + row(g.home, g.hs, g.hs > g.as, played) +
        '<div class="bk-foot">' + (played ? (g.ot ? 'Final/OT' : 'Final') : 'Line: ' + E(line)) + (note ? ' · ' + note : '') + '</div></div>';
    }
    function roundGames(c, r) {
      var gs = P.games.filter(function (g) { return g.round === r && (r === 4 || L.teams[g.home].conf === c); });
      if (!gs.length && live && P.round === r) gs = upcoming.filter(function (m) { return r === 4 || L.teams[m.home].conf === c; });
      return gs;
    }
    function col(c, r, n) {
      var gs = roundGames(c, r), h = '<div class="bk-col"><div class="bk-h">' + N.ROUND_NAMES[r] + '</div>';
      if (r === 1) h += '<div class="bk-game bye">' + row(P.seeds[c][0], '', true, false) + '<div class="bk-foot">First-round bye</div></div>';
      for (var i = 0; i < n; i++) h += box(gs[i]);
      return h + '</div>';
    }
    var h = '<h1>' + season + ' Playoffs' + (live ? '' : ' <span class="muted" style="font-size:14px;font-weight:400">· final bracket</span>') + '</h1>';
    h += '<div class="bk">';
    h += '<div class="bk-conf"><div class="bk-title">AFC</div><div class="bk-cols">' + col(0, 1, 3) + col(0, 2, 2) + col(0, 3, 1) + '</div></div>';
    var sb = roundGames(0, 4)[0];
    var champ = P.champion != null ? '<div class="bk-champ">🏆 ' + chip(P.champion, true) + '</div>' : '';
    h += '<div class="bk-sb"><div class="bk-h">Super Bowl ' + N.sbNumeral(season) + '</div>' + box(sb, sb && sb.neutral ? 'neutral site' : '') + champ + '</div>';
    h += '<div class="bk-conf nfc"><div class="bk-title">NFC</div><div class="bk-cols">' + col(1, 1, 3) + col(1, 2, 2) + col(1, 3, 1) + '</div></div>';
    h += '</div><p class="dim" style="margin-top:12px">Seeds 1–4 are division winners. The NFL reseeds after the Wild Card round: the top remaining seed hosts the lowest.</p>';
    return h;
  };

  // ---------- Teams ----------
  V.teams = function () {
    var L = N.L, st = N.standings();
    var rows = L.teams.map(function (t) {
      var r = N.teamRatings(t.id);
      return [chip(t.id, true), rec(st[t.id]), r.ovr.toFixed(1), r.off.toFixed(1), r.def.toFixed(1), coachLink(t.hc), coachLink(t.gm), '<span class="badge ' + (t.strategy === 'contend' ? 'good' : t.strategy === 'rebuild' ? 'bad' : '') + '">' + t.strategy + '</span>', '<span data-v="' + N.capSpace(t.id).toFixed(2) + '">' + N.money(N.capSpace(t.id)) + '</span>', t.titles || 0];
    });
    return '<h1>Teams</h1>' + card('', table(['Team', 'Record', { t: 'OVR', num: true }, { t: 'OFF', num: true }, { t: 'DEF', num: true }, 'Head coach', 'GM', 'Mode', { t: 'Cap space', num: true }, { t: 'Titles', num: true }], rows), 'tight');
  };
  V.power = function () {
    var L = N.L, st = N.standings();
    var pr = N.AI.powerRank();
    return '<h1>Power Rankings</h1><p class="muted">Blend of roster strength (healthy starters, coaching) and results.</p>' + card('', table(['#', 'Team', 'Record', { t: 'Score', num: true }, { t: 'QB', num: true }, { t: 'Pass O', num: true }, { t: 'Run O', num: true }, { t: 'Pass rush', num: true }, { t: 'Coverage', num: true }, { t: 'Run D', num: true }, 'Starting QB'],
      pr.map(function (x, i) {
        var qb = N.depthChart(x.tid).QB[0];
        return [i + 1, chip(x.tid, true), rec(st[x.tid]), x.score.toFixed(1), Math.round(x.r.qb), x.r.passOff.toFixed(1), x.r.runOff.toFixed(1), x.r.passRush.toFixed(1), x.r.cover.toFixed(1), x.r.runDef.toFixed(1), qb && !qb.fake ? plink(qb) : '-'];
      })), 'tight');
  };

  V.team = function (args) {
    var L = N.L, tid = +args[0], t = team(tid), tab = args[1] || 'roster';
    if (!t) return 'Team not found';
    var st = N.standings()[tid], r = N.teamRatings(tid);
    var h = '<div class="hero" style="background:linear-gradient(110deg,' + t.colors[0] + 'cc,' + t.colors[0] + '33 60%,transparent);">' +
      '<div><div class="muted">' + (t.conf ? 'NFC ' : 'AFC ') + ['East', 'North', 'South', 'West'][t.div] + '</div><div class="big">' + E(t.city + ' ' + t.name) + '</div>' +
      '<div style="margin-top:4px">HC <b>' + coachLink(t.hc) + '</b> <span class="muted">(' + E(t.hc.style) + ', since ' + t.hc.since + ')</span> · GM <b>' + coachLink(t.gm) + '</b> <span class="muted">(' + E(t.gm.style) + ')</span></div>' +
      '<div class="muted" style="margin-top:2px">OC ' + coachLink(t.oc) + ' · DC ' + coachLink(t.dc) + '</div></div>' +
      '<div class="stat-tiles"><div class="tile"><div class="v">' + rec(st) + '</div><div class="k">Record</div></div><div class="tile"><div class="v">' + r.ovr.toFixed(1) + '</div><div class="k">Team OVR</div></div>' +
      '<div class="tile"><div class="v">' + N.money(N.capSpace(tid)) + '</div><div class="k">Cap space</div></div><div class="tile"><div class="v">' + (t.titles || 0) + '</div><div class="k">Titles (sim)</div></div>' +
      '<div class="tile"><div class="v" style="text-transform:capitalize">' + t.strategy + '</div><div class="k">Mode</div></div></div></div>';
    var tabs = [['roster', 'Roster'], ['depth', 'Depth chart'], ['cap', 'Contracts & cap'], ['schedule', 'Schedule'], ['picks', 'Draft picks'], ['history', 'History'], ['news', 'Transactions']];
    h += '<div class="tabs">' + tabs.map(function (x) { return '<a href="#/team/' + tid + '/' + x[0] + '" class="' + (tab === x[0] ? 'active' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
    var players = N.teamPlayers(tid);
    if (tab === 'roster') {
      var order = N.POS;
      players.sort(function (a, b) { return order.indexOf(a.pos) - order.indexOf(b.pos) || b.ovr - a.ovr; });
      h += card(players.length + ' players', table(['Pos', 'Player', { t: 'Age', num: true }, { t: 'OVR', num: true }, { t: 'POT', num: true }, { t: 'Cap hit', num: true }, { t: 'Thru', num: true }, 'Status', 'Acquired'], players.map(function (p) {
        return [p.pos, plink(p, false) + (p.real ? '' : ' <span class="dim" title="Generated player">·</span>'), p.age, '<span data-v="' + p.ovr + '">' + ovr(p.ovr) + '</span>', p.pot, '<span data-v="' + N.capHit(p, L.season) + '">' + N.money(N.capHit(p, L.season)) + '</span>', p.contract ? p.contract.exp : '-', injTag(p), acquired(p)];
      })), 'tight');
    } else if (tab === 'depth') {
      var dc = N.depthChart(tid, true);
      h += '<div class="grid g4">' + N.POS.map(function (pos) {
        return card(N.POS_NAME[pos], dc[pos].filter(function (p) { return !p.fake; }).map(function (p, i) {
          return '<div class="spread" style="padding:3px 0;' + (i < N.STARTERS[pos] ? '' : 'opacity:.7') + '"><span>' + (i < N.STARTERS[pos] ? '<b>' : '') + plink(p, false) + (i < N.STARTERS[pos] ? '</b>' : '') + ' ' + injTag(p) + '</span>' + ovr(p.ovr) + '</div>';
        }).join('') || '<div class="dim">None</div>');
      }).join('') + '</div>';
    } else if (tab === 'cap') {
      var yrs = [L.season, L.season + 1, L.season + 2, L.season + 3, L.season + 4];
      players.sort(function (a, b) { return N.capHit(b, L.season) - N.capHit(a, L.season); });
      var rows = players.map(function (p) { return [p.pos, plink(p, false), p.age, ovr(p.ovr)].concat(yrs.map(function (y) { var c = N.capHit(p, y); return c ? '<span data-v="' + c + '">' + N.money(c) + '</span>' : '<span class="dim" data-v="0">-</span>'; })).concat([N.money(N.deadIfCut(p, L.season).cur), p.contract ? E(p.contract.type) : '']); });
      var deadRows = L.dead.filter(function (d) { return d.tid === tid && d.s >= L.season; });
      var sum = yrs.map(function (y) { return N.payroll(tid, y); });
      h += '<div class="grid g4" style="margin-bottom:16px">' + yrs.slice(0, 4).map(function (y, i) {
        var cap = N.capFor(y) + (t.carry && t.carry[y] || 0);
        return card(y + ' cap', '<div class="kv"><div>Cap</div><div>' + N.money(cap) + (y > L.season ? ' <span class="dim">(proj)</span>' : '') + '</div><div>Committed</div><div>' + N.money(sum[i]) + '</div><div>Space</div><div class="' + (cap - sum[i] < 0 ? 'bad' : 'good') + '">' + N.money(cap - sum[i]) + '</div><div>Dead money</div><div>' + N.money(N.deadFor(tid, y)) + '</div></div>');
      }).join('') + '</div>';
      h += card('Contracts', table(['Pos', 'Player', { t: 'Age', num: true }, { t: 'OVR', num: true }].concat(yrs.map(function (y) { return { t: String(y), num: true }; })).concat([{ t: 'Dead if cut', num: true }, 'Type']), rows, { tall: true }), 'tight');
      if (deadRows.length) h += '<div style="height:16px"></div>' + card('Dead money', table(['Player', 'Season', { t: 'Amount', num: true }], deadRows.map(function (d) { return [E(d.name), d.s, N.money(d.amt)]; })), 'tight');
    } else if (tab === 'schedule') {
      var gs = L.schedule.filter(function (g) { return g.home === tid || g.away === tid; });
      var byes = []; for (var bw = 1; bw <= 18; bw++) if (!gs.some(function (g) { return g.week === bw && g.type === 'reg'; })) byes.push(bw);
      var rowsS = gs.map(function (g) {
        var home = g.home === tid, opp = home ? g.away : g.home;
        var res = g.played ? ((home ? g.hs > g.as : g.as > g.hs) ? '<span class="good">W</span> ' : g.hs === g.as ? 'T ' : '<span class="bad">L</span> ') + '<a href="#/game/' + g.id + '">' + (home ? g.hs + '-' + g.as : g.as + '-' + g.hs) + '</a>' : '';
        var S = N.SLOTS[g.slot];
        return { w: g.week, r: [g.type === 'po' ? N.ROUND_NAMES[g.round] : g.week, E(N.gameDate(g)), S ? (S.prime ? '<span class="warn">' + E(S.label) + '</span>' : E(S.time + ' ET')) : '', (home ? 'vs ' : '@ ') + chip(opp, true), E(N.lineText(g)), res] };
      });
      byes.forEach(function (bw) { rowsS.push({ w: bw, r: [bw, '', '', '<span class="dim">Bye week</span>', '', ''] }); });
      rowsS.sort(function (a, b) { return a.w - b.w; });
      h += card(L.season + ' schedule', table(['Wk', 'Date', 'Time', 'Opponent', 'Line', 'Result'], rowsS.map(function (x) { return x.r; }), { sortable: false }), 'tight');
    } else if (tab === 'picks') {
      var pk = L.picks.filter(function (x) { return x.tid === tid && !x.used; }).sort(function (a, b) { return a.season - b.season || a.round - b.round; });
      var owed = L.picks.filter(function (x) { return x.orig === tid && x.tid !== tid && !x.used; });
      h += '<div class="grid g2">' + card('Picks owned', table(['Season', 'Round', 'Original team', { t: 'Pick #', num: true }], pk.map(function (x) { return [x.season, N.ordinal(x.round), x.orig === tid ? 'Own' : chip(x.orig), x.no || '']; })), 'tight') +
        card('Own picks traded away', table(['Season', 'Round', 'Owner'], owed.map(function (x) { return [x.season, N.ordinal(x.round), chip(x.tid)]; })), 'tight') + '</div>';
    } else if (tab === 'history') {
      h += card('Seasons in this league', table(['Season', 'Record', { t: 'PF', num: true }, { t: 'PA', num: true }, 'Playoffs', 'Head coach'], t.seasons.slice().reverse().map(function (s) {
        return [s.season, s.w + '-' + s.l + (s.t ? '-' + s.t : ''), s.pf, s.pa, s.playoff < 0 ? '<span class="dim">Missed</span>' : s.playoff === 5 ? '<span class="warn">🏆 Won Super Bowl</span>' : ['', 'Lost Wild Card', 'Lost Divisional', 'Lost Conf. Championship', 'Lost Super Bowl'][s.playoff] || ('Seed ' + s.seed + ' (bye)'), E(s.hc)];
      }), { sortable: false }), 'tight');
      var draftees = allPlayers().filter(function (p) { return p.draft && p.draft.tid === tid && p.draft.round && !p.draft.est && p.draft.year > 2026; }).sort(function (a, b) { return b.draft.year - a.draft.year || a.draft.pick - b.draft.pick; });
      h += '<div style="height:16px"></div>' + card('Draft picks made in the sim', table(['Year', { t: 'Pick', num: true }, 'Player', 'Pos', { t: 'OVR', num: true }, 'Now with'], draftees.map(function (p) { return [p.draft.year, p.draft.pick, plink(p, false), p.pos, ovr(p.ovr), p.tid >= 0 ? chip(p.tid) : p.tid === -3 ? 'Retired' : 'FA']; }), { tall: true }), 'tight');
    } else if (tab === 'news') {
      h += card('Transactions & news', newsList(L.news.filter(function (n) { return n.tid === tid || (n.text.indexOf(t.city + ' ' + t.name) >= 0); }).slice(-150).reverse()));
    }
    return h;
  };
  function injTag(p) { return p.inj && p.inj.weeks > 0 ? '<span class="badge bad" title="' + E(p.inj.type) + '">' + (p.inj.weeks >= 4 ? 'IR ' : 'Out ') + p.inj.weeks + 'w</span>' : ''; }
  function acquired(p) {
    if (p.draft && p.draft.tid === p.tid && p.draft.round) return '<span class="dim">Draft ' + p.draft.year + (p.draft.est ? '' : ' R' + p.draft.round) + '</span>';
    if (p.draft && p.draft.udfa && p.draft.tid === p.tid) return '<span class="dim">UDFA ' + p.draft.year + '</span>';
    var h = p.history; if (h.length > 1) { var last = h[h.length - 1]; return '<span class="dim">' + last.season + '</span>'; }
    return '';
  }

  // ---------- Player ----------
  V.player = function (args) {
    var L = N.L, p = L.players[+args[0]];
    if (!p) return card('', 'Player not found (generated players are removed from the database a couple of years after retiring).');
    var t = team(p.tid);
    var col = t ? t.colors[0] : '#333';
    var status = p.tid >= 0 ? chip(p.tid, true) : p.tid === -1 ? '<span class="badge warn">Free agent</span>' : p.tid === -2 ? '<span class="badge blue">Draft prospect</span>' : '<span class="badge">Retired ' + (p.retiredYear || '') + '</span>';
    var h = '<div class="hero" style="background:linear-gradient(110deg,' + col + 'bb,' + col + '22 60%,transparent)"><div><div class="muted">' + N.POS_NAME[p.pos] + ' · ' + E(p.college) + (p.real ? '' : ' · <span title="Generated by the simulator">generated player</span>') + '</div><div class="big">' + E(p.name) + '</div><div style="margin-top:4px">' + status + ' ' + injTag(p) + '</div>' +
      '<div class="muted" style="margin-top:6px">' + (p.draft && p.draft.round ? (p.draft.est ? 'Drafted ~' + p.draft.year : 'Drafted ' + p.draft.year + ', round ' + p.draft.round + ', pick ' + p.draft.pick + ' by ' + N.teamAbbr(p.draft.tid)) : p.draft && p.draft.udfa ? 'Undrafted free agent, ' + p.draft.year : p.tid === -2 ? p.draft.year + ' draft class' : '') + '</div></div>' +
      '<div class="stat-tiles"><div class="tile"><div class="v">' + ovr(p.ovr) + '</div><div class="k">Overall</div></div><div class="tile"><div class="v">' + (p.tid === -2 ? '?' : p.pot) + '</div><div class="k">Potential</div></div><div class="tile"><div class="v">' + p.age + '</div><div class="k">Age</div></div><div class="tile"><div class="v">' + (p.yrsPro + 1) + '</div><div class="k">Season</div></div>' +
      (p.contract ? '<div class="tile"><div class="v">' + N.money(N.capHit(p, L.season)) + '</div><div class="k">' + L.season + ' cap hit</div></div>' : p.faAsk ? '<div class="tile"><div class="v">' + N.money(p.faAsk.apy) + '</div><div class="k">Asking / yr</div></div>' : '') + '</div></div>';
    h += '<div class="grid g2">';
    if (p.contract) {
      h += card('Contract (' + E(p.contract.type) + ', signed ' + p.contract.signed + ')', table(['Season', { t: 'Cap hit', num: true }, { t: 'Guaranteed', num: true }], p.contract.years.filter(function (y) { return y.s >= L.season; }).map(function (y) { return [y.s, N.money(y.cap), N.money(y.guar)]; }), { sortable: false }) + '<div class="muted" style="margin-top:8px">Dead money if released now: ' + N.money(N.deadIfCut(p, L.season).cur) + '</div>');
    } else h += card('Contract', '<div class="dim">' + (p.tid === -2 ? 'Not yet drafted.' : 'No contract.') + '</div>');
    var aw = (p.awards || []).slice().reverse();
    h += card('Awards', aw.length ? aw.map(function (a) { return '<div class="spread"><span>' + E(a.award) + '</span><span class="muted">' + a.season + '</span></div>'; }).join('') : '<div class="dim">None yet.</div>');
    h += '</div><div style="height:16px"></div>';
    h += careerTable(p);
    var teams = []; (p.history || []).forEach(function (x) { if (!teams.length || teams[teams.length - 1].tid !== x.tid) teams.push(x); });
    h += '<div style="height:16px"></div>' + card('Team history', teams.map(function (x) { return '<span class="badge">' + x.season + '</span> ' + chip(x.tid, true); }).join(' &nbsp;→&nbsp; ') || '<div class="dim">-</div>');
    var pn = L.news.filter(function (n) { return n.pid === p.id; }).slice(-30).reverse();
    h += '<div style="height:16px"></div>' + card('News', newsList(pn));
    return h;
  };
  function careerTable(p) {
    var keys = Object.keys(p.stats).filter(function (k) { return String(k).indexOf('p') < 0; }).sort();
    if (!keys.length) return card('Career stats', '<div class="dim">No games played in this league yet' + (p.real ? ' (real pre-2026 stats are not included)' : '') + '.</div>');
    var grp = p.pos === 'QB' ? 'qb' : (p.pos === 'RB') ? 'rb' : (p.pos === 'WR' || p.pos === 'TE') ? 'wr' : (p.pos === 'K' || p.pos === 'P') ? 'k' : N.DEF[p.pos] ? 'def' : 'ol';
    var cols = {
      qb: [['GP', 'gp'], ['Cmp', 'pa_cmp'], ['Att', 'pa_att'], ['Yds', 'pa_yd'], ['TD', 'pa_td'], ['INT', 'pa_int'], ['Rate', 'rate'], ['RuYd', 'ru_yd'], ['RuTD', 'ru_td']],
      rb: [['GP', 'gp'], ['Att', 'ru_att'], ['Yds', 'ru_yd'], ['YPC', 'ypc'], ['TD', 'ru_td'], ['Rec', 're_rec'], ['RecYd', 're_yd'], ['RecTD', 're_td'], ['Fum', 'fum']],
      wr: [['GP', 'gp'], ['Tgt', 're_tgt'], ['Rec', 're_rec'], ['Yds', 're_yd'], ['Y/R', 'ypr'], ['TD', 're_td']],
      def: [['GP', 'gp'], ['Tkl', 'tk'], ['Sacks', 'sk'], ['INT', 'int'], ['PD', 'pd'], ['FF', 'ff'], ['TD', 'def_td']],
      k: [['GP', 'gp'], ['FGM', 'fgm'], ['FGA', 'fga'], ['50+', 'fg50'], ['XPM', 'xpm'], ['XPA', 'xpa'], ['Punts', 'pu'], ['P Avg', 'pavg']],
      ol: [['GP', 'gp'], ['GS', 'gs']]
    }[grp];
    function v(s, k) {
      if (k === 'rate') return s.pa_att ? passerRating(s).toFixed(1) : '-';
      if (k === 'ypc') return s.ru_att ? (s.ru_yd / s.ru_att).toFixed(1) : '-';
      if (k === 'ypr') return s.re_rec ? (s.re_yd / s.re_rec).toFixed(1) : '-';
      if (k === 'pavg') return s.pu ? (s.pu_yd / s.pu).toFixed(1) : '-';
      return s[k] || 0;
    }
    var rows = keys.map(function (k) { var s = p.stats[k]; return [k, chip(s.tid)].concat(cols.map(function (c) { return v(s, c[1]); })); });
    var tot = N.careerTotals(p);
    rows.push(['<b>Career</b>', ''].concat(cols.map(function (c) { return '<b>' + v(tot, c[1]) + '</b>'; })));
    var pkeys = Object.keys(p.stats).filter(function (k) { return String(k).indexOf('p') >= 0; }).sort();
    var h = card('Career stats (regular season)', table(['Season', 'Team'].concat(cols.map(function (c) { return { t: c[0], num: true }; })), rows, { sortable: false }), 'tight');
    if (pkeys.length) h += '<div style="height:16px"></div>' + card('Playoff stats', table(['Season', 'Team'].concat(cols.map(function (c) { return { t: c[0], num: true }; })), pkeys.map(function (k) { var s = p.stats[k]; return [k.replace('p', ''), chip(s.tid)].concat(cols.map(function (c) { return v(s, c[1]); })); }), { sortable: false }), 'tight');
    return h;
  }
  function passerRating(s) {
    var a = s.pa_att || 1;
    var c = N.clamp(((s.pa_cmp || 0) / a - 0.3) * 5, 0, 2.375), y = N.clamp(((s.pa_yd || 0) / a - 3) * 0.25, 0, 2.375), t = N.clamp((s.pa_td || 0) / a * 20, 0, 2.375), i = N.clamp(2.375 - (s.pa_int || 0) / a * 25, 0, 2.375);
    return (c + y + t + i) / 6 * 100;
  }

  // ---------- Leaders ----------
  function leaders(season, key, n, filter) {
    var out = [];
    allPlayers().forEach(function (p) {
      var s = p.stats[season]; if (!s) return;
      if (filter && !filter(p, s)) return;
      var v = key === 'rate' ? (s.pa_att >= 150 ? passerRating(s) : null) : key === 'ypc' ? (s.ru_att >= 80 ? s.ru_yd / s.ru_att : null) : s[key];
      if (v == null || v === 0) return;
      out.push({ p: p, s: s, v: v });
    });
    return out.sort(function (a, b) { return b.v - a.v; }).slice(0, n);
  }
  V.leaders = function (args) {
    var L = N.L;
    var seasons = {}; allPlayers().forEach(function (p) { Object.keys(p.stats).forEach(function (k) { if (String(k).indexOf('p') < 0) seasons[k] = 1; }); });
    var list = Object.keys(seasons).map(Number).sort(function (a, b) { return b - a; });
    var season = args[0] ? +args[0] : (list[0] || L.season);
    var h = '<div class="spread"><h1>Stat Leaders</h1><div class="row">' + list.map(function (s) { return '<a class="btn' + (s === season ? ' primary' : '') + '" href="#/leaders/' + s + '">' + s + '</a>'; }).join('') + '</div></div>';
    var cats = [['pa_yd', 'Passing yards'], ['pa_td', 'Passing TD'], ['rate', 'Passer rating (150+ att)', 1], ['ru_yd', 'Rushing yards'], ['ru_td', 'Rushing TD'], ['ypc', 'Yards per carry (80+ att)', 1], ['re_yd', 'Receiving yards'], ['re_rec', 'Receptions'], ['re_td', 'Receiving TD'], ['sk', 'Sacks'], ['int', 'Interceptions'], ['tk', 'Tackles'], ['pd', 'Passes defended'], ['ff', 'Forced fumbles'], ['fgm', 'Field goals made']];
    h += '<div class="grid g3">' + cats.map(function (c) {
      var ls = leaders(season, c[0], 10);
      return card(c[1], ls.length ? ls.map(function (x, i) { return '<div class="spread" style="padding:2px 0"><span><span class="dim">' + (i + 1) + '.</span> ' + plink(x.p) + ' ' + chip(x.s.tid) + '</span><b class="mono">' + (c[2] ? x.v.toFixed(1) : num(x.v)) + '</b></div>'; }).join('') : '<div class="dim">-</div>');
    }).join('') + '</div>';
    return h;
  };

  // ---------- Player search / free agents ----------
  function playerFilterBar(prefix, opts) {
    var f = U.filters[prefix] || (U.filters[prefix] = { pos: '', team: '', q: '', min: '' });
    var h = '<div class="row" style="margin-bottom:12px"><select data-filter="1" id="' + prefix + 'Pos"><option value="">All positions</option>' + N.POS.map(function (p) { return '<option' + (f.pos === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>';
    if (opts.team) h += '<select data-filter="1" id="' + prefix + 'Team"><option value="">All teams</option><option value="fa"' + (f.team === 'fa' ? ' selected' : '') + '>Free agents</option><option value="ret"' + (f.team === 'ret' ? ' selected' : '') + '>Retired</option>' + N.L.teams.map(function (t) { return '<option value="' + t.id + '"' + (f.team === String(t.id) ? ' selected' : '') + '>' + E(t.abbr) + '</option>'; }).join('') + '</select>';
    h += '<input type="search" id="' + prefix + 'Q" placeholder="Name…" value="' + E(f.q) + '"> <select data-filter="1" id="' + prefix + 'Real"><option value="">Real + generated</option><option value="real"' + (f.real === 'real' ? ' selected' : '') + '>Real players only</option></select></div>';
    return h;
  }
  U.filters = {};
  function readFilters(prefix) {
    var f = U.filters[prefix] || (U.filters[prefix] = {});
    var g = function (id) { var e = document.getElementById(prefix + id); return e ? e.value : undefined; };
    if (g('Pos') !== undefined) f.pos = g('Pos');
    if (g('Team') !== undefined) f.team = g('Team');
    if (g('Q') !== undefined) f.q = g('Q');
    if (g('Real') !== undefined) f.real = g('Real');
    return f;
  }
  V.players = function () {
    var f = readFilters('ps');
    var list = allPlayers().filter(function (p) {
      if (p.tid === -2) return false;
      if (f.pos && p.pos !== f.pos) return false;
      if (f.team === 'fa' && p.tid !== -1) return false;
      if (f.team === 'ret' && p.tid !== -3) return false;
      if (f.team && f.team !== 'fa' && f.team !== 'ret' && p.tid !== +f.team) return false;
      if (!f.team && p.tid === -3) return false;
      if (f.real === 'real' && !p.real) return false;
      if (f.q && p.name.toLowerCase().indexOf(f.q.toLowerCase()) < 0) return false;
      return true;
    }).sort(function (a, b) { return b.ovr - a.ovr; }).slice(0, 300);
    return '<h1>Player Search</h1>' + playerFilterBar('ps', { team: true }) + card('Top ' + list.length + ' by overall', table(['Player', 'Pos', 'Team', { t: 'Age', num: true }, { t: 'OVR', num: true }, { t: 'POT', num: true }, { t: 'Cap hit', num: true }, { t: 'Thru', num: true }, ''], list.map(function (p) {
      return [plink(p, false), p.pos, p.tid >= 0 ? chip(p.tid) : p.tid === -1 ? '<span class="badge warn">FA</span>' : '<span class="dim">Ret.</span>', p.age, '<span data-v="' + p.ovr + '">' + ovr(p.ovr) + '</span>', p.pot, N.money(N.capHit(p, N.L.season)), p.contract ? p.contract.exp : '-', injTag(p)];
    }), { tall: true }), 'tight');
  };
  V._after_players = function () { var q = $('#psQ'); if (q) { q.oninput = debounce(function () { route(); var e = $('#psQ'); if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, 250); } };
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
  V.freeagents = function () {
    var f = readFilters('fa');
    var list = allPlayers().filter(function (p) { return p.tid === -1 && (!f.pos || p.pos === f.pos) && (!f.q || p.name.toLowerCase().indexOf(f.q.toLowerCase()) >= 0) && (f.real !== 'real' || p.real); })
      .sort(function (a, b) { return b.ovr - a.ovr; }).slice(0, 250);
    return '<h1>Free Agents</h1><p class="muted">Asking prices drop as free agency goes on. Unsigned players remain available for in-season injury replacements.</p>' + playerFilterBar('fa', {}) +
      card(list.length + ' shown', table(['Player', 'Pos', { t: 'Age', num: true }, { t: 'OVR', num: true }, { t: 'POT', num: true }, 'Last team', { t: 'Asking/yr', num: true }, { t: 'Market', num: true }], list.map(function (p) {
        return [plink(p, false), p.pos, p.age, '<span data-v="' + p.ovr + '">' + ovr(p.ovr) + '</span>', p.pot, p.lastTid != null && p.lastTid >= 0 ? chip(p.lastTid) : '-', p.faAsk ? N.money(p.faAsk.apy) : '-', N.money(N.marketAPY(p.pos, p.ovr, p.age))];
      }), { tall: true }), 'tight');
  };
  V._after_freeagents = function () { var q = $('#faQ'); if (q) q.oninput = debounce(function () { route(); var e = $('#faQ'); if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, 250); };

  // ---------- News ----------
  V.news = function () {
    var L = N.L;
    var f = U.filters.news || (U.filters.news = { type: '', team: '' });
    var te = document.getElementById('newsType'); if (te) f.type = te.value;
    var tm = document.getElementById('newsTeam'); if (tm) f.team = tm.value;
    var groups = { '': 'Everything', moves: 'All transactions', trade: 'Trades', sign: 'Signings', release: 'Releases', injury: 'Injuries', draft: 'Draft', coach: 'Coaching & front office', award: 'Awards & records', game: 'Games & big performances', retire: 'Retirements' };
    var match = function (n) {
      if (f.team !== '' && f.team != null) { var t = L.teams[+f.team]; if (n.tid !== +f.team && n.text.indexOf(t.city + ' ' + t.name) < 0) return false; }
      if (!f.type) return true;
      if (f.type === 'moves') return n.tx;
      if (f.type === 'sign') return /sign|resign|extend|tag|option/.test(n.type);
      if (f.type === 'coach') return n.type === 'coach' || n.type === 'front';
      if (f.type === 'award') return /award|record|champ/.test(n.type);
      if (f.type === 'game') return n.type === 'game' || n.type === 'perf';
      return n.type === f.type;
    };
    var items = L.news.filter(match).slice(-400).reverse();
    var h = '<h1>News &amp; Transactions</h1><div class="row" style="margin-bottom:12px"><select id="newsType" data-filter="1">' + Object.keys(groups).map(function (k) { return '<option value="' + k + '"' + (f.type === k ? ' selected' : '') + '>' + groups[k] + '</option>'; }).join('') + '</select>' +
      '<select id="newsTeam" data-filter="1"><option value="">All teams</option>' + L.teams.map(function (t) { return '<option value="' + t.id + '"' + (f.team === String(t.id) ? ' selected' : '') + '>' + E(t.city + ' ' + t.name) + '</option>'; }).join('') + '</select><span class="muted">' + items.length + ' items (latest 400)</span></div>';
    return h + card('', newsList(items));
  };
  V.trades = function () {
    var L = N.L, tl = (L.tradeLog || []).map(function (t, i) { t._i = i; return t; }).reverse(), can = N.Story.ready();
    var draftDay = L.news.filter(function (n) { return n.type === 'trade' && /DRAFT-DAY/.test(n.text); }).reverse();
    function verdict(t) {
      if (t.getV == null) return '<span class="dim">—</span>';
      var r = t.giveV / Math.max(1, t.getV);
      if (r >= 0.87 && r <= 1.15) return '<span class="badge">Even</span>';
      var winner = r > 1.15 ? t.seller : t.buyer, pct = Math.round(Math.abs(r - 1) * 100);
      return '<span class="badge ' + (pct >= 25 ? 'warn' : 'blue') + '" title="Neutral trade value: ' + t.getV + ' received vs ' + t.giveV + ' sent">Edge ' + N.teamAbbr(winner) + '</span>';
    }
    return '<h1>Trade Log</h1><p class="muted">Edge = which side got more value by a neutral measure (player age, rating, position and contract; pick value by projected slot). Trades are kept within about 25–45% of even.</p>' + card('Player trades (' + tl.length + ')', table(['Season', 'When', 'Acquiring team', 'Received', 'From', 'Sent', 'Value', ''], tl.map(function (t) {
      return [t.season, E(t.when), chip(t.buyer), E(t.got.join(', ')), chip(t.seller), E(t.sent.join(', ')), verdict(t), can ? '<button class="small" data-act="storyTrade" data-i="' + t._i + '" title="Have Claude write a reaction">✍</button>' : ''];
    }), { tall: true }), 'tight') + '<div style="height:16px"></div>' + card('Draft-day pick trades', newsList(draftDay));
  };

  // ---------- Draft ----------
  V.draft = function () {
    var L = N.L, D = L.draft;
    var h = '<h1>Draft</h1>';
    var draftSeason = (L.phase === 'draft' || L.phase === 'postdraft') ? L.season : L.draftClassYear || L.season + 1;
    if (D && D.season === L.season && (L.phase === 'draft' || L.phase === 'postdraft')) {
      var res = D.results.slice().reverse();
      var onClock = !D.done && D.idx < D.picks.length ? N.pickById(D.picks[D.idx]) : null;
      h += '<div class="grid g2"><div>' + (onClock ? card('On the clock', '<div class="big" style="font-size:20px">Pick ' + onClock.no + ': ' + chip(onClock.tid, true) + (onClock.orig !== onClock.tid ? ' <span class="muted">(from ' + N.teamAbbr(onClock.orig) + ')</span>' : '') + '</div>') + '<div style="height:16px"></div>' : '') +
        card(D.season + ' draft results', table([{ t: 'Pick', num: true }, 'Rd', 'Team', 'Player', 'Pos', 'College', { t: 'OVR', num: true }, { t: 'POT', num: true }, { t: 'Pre-draft #', num: true }], res.map(function (r) {
          var p = L.players[r.pid];
          return [r.no, r.round, chip(r.tid) + (r.orig !== r.tid ? ' <span class="dim">via ' + N.teamAbbr(r.orig) + '</span>' : ''), p ? plink(p, false) : '?', p ? p.pos : '', p ? E(p.college) : '', p ? ovr(p.ovr) : '', p ? p.pot : '', r.cons];
        }), { tall: true }), 'tight') + '</div><div>';
      h += lotteryCard(D.season);
      if (!D.done) h += prospectBoard(80);
      else h += card('', 'Draft complete.');
      h += '</div></div>';
    } else {
      h += '<p class="muted">The ' + draftSeason + ' class is scouted during the season. Grades below are the consensus board; each team sees prospects through its own (noisy) scouting, so picks will surprise you.</p>';
      var order = L.draftOrder && L.draftOrder[draftSeason];
      h += '<div class="grid g2"><div>' + prospectBoard(150) + '</div><div>' + lotteryCard(draftSeason);
      if (order) {
        h += card(draftSeason + ' first round order', table([{ t: '#', num: true }, 'Original', 'Owner'], order.map(function (tid, i) {
          var pk = L.picks.find(function (x) { return x.season === draftSeason && x.round === 1 && x.orig === tid; });
          return [i + 1, chip(tid), pk && pk.tid !== tid ? chip(pk.tid) + ' <span class="badge blue">traded</span>' : chip(tid)];
        }), { sortable: false }), 'tight');
      } else {
        var pr = N.AI.powerRank().slice().reverse();
        h += card('Projected order (by current strength)', table([{ t: '#', num: true }, 'Team', 'Owner of 1st'], pr.map(function (x, i) {
          var pk = L.picks.find(function (y) { return y.season === draftSeason && y.round === 1 && y.orig === x.tid; });
          return [i + 1, chip(x.tid), pk ? chip(pk.tid) : '-'];
        }), { sortable: false }), 'tight');
      }
      h += '</div></div>';
    }
    return h;
  };
  function lotteryCard(season) {
    var L = N.L, lo = L.lottery && L.lottery[season];
    if (lo) {
      return card(season + ' draft lottery results', table([{ t: 'Pick', num: true }, 'Team', { t: 'Was', num: true }, { t: 'Odds #1', num: true }, { t: 'Odds top 4', num: true }], lo.post.map(function (tid, i) {
        var pre = lo.pre.indexOf(tid), mv = pre - i;
        return [i + 1, chip(tid, true) + (mv > 0 ? ' <span class="good">▲' + mv + '</span>' : mv < 0 ? ' <span class="bad">▼' + (-mv) + '</span>' : ''), pre + 1, (lo.first[pre] * 100).toFixed(1) + '%', (lo.topK[pre] * 100).toFixed(1) + '%'];
      }), { sortable: false }), 'tight') + '<div style="height:16px"></div>';
    }
    if (!L.settings.lottery || L.phase !== 'regular') return '';
    var st = N.standings(), inPO = {};
    [0, 1].forEach(function (c) { N.seeds(c, st).forEach(function (t) { inPO[t] = 1; }); });
    var non = L.teams.filter(function (t) { return !inPO[t.id]; }).map(function (t) { return t.id; }).sort(function (a, b) { return st[a].pct - st[b].pct || (st[a].pf - st[a].pa) - (st[b].pf - st[b].pa); });
    var odds = N.lotteryOdds(non.length);
    return card('Draft lottery odds if the season ended today', '<p class="muted" style="margin-top:0">All ' + non.length + ' non-playoff teams are in the lottery for the top 4 picks. The three worst records share the best odds; nobody falls more than 4 spots. Turn it off in Saves &amp; Settings.</p>' +
      table([{ t: '#', num: true }, 'Team', 'Record', { t: 'Odds #1', num: true }, { t: 'Odds top 4', num: true }], non.map(function (tid, i) { return [i + 1, chip(tid, true), rec(st[tid]), (odds.first[i] * 100).toFixed(1) + '%', (odds.topK[i] * 100).toFixed(1) + '%']; }), { sortable: false }), 'tight') + '<div style="height:16px"></div>';
  }
  function prospectBoard(n) {
    var pros = N.prospects().slice(0, n);
    if (!pros.length) return card('Prospects', '<div class="dim">No draft class generated yet.</div>');
    return card('Consensus big board', table([{ t: '#', num: true }, 'Prospect', 'Pos', 'College', { t: 'Age', num: true }, 'Proj. OVR', 'Ceiling'], pros.map(function (p, i) {
      var g = N.consensusGrade(p), lo = Math.round(p.ovr - 3 + (g - N.prospectTrueValue(p)) / 2), ceil = p.pot + (g - N.prospectTrueValue(p));
      var letter = ceil >= 88 ? 'A+' : ceil >= 83 ? 'A' : ceil >= 78 ? 'B+' : ceil >= 73 ? 'B' : ceil >= 68 ? 'C+' : ceil >= 63 ? 'C' : 'D';
      return [i + 1, plink(p), p.pos, E(p.college), p.age, lo + '–' + (lo + 6), letter];
    }), { tall: true }), 'tight');
  }

  // ---------- History ----------
  V.history = function (args) {
    var L = N.L, tab = args[0] || 'seasons';
    var h = '<h1>League History</h1><div class="tabs">' + [['seasons', 'Champions & awards'], ['allpro', 'All-Pro teams'], ['hof', 'Hall of Fame'], ['titles', 'Titles by team'], ['records', 'Records ›'], ['coaches', 'Coaches ›']].map(function (x) { return '<a href="' + (x[0] === 'records' ? '#/records' : x[0] === 'coaches' ? '#/coaches' : '#/history/' + x[0]) + '" class="' + (tab === x[0] ? 'active' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
    if (tab === 'seasons') {
      h += card('', table(['Season', 'Champion', 'Score', 'Runner-up', 'MVP', 'OPOY', 'DPOY', 'OROY', 'DROY', 'SB MVP', 'Coach of Year'], L.history.slice().reverse().map(function (s) {
        var a = s.awards;
        return [s.season, chip(s.champ, true), s.sbScore.join('-'), chip(s.runnerUp), awardLink(a.mvp), awardLink(a.opoy), awardLink(a.dpoy), awardLink(a.oroy), awardLink(a.droy), awardLink(a.sbmvp), a.coy ? E(a.coy.name) + ' ' + chip(a.coy.tid) : '-'];
      }), { sortable: false }), 'tight');
      if (!L.history.length) h += '<p class="muted">Complete a season to start the history book.</p>';
    } else if (tab === 'allpro') {
      h += L.history.slice().reverse().map(function (s) {
        return card(s.season + ' All-Pro first team', '<div class="grid g3">' + (s.awards.allPro || []).map(function (a) { return '<div><span class="badge">' + a.pos + '</span> ' + awardLink({ pid: a.pid, name: a.name, tid: a.tid }) + '</div>'; }).join('') + '</div>');
      }).join('<div style="height:12px"></div>') || '<p class="muted">None yet.</p>';
    } else if (tab === 'records') {
      var R = L.records;
      h += card('Single-season records', table(['Record', { t: 'Value', num: true }, 'Holder', 'Season'], Object.keys(R).map(function (k) {
        var r = R[k], p = r.pid && L.players[r.pid];
        return [E(r.label), r.v, (p ? plink(p) : E(r.name)) + (r.tid != null ? ' ' + chip(r.tid) : '') + (r.pid ? ' <span class="badge good">set in sim</span>' : ''), r.season];
      }), { sortable: false }), 'tight');
    } else if (tab === 'hof') {
      var inducted = L.hof.filter(function (x) { return x.year <= L.season; }), pending = L.hof.filter(function (x) { return x.year > L.season; });
      h += '<div class="grid g2">' + card('Inducted', table(['Class', 'Player', 'Pos', { t: 'Score', num: true }], inducted.slice().reverse().map(function (x) { var p = L.players[x.pid]; return [x.year, p ? plink(p) : E(x.name), x.pos, x.score]; })), 'tight') +
        card('Eligible soon (5-year wait)', table(['Eligible', 'Player', 'Pos', { t: 'Score', num: true }], pending.map(function (x) { var p = L.players[x.pid]; return [x.year, p ? plink(p) : E(x.name), x.pos, x.score]; })), 'tight') + '</div>';
    } else if (tab === 'titles') {
      var rows = L.teams.map(function (t) {
        var po = t.seasons.filter(function (s) { return s.playoff >= 0; }).length, w = N.sum(t.seasons, function (s) { return s.w; }), l = N.sum(t.seasons, function (s) { return s.l; });
        return [chip(t.id, true), t.titles || 0, t.seasons.filter(function (s) { return s.playoff >= 4; }).length, po, w + '-' + l, t.seasons.length ? (w / Math.max(1, w + l)).toFixed(3) : '-'];
      });
      h += card('', table(['Team', { t: 'Titles', num: true }, { t: 'SB apps', num: true }, { t: 'Playoff yrs', num: true }, 'Record', { t: 'Win %', num: true }], rows), 'tight');
    } else if (tab === 'coaches') {
      h += card('Current head coaches', table(['Team', 'Coach', 'Style', { t: 'Since', num: true }, 'Record (sim)', { t: 'Titles', num: true }, { t: 'OFF', num: true }, { t: 'DEF', num: true }, { t: '4th-down aggr.', num: true }], L.teams.map(function (t) {
        var c = t.hc; return [chip(t.id), E(c.name), E(c.style), c.since, c.w + '-' + c.l + (c.t ? '-' + c.t : ''), c.champs || 0, c.off, c.def, c.aggr];
      })), 'tight');
      h += '<div style="height:16px"></div>' + card('Coaching changes', newsList(L.news.filter(function (n) { return n.type === 'coach'; }).slice(-100).reverse()));
    }
    return h;
  };

  // ---------- Records ----------
  var REC_CATS = [['pa_yd', 'Passing yards'], ['pa_td', 'Passing TD'], ['ru_yd', 'Rushing yards'], ['ru_td', 'Rushing TD'], ['re_yd', 'Receiving yards'], ['re_rec', 'Receptions'], ['re_td', 'Receiving TD'], ['sk', 'Sacks'], ['int', 'Interceptions']];
  function recHolder(x) { var p = x.pid && N.L.players[x.pid]; return (p ? plink(p) : E(x.name)) + (x.tid != null ? ' ' + chip(x.tid) : ''); }
  function realNote(r) { return r ? '<div class="dim" style="font-size:12px;margin-bottom:6px">Real NFL record: <b>' + r.v.toLocaleString() + '</b> · ' + E(r.name) + (r.season ? ' (' + r.season + ')' : '') + '</div>' : ''; }
  function top10(rows, fmt) { return rows.length ? rows.map(function (x, i) { return '<div class="spread" style="padding:2px 0;flex-wrap:nowrap;gap:8px"><span style="min-width:0"><span class="dim">' + (i + 1) + '.</span> ' + fmt(x) + '</span><b class="mono" style="flex:none">' + (+x.v).toLocaleString() + '</b></div>'; }).join('') : '<div class="dim">No games yet.</div>'; }
  V.records = function (args) {
    var L = N.L, tab = args[0] || 'season';
    var tabs = [['season', 'Single season'], ['career', 'Career'], ['game', 'Single game'], ['team', 'Team'], ['coach', 'Coaches']];
    var h = '<h1>Records</h1><div class="tabs">' + tabs.map(function (x) { return '<a href="#/records/' + x[0] + '" class="' + (tab === x[0] ? 'active' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
    var players = allPlayers();
    if (tab === 'season') {
      h += '<p class="muted">Best seasons in this league (regular season), compared with the real NFL record.</p><div class="grid g3">' + REC_CATS.map(function (c) {
        var rows = [];
        players.forEach(function (p) { Object.keys(p.stats).forEach(function (k) { if (String(k).indexOf('p') >= 0) return; var v = p.stats[k][c[0]] || 0; if (v > 0) rows.push({ v: v, pid: p.id, tid: p.stats[k].tid, season: k }); }); });
        rows.sort(function (a, b) { return b.v - a.v; });
        var real = N.REAL_RECORDS[c[0]];
        return card(c[1], realNote(real) + top10(rows.slice(0, 10), function (x) { return recHolder(x) + ' <span class="dim">' + x.season + '</span>'; }));
      }).join('') + '</div>';
    } else if (tab === 'career') {
      h += '<p class="muted">Career totals from seasons played in this league (stats from before 2026 are not included).</p><div class="grid g3">' + REC_CATS.map(function (c) {
        var rows = players.map(function (p) { var t = N.careerTotals(p); return { v: t[c[0]] || 0, pid: p.id, tid: p.tid >= 0 ? p.tid : null, ret: p.tid === -3 }; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
        return card(c[1], realNote(N.REAL_CAREER[c[0]]) + top10(rows.slice(0, 10), function (x) { return recHolder(x) + (x.ret ? ' <span class="dim">retired</span>' : ''); }));
      }).join('') + '</div>';
    } else if (tab === 'game') {
      var R = L.gameRecs || {};
      h += '<p class="muted">Best single games in this league, regular season and playoffs.</p><div class="grid g3">' + REC_CATS.map(function (c) {
        return card(c[1], realNote(N.REAL_GAME[c[0]]) + top10(R[c[0]] || [], function (x) { return recHolder(x) + ' <span class="dim">vs ' + N.teamAbbr(x.opp) + ', <a href="#/game/' + x.gid + '" style="color:inherit">' + x.season + ' ' + E(String(x.week).replace('Conference Championship', 'Conf. Champ.').replace(' Round', '')) + '</a></span>'; }));
      }).join('');
      [['team_pts', 'Most points by a team'], ['total_pts', 'Most combined points'], ['margin', 'Biggest blowouts']].forEach(function (c) {
        h += card(c[1], realNote(N.REAL_GAME[c[0]]) + top10(R[c[0]] || [], function (x) { return chip(x.tid) + ' ' + (c[0] === 'total_pts' ? '' : 'vs ') + (c[0] === 'total_pts' ? '@ ' : '') + chip(x.opp) + ' <span class="dim">' + E(x.score) + ', ' + x.season + ' ' + E(x.week) + '</span>'; }));
      });
      h += '</div>';
    } else if (tab === 'team') {
      var seasons = [];
      L.teams.forEach(function (t) { t.seasons.forEach(function (x) { seasons.push(Object.assign({ tid: t.id }, x)); }); });
      function list(sorter, fmt, n) { return top10(seasons.slice().sort(sorter).slice(0, n || 10).map(function (x) { return Object.assign({ v: fmt(x) }, x); }), function (x) { return chip(x.tid, true) + ' <span class="dim">' + x.season + ', ' + x.w + '-' + x.l + (x.t ? '-' + x.t : '') + '</span>'; }); }
      h += '<div class="grid g3">' +
        card('Most wins in a season', realNote(N.REAL_TEAM.wins) + list(function (a, b) { return b.w - a.w || a.l - b.l; }, function (x) { return x.w; })) +
        card('Most points in a season', realNote(N.REAL_TEAM.pf) + list(function (a, b) { return b.pf - a.pf; }, function (x) { return x.pf; })) +
        card('Fewest points allowed', list(function (a, b) { return a.pa - b.pa; }, function (x) { return x.pa; })) +
        card('Best point differential', list(function (a, b) { return (b.pf - b.pa) - (a.pf - a.pa); }, function (x) { return x.pf - x.pa; })) +
        card('Most losses in a season', list(function (a, b) { return b.l - a.l; }, function (x) { return x.l; })) +
        card('Super Bowl titles in this league', top10(L.teams.filter(function (t) { return t.titles; }).sort(function (a, b) { return b.titles - a.titles; }).map(function (t) { return { v: t.titles, tid: t.id }; }), function (x) { return chip(x.tid, true); })) +
        '</div>';
    } else if (tab === 'coach') {
      var cs = N.Staff.coaches(function (c) { return c.role !== 'GM' && (c.w + c.l) > 0; });
      h += '<div class="grid g3">' +
        card('Most wins (head coach)', top10(cs.slice().sort(function (a, b) { return b.w - a.w; }).slice(0, 10).map(function (c) { return { v: c.w, c: c }; }), function (x) { return coachLink(x.c) + ' <span class="dim">' + x.c.w + '-' + x.c.l + '</span>'; })) +
        card('Super Bowl titles', top10(cs.filter(function (c) { return c.champs; }).sort(function (a, b) { return b.champs - a.champs; }).slice(0, 10).map(function (c) { return { v: c.champs, c: c }; }), function (x) { return coachLink(x.c); })) +
        card('Best win % (50+ games)', top10(cs.filter(function (c) { return c.w + c.l >= 50; }).map(function (c) { return { v: Math.round(c.w / (c.w + c.l) * 1000) / 1000, c: c }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 10), function (x) { return coachLink(x.c); })) +
        '</div><p class="dim">Records count games coached in this league only.</p>';
    }
    return h;
  };

  // ---------- Coaches & front offices ----------
  function coachLink(c) { return c ? '<a href="#/coach/' + c.id + '">' + E(c.name) + '</a>' : '<span class="dim">Vacant</span>'; }
  function crec(c) { return c.w + '-' + c.l + (c.t ? '-' + c.t : ''); }
  V.coaches = function (args) {
    var L = N.L, tab = args[0] || 'staffs';
    var tabs = [['staffs', 'Current staffs'], ['available', 'Available'], ['retired', 'Retired'], ['moves', 'Hirings & firings']];
    var h = '<h1>Coaches &amp; GMs</h1><div class="tabs">' + tabs.map(function (x) { return '<a href="#/coaches/' + x[0] + '" class="' + (tab === x[0] ? 'active' : '') + '">' + x[1] + '</a>'; }).join('') + '</div>';
    if (tab === 'staffs') {
      h += card('', table(['Team', 'Head coach', { t: 'Age', num: true }, { t: 'Since', num: true }, 'Record', { t: 'Titles', num: true }, 'Off. coordinator', 'Def. coordinator', 'General manager', { t: 'Since', num: true }], L.teams.map(function (t) {
        var c = t.hc, o = t.oc, d = t.dc, g = t.gm;
        return [chip(t.id), coachLink(c) + ' <span class="dim">' + E(c.style) + '</span>', c.age, c.since, crec(c), c.champs || 0,
          coachLink(o) + (o ? ' <span class="dim">' + o.off + '</span>' : ''), coachLink(d) + (d ? ' <span class="dim">' + d.def + '</span>' : ''), coachLink(g) + (g ? ' <span class="dim">' + E(g.style) + '</span>' : ''), g ? g.since : ''];
      })), 'tight') + '<p class="dim">Coordinator numbers are their offense or defense rating. Coaching ratings and ages are the simulator\'s estimates.</p>';
    } else if (tab === 'available') {
      var av = N.Staff.coaches(function (c) { return c.tid === -1 && (!c.ready || c.ready <= L.season + 1); });
      var roleOf = function (c) { return c.role === 'GM' ? 'GM' : c.hcSeasons ? 'Former HC' : c.role === 'OC' ? 'Offense' : c.role === 'DC' ? 'Defense' : 'Coach'; };
      av.sort(function (a, b) { return (b.hcSeasons ? 1 : 0) - (a.hcSeasons ? 1 : 0) || Math.max(b.off || 0, b.def || 0) - Math.max(a.off || 0, a.def || 0); });
      h += card(av.length + ' unemployed coaches and executives', table(['Name', 'Type', { t: 'Age', num: true }, { t: 'OFF', num: true }, { t: 'DEF', num: true }, 'Last job', 'Record'], av.map(function (c) {
        var last = (c.career || []).filter(function (j) { return j.to != null; }).slice(-1)[0];
        return [coachLink(c) + (c.exPid ? ' <span class="badge">ex-' + E(c.exPos || 'player') + '</span>' : ''), roleOf(c), c.age, c.role === 'GM' ? '' : c.off, c.role === 'GM' ? '' : c.def,
          last ? E(N.Staff.ROLE_NAME[last.role]) + ', ' + N.teamAbbr(last.tid) + ' (' + (last.how || 'left') + ' ' + last.to + ')' : '<span class="dim">—</span>', (c.w + c.l) ? crec(c) : ''];
      }), { tall: true }), 'tight');
    } else if (tab === 'retired') {
      var rt = N.Staff.coaches(function (c) { return c.tid === -3 && (c.hcSeasons || c.real || c.role === 'GM' && c.w + c.l > 0); }).sort(function (a, b) { return (b.retired || 0) - (a.retired || 0); });
      h += card('', table(['Name', 'Last role', { t: 'Retired', num: true }, { t: 'Age', num: true }, 'Record', { t: 'Titles', num: true }], rt.map(function (c) { return [coachLink(c), E(N.Staff.ROLE_NAME[c.role] || ''), c.retired || '', c.age, crec(c), c.champs || 0]; })), 'tight');
    } else {
      h += card('', newsList(L.news.filter(function (n) { return n.type === 'coach' || n.type === 'front'; }).slice(-200).reverse()));
    }
    return h;
  };
  V.coach = function (args) {
    var L = N.L, c = (L.staff || {})[+args[0]];
    if (!c) return card('', 'Not found.');
    var where = c.tid >= 0 ? chip(c.tid, true) : c.tid === -3 ? '<span class="badge">Retired ' + (c.retired || '') + '</span>' : '<span class="badge warn">Available</span>';
    var ex = c.exPid && L.players[c.exPid];
    var h = '<div class="hero" style="background:linear-gradient(110deg,' + (c.tid >= 0 ? L.teams[c.tid].colors[0] : '#333') + 'bb,transparent 60%)"><div><div class="muted">' + E(N.Staff.ROLE_NAME[c.role] || '') + (c.style ? ' · ' + E(c.style) : '') + '</div><div class="big">' + E(c.name) + '</div><div style="margin-top:4px">' + where + '</div>' +
      (ex ? '<div class="muted" style="margin-top:6px">Former player: ' + plink(ex) + ' (' + ex.pos + ')</div>' : c.exPid ? '<div class="muted" style="margin-top:6px">Former ' + E(c.exPos || 'player') + '</div>' : '') + '</div>' +
      '<div class="stat-tiles"><div class="tile"><div class="v">' + c.age + '</div><div class="k">Age</div></div>' + (c.role !== 'GM' ? '<div class="tile"><div class="v">' + c.off + '</div><div class="k">Offense</div></div><div class="tile"><div class="v">' + c.def + '</div><div class="k">Defense</div></div>' : '') +
      '<div class="tile"><div class="v">' + crec(c) + '</div><div class="k">' + (c.role === 'GM' ? 'Record as GM' : 'Record as HC') + '</div></div><div class="tile"><div class="v">' + (c.champs || 0) + '</div><div class="k">Titles</div></div></div></div>';
    h += card('Career', table(['Team', 'Role', 'From', 'To', 'How it ended'], (c.career || []).slice().reverse().map(function (j) { return [j.tid != null && j.tid >= 0 ? chip(j.tid, true) : '-', E(N.Staff.ROLE_NAME[j.role] || ''), j.from, j.to == null ? 'present' : j.to, j.to == null ? '' : E(j.how || '')]; }), { sortable: false }), 'tight');
    return h;
  };

  // ---------- Newsroom (Claude storylines) ----------
  var SR = N.Story;
  function storyCard(st, open) {
    var stale = SR.isStale(st);
    var status = st.status === 'done' ? '' : stale ? '<span class="badge bad">interrupted</span>' : st.status === 'error' ? '<span class="badge bad">failed</span>' : st.status === 'writing' ? '<span class="badge good">writing…</span>' : '<span class="badge">queued</span>';
    var meta = st.season + ' · ' + E(st.when) + ' · ' + E(st.kind) + (st.cost ? ' · ~$' + st.cost.toFixed(3) : '');
    var teams = (st.tids || []).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 8).map(function (t) { return chip(t); }).join(' ');
    var body;
    if (st.status === 'done') body = '<div class="story-body">' + SR.render(st.text) + '</div>';
    else if (st.status === 'writing') body = '<div class="story-body" id="storyLive' + st.id + '">' + (st.text ? SR.render(st.text) : '<span class="dim">Claude is writing…</span>') + '</div>';
    else if (st.status === 'error' || stale) body = '<div class="bad" style="margin:8px 0">' + E(st.error || 'This story was interrupted before it finished.') + '</div>' + (st.prompt ? '<button class="small" data-act="storyRetry" data-id="' + st.id + '">Try again</button>' : '');
    else body = '<div class="dim">Waiting for the stories ahead of it…</div>';
    var title = st.title || st.label;
    var del = '<button class="small ghost" data-act="storyDel" data-id="' + st.id + '" title="Delete story">✕</button>';
    if (!open && st.status === 'done') return '<details class="card story"><summary><span class="story-title">' + E(title) + '</span><span class="dim story-meta">' + meta + '</span></summary>' + body + '<div class="row story-foot">' + teams + '<span style="flex:1"></span>' + del + '</div></details>';
    return '<div class="card story" id="story' + st.id + '"><div class="story-title big">' + E(title) + ' ' + status + '</div><div class="dim story-meta">' + meta + '</div>' + body + '<div class="row story-foot">' + teams + '<span style="flex:1"></span>' + del + '</div></div>';
  }
  V.newsroom = function (args) {
    var L = N.L, cfg = SR.cfg, stories = (L.stories || []).slice().reverse();
    var focus = args[0] ? +args[0] : null;
    var h = '<h1>Newsroom <span class="muted" style="font-size:14px;font-weight:400">· stories written by ' + SR.MODEL_NAME + '</span></h1>';
    if (!SR.ready()) {
      h += card('Turn on Claude storylines', '<p>Claude can write weekly columns, playoff and Super Bowl stories, free agency and draft grades, training camp reports, trade reactions and game recaps, with press-conference quotes. Stories use only what happened in your league.</p>' +
        '<p class="muted">This needs your own Claude API key from the Claude Console (console.anthropic.com → API keys). The key is stored only in this browser and sent only to the Claude API, never into save files or exports. Each story costs roughly 2–5 cents with ' + SR.MODEL_NAME + '.</p>' +
        '<div class="row"><input type="password" id="storyKey" placeholder="sk-ant-..." style="width:340px" autocomplete="off"> <button class="primary" data-act="storyKeySave">Save key</button></div>');
      return h + (stories.length ? '<div style="height:16px"></div>' + stories.map(function (s) { return storyCard(s, false); }).join('') : '');
    }
    var pend = SR.pending();
    h += '<div class="grid g2"><div>' + card('Assign a story', '<div class="row">' +
      (L.lastWeekGames && L.lastWeekGames.length && (L.phase === 'regular' || L.phase === 'playoffs') ? '<button data-act="storyWeek">Last week\'s column</button>' : '') +
      '<button data-act="storyPower">Power rankings column</button></div>' +
      '<p class="muted" style="margin-bottom:0">Game recaps: open any box score. Trade reactions: use ✍ in the Trade Log.' + (cfg.auto ? ' New stories are also written automatically each time you advance one step (not during Sim ahead).' : '') + '</p>') +
      '</div><div>' + card('Settings', '<div class="kv">' +
      '<div>Write automatically after each step</div><div><input type="checkbox" id="storyAuto"' + (cfg.auto ? ' checked' : '') + '></div>' +
      '<div>Story length</div><div><select id="storyLen">' + Object.keys(SR.LENGTHS).map(function (k) { return '<option value="' + k + '"' + (cfg.length === k ? ' selected' : '') + '>' + k + ' (' + SR.LENGTHS[k] + ')</option>'; }).join('') + '</select></div>' +
      '<div>API key</div><div class="mono">••••' + E(cfg.apiKey.slice(-4)) + ' <button class="small" data-act="storyTest">Test</button> <button class="small danger" data-act="storyKeyClear">Remove</button></div>' +
      '<div>Spent in this league</div><div>~$' + (L.storyCost || 0).toFixed(2) + '</div></div>' +
      '<div class="row" style="margin-top:10px"><button data-act="storySettings">Apply</button>' + (pend ? '<span class="muted">' + pend + ' stor' + (pend > 1 ? 'ies' : 'y') + ' in progress</span>' : '') + '</div>') + '</div></div>';
    h += '<div style="height:16px"></div>';
    if (!stories.length) h += card('', '<div class="empty">No stories yet. Advance the calendar one step, or assign a story above.</div>');
    stories.forEach(function (st, i) { h += storyCard(st, st.id === focus || (!focus && i < 2) || st.status !== 'done'); });
    return h;
  };
  V._after_newsroom = function (args) {
    if (args[0]) { var el = $('#story' + args[0]); if (el) el.scrollIntoView({ block: 'start' }); }
  };
  function storyBadge() {
    var b = $('#navStory'); if (!b) return;
    var n = SR.pending(); b.textContent = n ? '✍ ' + n : ''; b.style.display = n ? '' : 'none';
  }
  SR.onChange = function () {
    storyBadge();
    var name = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'home';
    if ((name === 'newsroom' || name === 'home') && !busy) route();
  };
  var textTimer = null;
  SR.onText = function (st) {
    if (textTimer) return;
    textTimer = setTimeout(function () {
      textTimer = null;
      var el = $('#storyLive' + st.id); if (el && st.status === 'writing') el.innerHTML = SR.render(st.text) + '<span class="caret">▍</span>';
    }, 80);
  };
  function needKey() { if (!SR.ready()) { toast('Add your Claude API key in the Newsroom first.'); return true; } return false; }
  U.actions.storyKeySave = function () {
    var v = ($('#storyKey').value || '').trim();
    if (!/^sk-ant-/.test(v)) { toast('<span class="bad">That doesn\'t look like a Claude API key</span> (they start with sk-ant-).'); return; }
    SR.cfg.apiKey = v; SR.saveCfg(); toast('Key saved. Testing it…'); route();
    U.actions.storyTest();
  };
  U.actions.storyKeyClear = function () { if (!confirm('Remove the API key from this browser?')) return; SR.cfg.apiKey = ''; SR.saveCfg(); route(); };
  U.actions.storyTest = function () {
    SR.test().then(function (r) { toast('<span class="good">Claude API works.</span> Reply: ' + E(r)); }).catch(function (e) { toast('<span class="bad">Claude API test failed:</span> ' + E(e.message)); });
  };
  U.actions.storySettings = function () { SR.cfg.auto = $('#storyAuto').checked; SR.cfg.length = $('#storyLen').value; SR.saveCfg(); toast('Newsroom settings saved.'); route(); };
  U.actions.storyWeek = function () { if (needKey()) return; SR.latestWeek(); location.hash = '#/newsroom'; route(); };
  U.actions.storyPower = function () { if (needKey()) return; SR.powerColumn(); route(); };
  U.actions.storyGame = function (b) { if (needKey()) return; var st = SR.gameRecap(+b.getAttribute('data-gid')); if (st) location.hash = '#/newsroom/' + st.id; };
  U.actions.storyTrade = function (b) { if (needKey()) return; var st = SR.tradeReaction(+b.getAttribute('data-i')); if (st) location.hash = '#/newsroom/' + st.id; };
  U.actions.storyRetry = function (b) { SR.retry(+b.getAttribute('data-id')); route(); };
  U.actions.storyDel = function (b) { if (!confirm('Delete this story?')) return; SR.remove(+b.getAttribute('data-id')); route(); };

  // ---------- Saves & settings ----------
  V.saves = function () {
    var L = N.L;
    var h = '<h1>Saves &amp; Settings</h1><div class="grid g2"><div>';
    if (L) {
      h += card('Current league', '<div class="kv"><div>Name</div><div><input type="text" id="leagueName" value="' + E(L.name) + '"> <button class="small" data-act="rename">Rename</button></div><div>Season</div><div>' + L.season + ' · ' + phaseText() + '</div><div>Seed</div><div class="mono">' + L.seed + '</div><div>Players in DB</div><div>' + Object.keys(L.players).length + '</div></div>' +
        '<div class="row" style="margin-top:12px"><button class="primary" data-act="quicksave">Save</button><button data-act="saveAs">Save as new slot</button><button data-act="export">Export to file</button></div>');
      h += '<div style="height:16px"></div>' + card('Simulation settings', '<div class="kv">' +
        '<div>Autosave after each step</div><div><input type="checkbox" id="setAuto"' + (U.settings.autosave ? ' checked' : '') + '></div>' +
        '<div>Injuries</div><div><input type="checkbox" id="setInj"' + (L.settings.injuries ? ' checked' : '') + '></div>' +
        '<div>Trade frequency</div><div><input type="range" id="setTrade" min="0" max="3" step="0.25" value="' + L.settings.tradeFreq + '"> <span id="setTradeV">' + L.settings.tradeFreq + 'x</span></div>' +
        '<div>Draft lottery</div><div><input type="checkbox" id="setLottery"' + (L.settings.lottery ? ' checked' : '') + '> <span class="muted">Non-playoff teams draw for the top 4 picks (not a real NFL rule)</span></div></div>' +
        '<div class="row" style="margin-top:10px"><button data-act="applySettings">Apply</button></div>');
    }
    h += '<div style="height:16px"></div>' + card('New league', '<p class="muted">Start over from the real 2026 league. Your current league stays in its save slot.</p><div class="row"><input type="text" id="newName" value="My League"> <input type="number" id="newSeed" placeholder="Seed (optional)" style="width:150px"> <button class="primary" data-act="newLeague">Start 2026 League</button></div>');
    h += '</div><div>' + card('Save slots', '<div id="slotList" class="dim">Loading…</div><div class="row" style="margin-top:12px"><label class="btn">Import save file <input type="file" id="importFile" accept=".json" style="display:none"></label></div>') + '</div></div>';
    return h;
  };
  V._after_saves = function () {
    var fi = $('#importFile'); if (fi) fi.onchange = importHandler;
    var tr = $('#setTrade'); if (tr) tr.oninput = function () { $('#setTradeV').textContent = tr.value + 'x'; };
    N.Save.list().then(function (s) {
      var el = $('#slotList'); if (!el) return;
      el.className = '';
      el.innerHTML = s.length ? table(['League', 'Season', 'Phase', 'Saved', { t: 'Size', num: true }, ''], s.map(function (x) {
        return [E(x.name) + (N.L && x.id === N.L.slotId ? ' <span class="badge good">current</span>' : ''), x.season, E(x.phase), new Date(x.updated).toLocaleString(), (x.size / 1e6).toFixed(1) + ' MB',
          '<button class="small primary" data-act="load" data-id="' + E(x.id) + '">Load</button> <button class="small danger" data-act="del" data-id="' + E(x.id) + '" data-name="' + E(x.name) + '">Delete</button>'];
      }), { sortable: false }) : '<div class="dim">No saves yet.</div>';
    });
  };
  U.actions.rename = function () { var v = $('#leagueName').value.trim(); if (v) { N.L.name = v; quickSave(false); route(); } };
  U.actions.saveAs = function () {
    var name = prompt('Name for the new save slot:', N.L.name + ' (copy)');
    if (!name) return;
    N.L.name = name; N.L.slotId = N.Save.newId();
    quickSave(false).then(route);
  };
  U.actions.export = function () { N.Save.exportFile(); };
  U.actions.del = function (b) {
    var id = b.getAttribute('data-id'), name = b.getAttribute('data-name');
    if (!confirm('Delete the save "' + name + '"? This cannot be undone.')) return;
    N.Save.remove(id).then(function () { if (N.L && N.L.slotId === id) N.L.slotId = null; toast('Deleted.'); route(); renderTop(); });
  };
  U.actions.applySettings = function () {
    U.settings.autosave = $('#setAuto').checked; saveUISettings();
    N.L.settings.injuries = $('#setInj').checked;
    N.L.settings.tradeFreq = +$('#setTrade').value;
    N.L.settings.lottery = $('#setLottery').checked;
    toast('Settings applied.'); renderTop();
  };

  // ---------- Boot ----------
  function boot() {
    renderTop();
    var last = N.Save.lastId();
    if (last) {
      N.Save.load(last).then(function () { renderTop(); route(); }).catch(function () { route(); });
    } else route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(this.NFL = this.NFL || {});
