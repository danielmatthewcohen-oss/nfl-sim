// Claude-written storylines: weekly columns, playoff and Super Bowl stories, offseason notebooks,
// trade reactions, game recaps and press-conference quotes. Calls the Claude API directly from the
// browser with the user's own API key (kept in localStorage, never in save files).
(function (N) {
  'use strict';
  var S = N.Story = {};
  var SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.21.0';
  var MODEL = 'claude-opus-5-5';
  var PRICE_IN = 4 / 1e6, PRICE_OUT = 20 / 1e6; // Claude Opus 5.5, USD per token
  var CFG_KEY = 'nflsim:claude';
  var LENGTHS = { short: 'about 250 words', medium: 'about 450 words', long: 'about 800 words' };

  S.cfg = { apiKey: '', auto: true, length: 'medium' };
  try { Object.assign(S.cfg, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { /* ignore */ }
  S.saveCfg = function () { try { localStorage.setItem(CFG_KEY, JSON.stringify(S.cfg)); } catch (e) { /* ignore */ } };
  S.ready = function () { return !!S.cfg.apiKey; };
  S.LENGTHS = LENGTHS;
  S.MODEL_NAME = 'Claude Opus 5.5';

  var SYSTEM = [
    'You are the lead NFL writer for The Front Office Wire, the news outlet inside a fictional NFL league simulation that began from the real 2026 NFL. Everything from the 2026 preseason on is simulated: you cover what happened in this simulation, not the real world.',
    '',
    'Rules:',
    '- Facts (scores, stats, standings, transactions, contracts, draft picks, awards, injuries) come only from the data in the request. Never invent a result, stat, signing, trade or injury, and do not bring in real-world events after the simulation began.',
    '- Add what a great columnist adds: analysis, stakes, context from the data, opinions, predictions, and short quotes from the players, coaches and executives named in the data. Keep quotes plausible and in character, about football only, and never embarrassing, offensive or scandalous.',
    '- Ratings in the data (OVR = current ability, POT = ceiling, on a 40-99 scale) are for your judgment only. Never print the numbers or the words OVR or POT; describe ability the way a scout would.',
    '- Be specific and vivid. Lead with the biggest story. No filler, no stacked cliches, no hedging about the data.',
    '',
    'Format: line 1 is the headline, starting with "# ". Line 2 is a one-sentence subhead wrapped in single asterisks. Then the article in short paragraphs separated by blank lines. You may use **bold** for a name that leads a section, "- " bullets for lists such as grades, and "> " for a quote set apart. No other markdown and no tables.'
  ].join('\n');

  // ---------- Claude client ----------
  var sdkP = null, client = null, clientKey = null;
  function getClient() {
    if (!sdkP) sdkP = import(SDK_URL).catch(function (e) { sdkP = null; throw new Error('Could not load the Anthropic SDK (are you online?): ' + e.message); });
    return sdkP.then(function (mod) {
      var Anthropic = mod.default;
      if (!client || clientKey !== S.cfg.apiKey) {
        client = new Anthropic({ apiKey: S.cfg.apiKey, dangerouslyAllowBrowser: true });
        clientKey = S.cfg.apiKey;
      }
      return { client: client, Anthropic: Anthropic };
    });
  }
  function friendlyError(e, Anthropic) {
    if (Anthropic) {
      if (e instanceof Anthropic.AuthenticationError) return 'The API key was rejected. Check it in Newsroom settings.';
      if (e instanceof Anthropic.PermissionDeniedError) return 'This API key does not have access to ' + S.MODEL_NAME + '.';
      if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the API. Try again in a minute.';
      if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the Claude API (network problem).';
      if (e instanceof Anthropic.APIError) return 'API error' + (e.status ? ' ' + e.status : '') + ': ' + e.message;
    }
    return e && e.message ? e.message : String(e);
  }

  // ---------- Queue ----------
  var queue = [];
  var running = false;
  S.onChange = null;      // (story) => void, set by the UI when status changes
  S.onText = null;        // (story) => void, set by the UI while text streams in
  function changed(st) { if (S.onChange) try { S.onChange(st); } catch (e) { console.error(e); } }
  S.busy = function () { return running || queue.length > 0; };
  S.pending = function () { return queue.length + (running ? 1 : 0); };

  function add(kind, label, prompt, tids) {
    var L = N.L;
    L.stories = L.stories || [];
    L.storySeq = L.storySeq || 1;
    var s = N.stamp();
    var st = { id: L.storySeq++, season: s.season, when: s.when, kind: kind, label: label, prompt: prompt, tids: tids || [], status: 'queued', title: '', text: '', created: Date.now() };
    L.stories.push(st);
    if (L.stories.length > 400) L.stories.splice(0, L.stories.length - 400);
    queue.push({ story: st, L: L });
    changed(st);
    pump();
    return st;
  }
  S.retry = function (id) {
    var L = N.L, st = (L.stories || []).find(function (x) { return x.id === id; });
    if (!st || !st.prompt || st.status === 'queued' || st.status === 'writing') return;
    st.status = 'queued'; st.error = ''; st.text = '';
    queue.push({ story: st, L: L });
    changed(st); pump();
  };
  S.remove = function (id) {
    var L = N.L;
    queue = queue.filter(function (j) { return j.story.id !== id || j.L !== L; });
    L.stories = (L.stories || []).filter(function (x) { return x.id !== id; });
    changed(null);
  };
  // Stories left 'queued' or 'writing' in a loaded save were interrupted.
  S.isStale = function (st) {
    if (st.status !== 'queued' && st.status !== 'writing') return false;
    return !queue.some(function (j) { return j.story === st; }) && current !== st;
  };

  var current = null;
  async function pump() {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        var job = queue.shift();
        if (job.L !== N.L) continue; // league was switched; drop it
        current = job.story;
        await write(job.story);
        current = null;
        if (job.L === N.L && N.UI && N.UI.storySaved) N.UI.storySaved();
      }
    } finally { running = false; current = null; changed(null); }
  }

  async function write(st) {
    st.status = 'writing'; st.text = ''; st.error = '';
    changed(st);
    var Anthropic = null;
    try {
      var c = await getClient();
      Anthropic = c.Anthropic;
      var stream = c.client.beta.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: SYSTEM,
        messages: [{ role: 'user', content: st.prompt }]
      });
      for await (const event of stream) {
        if (event.type === 'content_block_start' && event.content_block.type === 'fallback') st.text = '';
        else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          st.text += event.delta.text;
          if (S.onText) S.onText(st);
        }
      }
      var msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') throw new Error('Claude declined to write this one.');
      // Use only the text written after the last fallback switch (if a fallback model took over).
      var blocks = msg.content, start = 0;
      blocks.forEach(function (b, i) { if (b.type === 'fallback') start = i + 1; });
      var text = blocks.slice(start).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('').trim();
      if (!text) throw new Error('Claude returned no text.');
      var lines = text.split('\n');
      if (/^#\s+/.test(lines[0])) { st.title = lines[0].replace(/^#+\s+/, '').trim(); lines.shift(); }
      st.text = lines.join('\n').trim();
      if (!st.title) st.title = st.label;
      var u = msg.usage || {};
      st.cost = (u.input_tokens || 0) * PRICE_IN + (u.output_tokens || 0) * PRICE_OUT;
      N.L.storyCost = (N.L.storyCost || 0) + st.cost;
      st.status = 'done';
      delete st.prompt;
    } catch (e) {
      console.error(e);
      st.status = 'error';
      st.error = friendlyError(e, Anthropic);
    }
    changed(st);
  }

  // Quick check that the key works (costs a fraction of a cent).
  S.test = async function () {
    var c = await getClient();
    try {
      var msg = await c.client.beta.messages.create({
        model: MODEL, max_tokens: 1024,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: 'Reply with the single word: Ready' }]
      });
      return msg.content.filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('').trim() || 'OK';
    } catch (e) { throw new Error(friendlyError(e, c.Anthropic)); }
  };

  // ---------- Fact builders ----------
  function L_() { return N.L; }
  function recStr(r) { return r ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') : ''; }
  function inSeason() { var p = L_().phase; return p === 'regular' || p === 'playoffs'; }
  function lastSeasonRec(tid) { var t = L_().teams[tid], s = t.seasons[t.seasons.length - 1]; return s ? s : null; }
  function teamLine(tid, rec) {
    var t = L_().teams[tid];
    var r = rec ? rec[tid] : null, ls = lastSeasonRec(tid);
    var recTxt = r && (r.w + r.l + r.t) ? recStr(r) : ls ? 'last season ' + recStr(ls) : '';
    return t.city + ' ' + t.name + ' (' + t.abbr + (recTxt ? ', ' + recTxt : '') + '; HC ' + t.hc.name + '; GM ' + t.gm.name + '; ' + (t.strategy || 'middle') + ' mode)';
  }
  function standingsBlock(rec) {
    var L = L_(), out = [];
    ['AFC', 'NFC'].forEach(function (cn, c) {
      ['East', 'North', 'South', 'West'].forEach(function (dn, d) {
        out.push(cn + ' ' + dn + ': ' + N.divisionOrder(c, d, rec).map(function (tid) { var r = rec[tid]; return L.teams[tid].abbr + ' ' + recStr(r) + (r.streak && r.streak !== '-' ? ' (' + r.streak + ')' : ''); }).join(', '));
      });
    });
    return out.join('\n');
  }
  function sname(s) { return s.name + ' (' + s.pos + ')'; }
  function gameLine(g, detail) {
    var L = L_(), b = L.boxes[g.id];
    var home = L.teams[g.home].abbr, away = L.teams[g.away].abbr;
    var head = away + ' ' + g.as + ' at ' + home + ' ' + g.hs + (g.ot ? ' (OT)' : '');
    if (!b) return head;
    var pl = Object.keys(b.box.players).map(function (k) { var s = b.box.players[k]; s._id = k; return s; });
    var bits = [];
    [g.away, g.home].forEach(function (tid) {
      var mine = pl.filter(function (s) { return s.tid === tid; });
      var qb = mine.filter(function (s) { return s.pa_att; }).sort(function (a, b) { return b.pa_att - a.pa_att; })[0];
      var rb = mine.filter(function (s) { return s.ru_att; }).sort(function (a, b) { return (b.ru_yd || 0) - (a.ru_yd || 0); })[0];
      var wr = mine.filter(function (s) { return s.re_rec; }).sort(function (a, b) { return (b.re_yd || 0) - (a.re_yd || 0); })[0];
      var t = [];
      if (qb) t.push(sname(qb) + ' ' + (qb.pa_cmp || 0) + '/' + qb.pa_att + ', ' + (qb.pa_yd || 0) + ' yds, ' + (qb.pa_td || 0) + ' TD, ' + (qb.pa_int || 0) + ' INT');
      if (rb) t.push(sname(rb) + ' ' + rb.ru_att + ' rush, ' + (rb.ru_yd || 0) + ' yds' + (rb.ru_td ? ', ' + rb.ru_td + ' TD' : ''));
      if (wr) t.push(sname(wr) + ' ' + wr.re_rec + ' rec, ' + (wr.re_yd || 0) + ' yds' + (wr.re_td ? ', ' + wr.re_td + ' TD' : ''));
      mine.forEach(function (s) { if ((s.sk || 0) >= 2 || (s.int || 0) >= 1) t.push(sname(s) + ' ' + [s.sk ? s.sk + ' sacks' : '', s.int ? s.int + ' INT' : ''].filter(Boolean).join(', ')); });
      bits.push(L.teams[tid].abbr + ': ' + t.join('; '));
    });
    var line = head + ' | ' + bits.join(' | ');
    if (detail) {
      var ts = b.box.team;
      line += '\nTeam stats (away/home): total yards ' + ts[1].yds + '/' + ts[0].yds + ', passing ' + ts[1].passYds + '/' + ts[0].passYds + ', rushing ' + ts[1].rushYds + '/' + ts[0].rushYds + ', turnovers ' + ts[1].to + '/' + ts[0].to + ', sacks allowed ' + ts[1].sacked + '/' + ts[0].sacked;
      if (b.qs) line += '\nQuarter scores: ' + JSON.stringify(b.qs);
      var log = L.logs[g.id];
      if (log) {
        var scoring = log.filter(function (l) { return /TOUCHDOWN|SAFETY|PICK SIX|field goal.*GOOD|GOOD\./i.test(l) && !/NO GOOD|extra point/i.test(l); });
        if (scoring.length) line += '\nScoring plays:\n' + scoring.slice(0, 20).join('\n');
        var late = log.slice(-12);
        line += '\nFinal plays:\n' + late.join('\n');
      }
    }
    return line;
  }
  var NEWS_PRIORITY = ['champ', 'trade', 'coach', 'front', 'award', 'record', 'retire', 'tag', 'extend', 'perf', 'injury', 'sign', 'draft', 'option', 'resign', 'release', 'player', 'restructure', 'league', 'news'];
  var NEWS_CAP = { sign: 45, resign: 25, extend: 20, injury: 20, release: 12, restructure: 6, player: 25, perf: 20, draft: 40, option: 10, retire: 25 };
  function ovrOf(text) { var m = /\((\d\d) OVR/.exec(text); return m ? +m[1] : 0; }
  function newsBlock(fromId, opts) {
    opts = opts || {};
    var L = L_(), items = L.news.filter(function (n) { return n.id >= fromId && n.type !== 'game' && (!opts.types || opts.types.indexOf(n.type) >= 0); });
    var groups = {};
    items.forEach(function (n) { (groups[n.type] = groups[n.type] || []).push(n); });
    var out = [];
    NEWS_PRIORITY.concat(Object.keys(groups).filter(function (k) { return NEWS_PRIORITY.indexOf(k) < 0; })).forEach(function (k) {
      var g = groups[k]; if (!g) return;
      if (k === 'sign' || k === 'resign') g = g.slice().sort(function (a, b) { return ovrOf(b.text) - ovrOf(a.text); });
      var cap = NEWS_CAP[k] || 30;
      g.slice(0, cap).forEach(function (n) { out.push('[' + k + '] ' + n.text); });
      if (g.length > cap) out.push('[' + k + '] (+' + (g.length - cap) + ' smaller items of this kind)');
    });
    return out.join('\n');
  }
  function powerBlock(n) {
    var L = L_();
    return N.AI.powerRank().slice(0, n || 32).map(function (x, i) { return (i + 1) + '. ' + L.teams[x.tid].abbr; }).join(', ');
  }
  function playerLine(p) {
    var c = p.contract, extra = '';
    if (c && c.apy) extra = ', $' + c.apy.toFixed(1) + 'M/yr through ' + c.exp;
    return p.name + ' (' + p.pos + ', ' + (p.tid >= 0 ? L_().teams[p.tid].abbr + ', ' : '') + 'age ' + p.age + ', ' + p.ovr + ' OVR' + extra + ')';
  }
  function tidsInNews(fromId) {
    var set = {};
    L_().news.forEach(function (n) { if (n.id >= fromId && n.tid != null && n.tid >= 0) set[n.tid] = 1; });
    return Object.keys(set).map(Number);
  }
  function header(kind) {
    var L = L_();
    return 'League: ' + L.name + '. Season ' + L.season + '. Story type: ' + kind + '. Length: ' + LENGTHS[S.cfg.length || 'medium'] + '.\n';
  }

  // ---------- Story builders ----------
  // Called by the UI after one manual step. `b` is the state captured before the step.
  S.afterStep = function (b, mode) {
    if (!S.ready() || !S.cfg.auto) return;
    var L = L_();
    if (b.phase === 'draft' && mode === 'pick') return;
    var p;
    try { p = buildStep(b, mode); } catch (e) { console.error(e); return; }
    if (p) add(p.kind, p.label, p.prompt, p.tids);
    void L;
  };

  function buildStep(b, mode) {
    var L = L_(), news = newsBlock(b.newsId), rec = N.standings();
    var tradesNew = (L.tradeLog || []).slice(b.trades);
    var tradeTxt = tradesNew.map(function (t) { return L.teams[t.buyer].abbr + ' acquired ' + t.got.join(', ') + ' from ' + L.teams[t.seller].abbr + ' for ' + t.sent.join(', '); }).join('\n');
    switch (b.phase) {
      case 'preseason': {
        var moves = newsBlock(0, { types: ['trade', 'coach', 'front'] });
        var sigs = L.news.filter(function (n) { return n.season === L.season && n.type === 'sign' && ovrOf(n.text) >= 78; }).map(function (n) { return '[sign] ' + n.text; }).slice(-30).join('\n');
        var thisYearMoves = moves.split('\n').filter(function (x) { return x; }).slice(-40).join('\n');
        return {
          kind: 'Season preview', label: L.season + ' season preview',
          prompt: header('season preview') +
            'Write a season preview column as the ' + L.season + ' regular season kicks off. Cover the title favorites, a couple of sleepers, teams under pressure, coaches on the hot seat, and bold predictions for the season.\n\n' +
            'Power rankings (projected, best to worst): ' + powerBlock() + '\n\nTeams:\n' + L.teams.map(function (t) { return teamLine(t.id, null); }).join('\n') +
            '\n\nNotable offseason moves:\n' + thisYearMoves + '\n' + sigs + '\n\nOther news this step:\n' + news
        };
      }
      case 'regular': {
        var games = L.lastWeekGames.map(function (id) { return L.schedule.find(function (g) { return g.id === id; }); }).filter(Boolean);
        var wk = b.week;
        return {
          kind: 'Weekly column', label: 'Week ' + wk + ' recap', tids: tidsInNews(b.newsId),
          prompt: header('weekly column') +
            'Write the Week ' + wk + ' column. Lead with the biggest story of the week, then work through the other key results, standout performances, injuries and any trades.' + (wk === N.TRADE_DEADLINE_WEEK ? ' This was trade-deadline week: grade the deadline moves.' : '') + (wk >= 15 ? ' The playoff race is heating up: say who is in, who is out, and who is on the bubble.' : '') +
            ' Close with a short postgame quote or two from a coach or player involved in the week\'s top game.\n\n' +
            'Week ' + wk + ' results:\n' + games.map(function (g) { return gameLine(g); }).join('\n') +
            '\n\nStandings after Week ' + wk + ':\n' + standingsBlock(rec) +
            (tradeTxt ? '\n\nTrades this week:\n' + tradeTxt : '') + '\n\nOther news this week:\n' + news
        };
      }
      case 'playoffs': {
        var pg = L.lastWeekGames.map(function (id) { return L.schedule.find(function (g) { return g.id === id; }) || (L.playoffs && L.playoffs.games || []).find(function (g) { return g.id === id; }); }).filter(Boolean);
        var round = N.ROUND_NAMES[b.round];
        var sb = L.phase === 'awards';
        var champ = sb ? L.history[L.history.length - 1] : null;
        return {
          kind: sb ? 'Super Bowl' : 'Playoffs', label: sb ? 'Super Bowl ' + N.sbNumeral(champ.season) : round + ' recap', tids: pg.reduce(function (a, g) { return a.concat([g.home, g.away]); }, []),
          prompt: header(sb ? 'Super Bowl story' : 'playoff round recap') +
            (sb ? 'Write the Super Bowl ' + N.sbNumeral(champ.season) + ' story: how the game was won, the turning points, and what the title means for the franchise. Include a short postgame press conference with the winning head coach and the Super Bowl MVP. Then wrap up the season\'s awards and the coaching changes that followed, with a brief quote from at least one fired or newly hired coach if there are any.' :
              'Write the ' + round + ' recap: each game, the key performances and turning points, and a look ahead to the next round. Include a short postgame quote from the coach or star of the most dramatic game.') +
            '\n\nGames (full detail):\n' + pg.map(function (g) { return gameLine(g, true) + '\n' + teamLine(g.away, rec) + ' at ' + teamLine(g.home, rec); }).join('\n\n') +
            '\n\nNews from this step (awards, coaching changes and more):\n' + news
        };
      }
      case 'awards':
        return {
          kind: 'Offseason notebook', label: L.season + ' retirements & re-signings', tids: tidsInNews(b.newsId),
          prompt: header('offseason notebook') + 'Write an offseason notebook on retirements (give the biggest names a proper send-off), franchise tags, fifth-year options, extensions and key re-signings. Point out which teams are setting up for a run and which are bracing for a rebuild.\n\nNews:\n' + news
        };
      case 'resign': {
        var fas = Object.keys(L.players).map(function (k) { return L.players[k]; }).filter(function (p) { return p.tid === -1; }).sort(function (a, b) { return b.ovr - a.ovr; }).slice(0, 30);
        var cap = L.teams.map(function (t) { return { t: t, c: N.capSpace(t.id, L.season) }; }).sort(function (a, b) { return b.c - a.c; });
        return {
          kind: 'Free agency', label: L.season + ' free agency preview',
          prompt: header('free agency preview') + 'A new league year has begun and free agency is about to open. Write a free agency preview: the top available players and the teams most likely to chase them, given cap space, needs and team direction.\n\nTop free agents:\n' + fas.map(playerLine).join('\n') +
            '\n\nMost cap space: ' + cap.slice(0, 10).map(function (x) { return x.t.abbr + ' $' + x.c.toFixed(1) + 'M'; }).join(', ') + '\nLeast cap space: ' + cap.slice(-6).map(function (x) { return x.t.abbr + ' $' + x.c.toFixed(1) + 'M'; }).join(', ') +
            '\n\nNews:\n' + news
        };
      }
      case 'fa': {
        var day = N.FA_DAYS[b.faDay];
        var notable = L.news.filter(function (n) { return n.id >= b.newsId && n.type === 'sign' && ovrOf(n.text) >= 74; }).length;
        if (notable < 3 && !tradeTxt) return null; // a quiet wave: not worth a story
        return {
          kind: 'Free agency', label: 'Free agency: ' + day, tids: tidsInNews(b.newsId),
          prompt: header('free agency winners and losers') + 'Write a free agency column covering this wave (' + day + '): the biggest signings, who overpaid, who found value, and the teams that won and lost the period so far. Include a quote from one of the biggest signings at his introductory press conference.\n\nSignings and moves:\n' + news +
            (tradeTxt ? '\n\nTrades:\n' + tradeTxt : '')
        };
      }
      case 'draft': {
        var D = L.draft, picks = D.results.slice(b.draftIdx);
        if (!picks.length) return null;
        // Rounds 1 and 2 get their own stories; Day 3 (rounds 3-7) gets one roundup when the draft ends.
        if (picks[0].round >= 3) {
          if (!D.done) return null;
          picks = D.results.filter(function (r) { return r.round >= 3; }).sort(function (x, y) { return (x.cons - x.no) - (y.cons - y.no); });
        }
        var rounds = picks[0].round >= 3 ? 'Day 3 (Rounds 3-7)' : picks[0].round === picks[picks.length - 1].round ? 'Round ' + picks[0].round : 'Rounds ' + picks[0].round + '-' + picks[picks.length - 1].round;
        if (picks[0].round >= 3) picks = picks.slice(0, 40).concat(picks.slice(-20)); // biggest steals and biggest reaches
        return {
          kind: 'Draft', label: D.season + ' draft: ' + rounds, tids: picks.map(function (r) { return r.tid; }),
          prompt: header('draft grades') + 'Write draft analysis for ' + rounds + ' of the ' + D.season + ' draft: the headline picks, the best values, the biggest reaches, and short grades for the teams that stood out. A pick taken well before its consensus board rank is a reach; well after is a steal. ' + (picks[0].round === 1 ? 'Include a quote from the first overall pick or the team that took him. ' : '') +
            '\n\nPicks (pick, round, team, player, position, college, rank on the consensus board among players still available, ratings):\n' + picks.slice(0, 120).map(function (r) {
              var p = L.players[r.pid];
              return r.no + ' (R' + r.round + ') ' + L.teams[r.tid].abbr + (r.orig !== r.tid ? ' via ' + L.teams[r.orig].abbr : '') + ': ' + (p ? p.name + ', ' + p.pos + ', ' + p.college + ', pre-draft board #' + r.cons + ', ' + p.ovr + ' OVR / ' + p.pot + ' POT' : '?');
            }).join('\n') + (picks.length > 120 ? '\n(+' + (picks.length - 120) + ' later picks)' : '') +
            '\n\nOther news (including draft-day trades):\n' + news
        };
      }
      case 'postdraft':
        return {
          kind: 'Training camp', label: L.season + ' training camp report', tids: tidsInNews(b.newsId),
          prompt: header('training camp report') + 'Training camp has opened for the ' + L.season + ' season. Write a camp report: breakout players, veterans who have lost a step, roster cuts and moves, and which teams look improved. Include one quote from a coach about a player who is turning heads.\n\nCamp news:\n' + news +
            '\n\nProjected power rankings: ' + powerBlock()
        };
    }
    return null;
  }

  // ---------- On-demand stories ----------
  S.gameRecap = function (gid) {
    var L = L_(), g = L.schedule.find(function (x) { return x.id === gid; }) || (L.playoffs && (L.playoffs.games || []).find(function (x) { return x.id === gid; }));
    if (!g || !g.played) return null;
    var rec = N.standings();
    var po = g.type !== 'reg';
    return add('Game recap', L.teams[g.away].abbr + ' at ' + L.teams[g.home].abbr + ' recap', header('game recap') +
      'Write a game recap with a short postgame press conference (a few quotes from each head coach and the game\'s star).' + (po ? ' This was a playoff game.' : ' This was a Week ' + g.week + ' game.') +
      '\n\nGame:\n' + gameLine(g, true) + '\n\nAway: ' + teamLine(g.away, rec) + '\nHome: ' + teamLine(g.home, rec), [g.home, g.away]);
  };
  S.tradeReaction = function (idx) {
    var L = L_(), t = (L.tradeLog || [])[idx];
    if (!t) return null;
    var rec = N.standings();
    function roster(tid) {
      return N.teamPlayers(tid).filter(function (p) { return t.got.concat(t.sent).some(function (n) { return n.indexOf(p.name) >= 0; }); }).map(playerLine).join('\n');
    }
    return add('Trade reaction', L.teams[t.buyer].abbr + '-' + L.teams[t.seller].abbr + ' trade', header('trade reaction') +
      'Write a trade reaction piece (' + t.season + ', ' + t.when + '): grade both sides, explain each team\'s thinking, and include a quote from each general manager. Pick labels like "2028 R2 (LAC)" mean the original owner\'s 2nd-round pick that year.\n\n' +
      'Acquiring team: ' + teamLine(t.buyer, rec) + '\nReceived: ' + t.got.join(', ') + '\n\nOther team: ' + teamLine(t.seller, rec) + '\nReceived: ' + t.sent.join(', ') +
      '\n\nPlayers involved (current details):\n' + (roster(t.buyer) + '\n' + roster(t.seller)).trim(), [t.buyer, t.seller]);
  };
  S.latestWeek = function () {
    var L = L_();
    if (!L.lastWeekGames || !L.lastWeekGames.length) return null;
    var games = L.lastWeekGames.map(function (id) { return L.schedule.find(function (g) { return g.id === id; }); }).filter(Boolean);
    if (!games.length) return null;
    var rec = N.standings(), wk = games[0].week;
    var fromId = Math.max(0, L.newsId - 400);
    var wkNews = L.news.filter(function (n) { return n.id >= fromId && n.season === L.season && n.when === 'Wk ' + wk; });
    return add('Weekly column', 'Week ' + wk + ' recap', header('weekly column') +
      'Write the Week ' + wk + ' column. Lead with the biggest story, then the key results, standout performances and injuries. Close with a short postgame quote from the week\'s top game.\n\nResults:\n' + games.map(function (g) { return gameLine(g); }).join('\n') +
      '\n\nStandings:\n' + standingsBlock(rec) + '\n\nNews:\n' + newsBlock(wkNews.length ? wkNews[0].id : L.newsId), []);
  };
  S.powerColumn = function () {
    var L = L_(), rec = N.standings();
    return add('Power rankings', L.season + ' power rankings (' + N.stamp().when + ')', header('power rankings') +
      'Write a power rankings column ranking all 32 teams, one bullet each with a one- or two-sentence comment. Use the order given unless the records strongly argue otherwise.\n\nOrder: ' + powerBlock() + '\n\nTeams:\n' + L.teams.map(function (t) { return teamLine(t.id, inSeason() ? rec : null); }).join('\n') +
      '\n\nRecent news:\n' + newsBlock(Math.max(0, L.newsId - 150)), []);
  };

  // ---------- Rendering ----------
  S.render = function (text) {
    var E = N.esc, out = [], para = [];
    function inline(s) { return E(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, '$1<i>$2</i>'); }
    function flush() { if (para.length) { out.push('<p>' + para.map(inline).join(' ') + '</p>'); para = []; } }
    var list = null;
    (text || '').split('\n').forEach(function (raw) {
      var l = raw.trim();
      if (/^[-•]\s+/.test(l)) { flush(); if (!list) list = []; list.push('<li>' + inline(l.replace(/^[-•]\s+/, '')) + '</li>'); return; }
      if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
      if (!l) { flush(); return; }
      if (/^>\s?/.test(l)) { flush(); out.push('<blockquote>' + inline(l.replace(/^>\s?/, '')) + '</blockquote>'); return; }
      if (/^#{1,3}\s+/.test(l)) { flush(); out.push('<h4>' + inline(l.replace(/^#+\s+/, '')) + '</h4>'); return; }
      para.push(l);
    });
    if (list) out.push('<ul>' + list.join('') + '</ul>');
    flush();
    return out.join('');
  };
})(this.NFL = this.NFL || {});
