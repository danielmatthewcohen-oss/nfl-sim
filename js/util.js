// Core utilities: seeded RNG (state lives in the league so saves resume exactly), helpers, name pools.
(function (N) {
  'use strict';

  // ---- RNG (mulberry32). State stored on N.L.rng so it serializes with the save. ----
  N.rand = function () {
    var L = N.L;
    var t = (L.rng = (L.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  N.randInt = function (a, b) { return a + Math.floor(N.rand() * (b - a + 1)); };
  N.chance = function (p) { return N.rand() < p; };
  N.pick = function (arr) { return arr[Math.floor(N.rand() * arr.length)]; };
  N.gauss = function (mean, sd) {
    var u = 1 - N.rand(), v = N.rand();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  N.shuffle = function (arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(N.rand() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  N.weighted = function (items, wfn) {
    var tot = 0, i, w = [];
    for (i = 0; i < items.length; i++) { w[i] = Math.max(0, wfn(items[i])); tot += w[i]; }
    if (tot <= 0) return items[Math.floor(N.rand() * items.length)];
    var r = N.rand() * tot;
    for (i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  };
  N.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  N.round1 = function (x) { return Math.round(x * 10) / 10; };
  N.sum = function (arr, f) { var s = 0; for (var i = 0; i < arr.length; i++) s += f ? f(arr[i]) : arr[i]; return s; };
  N.avg = function (arr, f) { return arr.length ? N.sum(arr, f) / arr.length : 0; };
  N.money = function (m) {
    if (m == null || isNaN(m)) return '-';
    var neg = m < 0; m = Math.abs(m);
    var s = m >= 10 ? m.toFixed(1) : m.toFixed(2);
    return (neg ? '-$' : '$') + s + 'M';
  };
  N.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  N.ordinal = function (n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  N.hashStr = function (str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };

  // ---- Positions ----
  N.POS = ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P'];
  N.OFF = { QB: 1, RB: 1, WR: 1, TE: 1, OT: 1, IOL: 1 };
  N.DEF = { EDGE: 1, DT: 1, LB: 1, CB: 1, S: 1 };
  // Starters per position and ideal 53-man counts.
  N.STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, IOL: 3, EDGE: 2, DT: 2, LB: 2, CB: 3, S: 2, K: 1, P: 1 };
  N.ROSTER_TARGET = { QB: 3, RB: 4, WR: 6, TE: 3, OT: 4, IOL: 5, EDGE: 5, DT: 5, LB: 5, CB: 6, S: 4, K: 1, P: 1 };
  N.ROSTER_MIN = { QB: 2, RB: 3, WR: 5, TE: 2, OT: 3, IOL: 4, EDGE: 4, DT: 4, LB: 4, CB: 5, S: 3, K: 1, P: 1 };
  N.ROSTER_MAX = 53;
  // Top-of-market APY in 2026 dollars ($M) by position; scaled with the cap over time.
  N.POS_TOP = { QB: 62, RB: 17, WR: 41, TE: 20, OT: 30, IOL: 24, EDGE: 47, DT: 34, LB: 21, CB: 31, S: 23, K: 6.5, P: 4 };
  // How much each position matters to team strength (used by AI valuation).
  N.POS_WEIGHT = { QB: 2.6, RB: 0.65, WR: 1.0, TE: 0.75, OT: 1.0, IOL: 0.8, EDGE: 1.15, DT: 0.9, LB: 0.7, CB: 1.0, S: 0.75, K: 0.35, P: 0.2 };
  N.POS_NAME = { QB: 'Quarterback', RB: 'Running Back', WR: 'Wide Receiver', TE: 'Tight End', OT: 'Offensive Tackle', IOL: 'Interior OL', EDGE: 'Edge Rusher', DT: 'Defensive Tackle', LB: 'Linebacker', CB: 'Cornerback', S: 'Safety', K: 'Kicker', P: 'Punter' };

  N.BASE_CAP = 301.2; // 2026 salary cap ($M)
  N.MIN_SAL = function (yrsPro) { return yrsPro <= 0 ? 0.885 : yrsPro === 1 ? 1.03 : yrsPro === 2 ? 1.105 : yrsPro <= 6 ? 1.18 : 1.3; };

  // ---- Name pools for generated players, coaches, scouts ----
  N.FIRST = ('James John Michael David Chris Marcus Jordan Tyler Brandon Justin Anthony Malik Darius Jalen Isaiah Elijah Josiah Caleb ' +
    'Jaylen Trey Devin Cameron Terrell Andre Jamal Xavier Tre Kendall Dante Damon Quentin Jaden Cole Mason Logan Hunter Ryan Kyle Zach ' +
    'Austin Blake Garrett Connor Luke Drew Grant Cade Bryce Jace Keshawn DeAndre Demarcus Rashad Lamont Cedric Reggie Tavon Kobe Amari ' +
    'Jahmir Kamari Nate Will Ben Sam Max Noah Ethan Owen Jack Henry Carter Wyatt Brady Tanner Brock Chase Colby Davion Jermaine Terrance ' +
    'Marquise Tyrone Rodney Desmond Javon Khalil Keenan Darnell Antoine Isaac Micah Gabe Silas Rhett Bo Tate Reid Jalon Kenyon Omar Ahmad ' +
    'Emeka Chidi Tobi Ade Kwame Sione Tevita Malakai Keanu Kai Makoa').split(' ');
  N.LAST = ('Smith Johnson Williams Brown Jones Davis Miller Wilson Moore Taylor Anderson Thomas Jackson White Harris Martin Thompson ' +
    'Robinson Clark Lewis Walker Hall Allen Young King Wright Scott Green Baker Adams Nelson Hill Campbell Mitchell Roberts Carter Phillips ' +
    'Evans Turner Parker Collins Edwards Stewart Morris Murphy Cook Rogers Morgan Cooper Peterson Reed Bailey Bell Kelly Howard Ward Cox ' +
    'Richardson Wood Watson Brooks Bennett Gray James Hayes Price Sanders Myers Long Ross Foster Powell Jenkins Perry Russell Sullivan ' +
    'Washington Butler Barnes Fisher Henderson Coleman Simmons Patterson Jordan Reynolds Hamilton Graham Wallace Woods Cole West Owens ' +
    'Marshall Harrison Gibson McDonald Bryant Dixon Hunt Holmes Palmer Wagner Black Stone Mills Grant Boyd Mack Lane Pierce Booker Battle ' +
    'Okafor Adeyemi Mbeki Tuilagi Fonoti Mauga Faleolo Okonkwo Nwosu Ogbonna Diallo Toure Fontenot Thibodeaux Broussard Landry Guidry ' +
    'Kowalski Novak Lindqvist Brennan Gallagher Doyle McCarthy Fitzgerald Donnelly Haskins Pruitt Truitt Tolliver Whitfield Strickland').split(' ');
  N.COLLEGES = ['Alabama', 'Georgia', 'Ohio State', 'Michigan', 'LSU', 'Texas', 'Oregon', 'Clemson', 'Penn State', 'Notre Dame', 'USC', 'Florida',
    'Florida State', 'Miami', 'Oklahoma', 'Tennessee', 'Texas A&M', 'Auburn', 'Ole Miss', 'Wisconsin', 'Iowa', 'Utah', 'Washington', 'TCU', 'Baylor',
    'Kentucky', 'South Carolina', 'Missouri', 'Arkansas', 'NC State', 'North Carolina', 'Virginia Tech', 'Louisville', 'Pittsburgh', 'Minnesota',
    'Nebraska', 'Purdue', 'Illinois', 'Indiana', 'Kansas State', 'Iowa State', 'Oklahoma State', 'Arizona State', 'Arizona', 'Colorado', 'UCLA',
    'Stanford', 'Cal', 'Boise State', 'Memphis', 'Tulane', 'UCF', 'Cincinnati', 'Houston', 'SMU', 'Toledo', 'Western Michigan', 'Appalachian State',
    'James Madison', 'North Dakota State', 'South Dakota State', 'Montana', 'Jackson State', 'Howard', 'Villanova', 'Fresno State', 'San Diego State',
    'Texas Tech', 'Duke', 'Georgia Tech', 'Syracuse', 'Boston College', 'Mississippi State', 'Vanderbilt', 'BYU', 'Oregon State', 'Wake Forest'];

  N.randName = function () { return N.pick(N.FIRST) + ' ' + N.pick(N.LAST); };
})(this.NFL = this.NFL || {});
