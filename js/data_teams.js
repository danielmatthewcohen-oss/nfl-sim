// Real 2026 teams, head coaches (2026), general managers, 2025 division finishes.
// conf: 0 = AFC, 1 = NFC. div: 0 East, 1 North, 2 South, 3 West. rank2025: 0 = division winner ... 3 = last.
// Coach ratings (off/def/aggr) and GM styles are the simulator's estimates, not official data.
(function (N) {
  'use strict';
  function gm(name, style) {
    var s = { 'aggressive dealmaker': 0, 'draft-and-develop': 1, 'analytics-driven': 2, 'old-school': 3, 'win-now spender': 4 }[style];
    var g = Object.assign({}, N.AI_GM_STYLES[s]);
    g.name = name;
    return g;
  }
  function hc(name, off, def, aggr, style, since) { return { name: name, off: off, def: def, aggr: aggr, style: style, since: since }; }

  N.AI_GM_STYLES = [
    { style: 'aggressive dealmaker', trade: 0.9, fa: 0.8, bpa: 0.5, picks: 0.85, tradeDown: 0.3, scouting: 0.5, extend: 0.6, restructure: 0.9 },
    { style: 'draft-and-develop', trade: 0.3, fa: 0.3, bpa: 0.8, picks: 1.25, tradeDown: 0.7, scouting: 0.7, extend: 0.7, restructure: 0.4 },
    { style: 'analytics-driven', trade: 0.6, fa: 0.5, bpa: 0.7, picks: 1.1, tradeDown: 0.8, scouting: 0.8, extend: 0.5, restructure: 0.6 },
    { style: 'old-school', trade: 0.4, fa: 0.5, bpa: 0.4, picks: 1.0, tradeDown: 0.3, scouting: 0.4, extend: 0.5, restructure: 0.5 },
    { style: 'win-now spender', trade: 0.7, fa: 0.95, bpa: 0.4, picks: 0.8, tradeDown: 0.2, scouting: 0.5, extend: 0.6, restructure: 1.0 }
  ];

  N.TEAMS_DATA = [
    // AFC East
    { abbr: 'BUF', city: 'Buffalo', name: 'Bills', conf: 0, div: 0, rank2025: 1, colors: ['#00338D', '#C60C30'], owner: 3, hc: hc('Joe Brady', 82, 68, 60, 'offensive guru', 2026), gm: gm('Brandon Beane', 'win-now spender') },
    { abbr: 'MIA', city: 'Miami', name: 'Dolphins', conf: 0, div: 0, rank2025: 2, colors: ['#008E97', '#FC4C02'], owner: 3, hc: hc('Jeff Hafley', 66, 82, 55, 'defensive mastermind', 2026), gm: gm('Jon-Eric Sullivan', 'draft-and-develop') },
    { abbr: 'NE', city: 'New England', name: 'Patriots', conf: 0, div: 0, rank2025: 0, colors: ['#002244', '#C60C30'], owner: 3, hc: hc('Mike Vrabel', 72, 84, 60, 'players\' coach', 2025), gm: gm('Eliot Wolf', 'analytics-driven') },
    { abbr: 'NYJ', city: 'New York', name: 'Jets', conf: 0, div: 0, rank2025: 3, colors: ['#125740', '#FFFFFF'], owner: 2, hc: hc('Aaron Glenn', 68, 80, 55, 'disciplinarian', 2025), gm: gm('Darren Mougey', 'draft-and-develop') },
    // AFC North
    { abbr: 'BAL', city: 'Baltimore', name: 'Ravens', conf: 0, div: 1, rank2025: 1, colors: ['#241773', '#9E7C0C'], owner: 4, hc: hc('Jesse Minter', 68, 86, 60, 'defensive mastermind', 2026), gm: gm('Eric DeCosta', 'analytics-driven') },
    { abbr: 'CIN', city: 'Cincinnati', name: 'Bengals', conf: 0, div: 1, rank2025: 2, colors: ['#FB4F14', '#000000'], owner: 5, hc: hc('Zac Taylor', 82, 66, 55, 'offensive guru', 2019), gm: gm('Duke Tobin', 'old-school') },
    { abbr: 'CLE', city: 'Cleveland', name: 'Browns', conf: 0, div: 1, rank2025: 3, colors: ['#311D00', '#FF3C00'], owner: 2, hc: hc('Todd Monken', 82, 68, 60, 'offensive guru', 2026), gm: gm('Andrew Berry', 'analytics-driven') },
    { abbr: 'PIT', city: 'Pittsburgh', name: 'Steelers', conf: 0, div: 1, rank2025: 0, colors: ['#FFB612', '#101820'], owner: 5, hc: hc('Mike McCarthy', 78, 70, 45, 'CEO type', 2026), gm: gm('Omar Khan', 'aggressive dealmaker') },
    // AFC South
    { abbr: 'HOU', city: 'Houston', name: 'Texans', conf: 0, div: 2, rank2025: 1, colors: ['#03202F', '#A71930'], owner: 3, hc: hc('DeMeco Ryans', 68, 88, 50, 'defensive mastermind', 2023), gm: gm('Nick Caserio', 'aggressive dealmaker') },
    { abbr: 'IND', city: 'Indianapolis', name: 'Colts', conf: 0, div: 2, rank2025: 2, colors: ['#002C5F', '#A2AAAD'], owner: 3, hc: hc('Shane Steichen', 82, 68, 55, 'offensive guru', 2023), gm: gm('Chris Ballard', 'draft-and-develop') },
    { abbr: 'JAX', city: 'Jacksonville', name: 'Jaguars', conf: 0, div: 2, rank2025: 0, colors: ['#006778', '#D7A22A'], owner: 3, hc: hc('Liam Coen', 84, 70, 60, 'offensive guru', 2025), gm: gm('James Gladstone', 'analytics-driven') },
    { abbr: 'TEN', city: 'Tennessee', name: 'Titans', conf: 0, div: 2, rank2025: 3, colors: ['#0C2340', '#4B92DB'], owner: 2, hc: hc('Robert Saleh', 66, 86, 50, 'defensive mastermind', 2026), gm: gm('Mike Borgonzi', 'draft-and-develop') },
    // AFC West
    { abbr: 'DEN', city: 'Denver', name: 'Broncos', conf: 0, div: 3, rank2025: 0, colors: ['#FB4F14', '#002244'], owner: 3, hc: hc('Sean Payton', 86, 72, 60, 'offensive guru', 2023), gm: gm('George Paton', 'old-school') },
    { abbr: 'KC', city: 'Kansas City', name: 'Chiefs', conf: 0, div: 3, rank2025: 2, colors: ['#E31837', '#FFB81C'], owner: 5, hc: hc('Andy Reid', 92, 75, 55, 'offensive guru', 2013), gm: gm('Brett Veach', 'aggressive dealmaker') },
    { abbr: 'LV', city: 'Las Vegas', name: 'Raiders', conf: 0, div: 3, rank2025: 3, colors: ['#000000', '#A5ACAF'], owner: 2, hc: hc('Klint Kubiak', 80, 68, 55, 'offensive guru', 2026), gm: gm('John Spytek', 'draft-and-develop') },
    { abbr: 'LAC', city: 'Los Angeles', name: 'Chargers', conf: 0, div: 3, rank2025: 1, colors: ['#0080C6', '#FFC20E'], owner: 3, hc: hc('Jim Harbaugh', 76, 84, 65, 'disciplinarian', 2024), gm: gm('Joe Hortiz', 'draft-and-develop') },
    // NFC East
    { abbr: 'DAL', city: 'Dallas', name: 'Cowboys', conf: 1, div: 0, rank2025: 1, colors: ['#041E42', '#869397'], owner: 2, hc: hc('Brian Schottenheimer', 76, 70, 50, 'players\' coach', 2025), gm: gm('Jerry Jones', 'old-school') },
    { abbr: 'NYG', city: 'New York', name: 'Giants', conf: 1, div: 0, rank2025: 3, colors: ['#0B2265', '#A71930'], owner: 4, hc: hc('John Harbaugh', 74, 85, 75, 'CEO type', 2026), gm: gm('Joe Schoen', 'old-school') },
    { abbr: 'PHI', city: 'Philadelphia', name: 'Eagles', conf: 1, div: 0, rank2025: 0, colors: ['#004C54', '#A5ACAF'], owner: 3, hc: hc('Nick Sirianni', 80, 74, 80, 'players\' coach', 2021), gm: gm('Howie Roseman', 'aggressive dealmaker') },
    { abbr: 'WSH', city: 'Washington', name: 'Commanders', conf: 1, div: 0, rank2025: 2, colors: ['#5A1414', '#FFB612'], owner: 3, hc: hc('Dan Quinn', 70, 84, 65, 'players\' coach', 2024), gm: gm('Adam Peters', 'analytics-driven') },
    // NFC North
    { abbr: 'CHI', city: 'Chicago', name: 'Bears', conf: 1, div: 1, rank2025: 0, colors: ['#0B162A', '#C83803'], owner: 3, hc: hc('Ben Johnson', 90, 70, 70, 'offensive guru', 2025), gm: gm('Ryan Poles', 'draft-and-develop') },
    { abbr: 'DET', city: 'Detroit', name: 'Lions', conf: 1, div: 1, rank2025: 3, colors: ['#0076B6', '#B0B7BC'], owner: 4, hc: hc('Dan Campbell', 80, 76, 95, 'players\' coach', 2021), gm: gm('Brad Holmes', 'draft-and-develop') },
    { abbr: 'GB', city: 'Green Bay', name: 'Packers', conf: 1, div: 1, rank2025: 1, colors: ['#203731', '#FFB612'], owner: 4, hc: hc('Matt LaFleur', 84, 72, 50, 'offensive guru', 2019), gm: gm('Brian Gutekunst', 'draft-and-develop') },
    { abbr: 'MIN', city: 'Minnesota', name: 'Vikings', conf: 1, div: 1, rank2025: 2, colors: ['#4F2683', '#FFC62F'], owner: 3, hc: hc("Kevin O'Connell", 88, 72, 55, 'offensive guru', 2022), gm: gm('Kwesi Adofo-Mensah', 'analytics-driven') },
    // NFC South
    { abbr: 'ATL', city: 'Atlanta', name: 'Falcons', conf: 1, div: 2, rank2025: 2, colors: ['#A71930', '#000000'], owner: 3, hc: hc('Kevin Stefanski', 82, 70, 55, 'offensive guru', 2026), gm: gm('Ian Cunningham', 'draft-and-develop') },
    { abbr: 'CAR', city: 'Carolina', name: 'Panthers', conf: 1, div: 2, rank2025: 0, colors: ['#0085CA', '#101820'], owner: 2, hc: hc('Dave Canales', 76, 70, 60, 'players\' coach', 2024), gm: gm('Dan Morgan', 'old-school') },
    { abbr: 'NO', city: 'New Orleans', name: 'Saints', conf: 1, div: 2, rank2025: 3, colors: ['#D3BC8D', '#101820'], owner: 3, hc: hc('Kellen Moore', 82, 66, 60, 'offensive guru', 2025), gm: gm('Mickey Loomis', 'win-now spender') },
    { abbr: 'TB', city: 'Tampa Bay', name: 'Buccaneers', conf: 1, div: 2, rank2025: 1, colors: ['#D50A0A', '#34302B'], owner: 3, hc: hc('Todd Bowles', 66, 84, 45, 'defensive mastermind', 2022), gm: gm('Jason Licht', 'old-school') },
    // NFC West
    { abbr: 'ARI', city: 'Arizona', name: 'Cardinals', conf: 1, div: 3, rank2025: 3, colors: ['#97233F', '#000000'], owner: 3, hc: hc('Mike LaFleur', 80, 68, 60, 'offensive guru', 2026), gm: gm('Monti Ossenfort', 'analytics-driven') },
    { abbr: 'LAR', city: 'Los Angeles', name: 'Rams', conf: 1, div: 3, rank2025: 1, colors: ['#003594', '#FFA300'], owner: 4, hc: hc('Sean McVay', 90, 72, 50, 'offensive guru', 2017), gm: gm('Les Snead', 'aggressive dealmaker') },
    { abbr: 'SF', city: 'San Francisco', name: '49ers', conf: 1, div: 3, rank2025: 2, colors: ['#AA0000', '#B3995D'], owner: 4, hc: hc('Kyle Shanahan', 92, 74, 45, 'offensive guru', 2017), gm: gm('John Lynch', 'win-now spender') },
    { abbr: 'SEA', city: 'Seattle', name: 'Seahawks', conf: 1, div: 3, rank2025: 0, colors: ['#002244', '#69BE28'], owner: 4, hc: hc('Mike Macdonald', 70, 92, 55, 'defensive mastermind', 2024), gm: gm('John Schneider', 'aggressive dealmaker') }
  ];

  // Super Bowl LX champion (2025 season): hosts the 2026 kickoff game.
  N.PREV_CHAMP = 'SEA';

  // Real Super Bowl titles won as head coach (job security in the sim).
  N.COACH_RINGS = { 'Andy Reid': 3, 'Sean McVay': 1, 'Sean Payton': 1, 'Nick Sirianni': 1, 'John Harbaugh': 1 };

  // Approximate 2026 ages of head coaches and GMs (estimates; drive retirement odds in the sim).
  N.STAFF_AGE = {
    'Joe Brady': 37, 'Jeff Hafley': 47, 'Mike Vrabel': 51, 'Aaron Glenn': 54, 'Jesse Minter': 43, 'Zac Taylor': 43, 'Todd Monken': 60,
    'Mike McCarthy': 63, 'DeMeco Ryans': 42, 'Shane Steichen': 41, 'Liam Coen': 41, 'Robert Saleh': 47, 'Sean Payton': 63, 'Andy Reid': 68,
    'Klint Kubiak': 39, 'Jim Harbaugh': 63, 'Brian Schottenheimer': 52, 'John Harbaugh': 64, 'Nick Sirianni': 45, 'Dan Quinn': 56,
    'Ben Johnson': 40, 'Dan Campbell': 50, 'Matt LaFleur': 47, "Kevin O'Connell": 41, 'Kevin Stefanski': 44, 'Dave Canales': 45,
    'Kellen Moore': 38, 'Todd Bowles': 63, 'Mike LaFleur': 39, 'Sean McVay': 40, 'Kyle Shanahan': 47, 'Mike Macdonald': 39,
    'Brandon Beane': 50, 'Jon-Eric Sullivan': 50, 'Eliot Wolf': 44, 'Darren Mougey': 42, 'Eric DeCosta': 55, 'Duke Tobin': 60,
    'Andrew Berry': 39, 'Omar Khan': 49, 'Nick Caserio': 50, 'Chris Ballard': 56, 'James Gladstone': 35, 'Mike Borgonzi': 44,
    'George Paton': 56, 'Brett Veach': 48, 'John Spytek': 46, 'Joe Hortiz': 50, 'Jerry Jones': 83, 'Joe Schoen': 46, 'Howie Roseman': 51,
    'Adam Peters': 47, 'Ryan Poles': 40, 'Brad Holmes': 47, 'Brian Gutekunst': 53, 'Kwesi Adofo-Mensah': 44, 'Ian Cunningham': 43,
    'Dan Morgan': 49, 'Mickey Loomis': 70, 'Jason Licht': 55, 'Monti Ossenfort': 47, 'Les Snead': 55, 'John Lynch': 54, 'John Schneider': 55
  };
  // Owners who run their own front office can't be fired.
  N.OWNER_GMS = { 'Jerry Jones': 1 };

  // Known future-pick trades carried into the sim (2027 first-rounders).
  N.PICK_TRADES = [
    { season: 2027, round: 1, orig: 'GB', to: 'DAL' },  // Micah Parsons trade
    { season: 2027, round: 1, orig: 'IND', to: 'NYJ' } // Sauce Gardner trade
  ];

  // Real NFL career and single-game records, for comparison on the Records page.
  N.REAL_CAREER = {
    pa_yd: { v: 89214, name: 'Tom Brady' }, pa_td: { v: 649, name: 'Tom Brady' }, ru_yd: { v: 18355, name: 'Emmitt Smith' }, ru_td: { v: 164, name: 'Emmitt Smith' },
    re_yd: { v: 22895, name: 'Jerry Rice' }, re_rec: { v: 1549, name: 'Jerry Rice' }, re_td: { v: 197, name: 'Jerry Rice' }, sk: { v: 200, name: 'Bruce Smith' }, int: { v: 81, name: 'Paul Krause' }
  };
  N.REAL_GAME = {
    pa_yd: { v: 554, name: 'Norm Van Brocklin', season: 1951 }, pa_td: { v: 7, name: 'Sid Luckman and others', season: 1943 }, ru_yd: { v: 296, name: 'Adrian Peterson', season: 2007 },
    ru_td: { v: 6, name: 'Ernie Nevers', season: 1929 }, re_yd: { v: 336, name: 'Flipper Anderson', season: 1989 }, re_rec: { v: 18, name: 'Brandon Marshall', season: 2009 },
    re_td: { v: 5, name: 'Jerry Rice and others', season: 1990 }, sk: { v: 7, name: 'Derrick Thomas', season: 1990 }, int: { v: 4, name: 'many players', season: null },
    team_pts: { v: 72, name: 'Washington Redskins', season: 1966 }, total_pts: { v: 113, name: 'Washington 72, NY Giants 41', season: 1966 }
  };
  N.REAL_TEAM = { wins: { v: 16, name: '2007 New England Patriots (16-0)' }, pf: { v: 606, name: '2013 Denver Broncos' } };

  // Real NFL single-season records, so the sim can announce when one falls.
  N.REAL_RECORDS = {
    pa_yd: { v: 5477, name: 'Peyton Manning', season: 2013, label: 'Passing yards' },
    pa_td: { v: 55, name: 'Peyton Manning', season: 2013, label: 'Passing TD' },
    ru_yd: { v: 2105, name: 'Eric Dickerson', season: 1984, label: 'Rushing yards' },
    ru_td: { v: 28, name: 'LaDainian Tomlinson', season: 2006, label: 'Rushing TD' },
    re_yd: { v: 1964, name: 'Calvin Johnson', season: 2012, label: 'Receiving yards' },
    re_rec: { v: 149, name: 'Michael Thomas', season: 2019, label: 'Receptions' },
    re_td: { v: 23, name: 'Randy Moss', season: 2007, label: 'Receiving TD' },
    sk: { v: 22.5, name: 'Michael Strahan / T.J. Watt', season: 2021, label: 'Sacks' },
    int: { v: 14, name: 'Night Train Lane', season: 1952, label: 'Interceptions' }
  };
})(this.NFL = this.NFL || {});
