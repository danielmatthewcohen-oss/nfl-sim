# Front Office — NFL League Simulator

A watch-and-advance NFL league simulator that starts from the real 2026 league. 32 AI front offices run free agency, the draft, trades, cuts, extensions and coaching changes while you step through the calendar.

## Run it

Open `index.html` in Chrome or Edge (double-click it). No install and no internet needed.

Saves live in the browser's IndexedDB for that location. Use **Saves & Settings → Export to file** to back a league up or move it to another browser.

### On an iPad or iPhone

Open the GitHub Pages address in Safari, then tap **Share → Add to Home Screen**. It opens full-screen with its own icon, and saves stay on the device. On narrower screens the menu moves behind the ☰ button. To bring a league over from a computer, export it there and use **Import** in Saves & Settings on the iPad (send the file to yourself via iCloud Drive, AirDrop or email).

To publish changes, commit and `git push`; GitHub Pages updates within a minute or two.

## The calendar

Training Camp → Weeks 1–18 (trade deadline after Week 9) → Playoffs (14 teams) → Season Wrap-Up (awards, retirements, coach firings) → Re-signing, Franchise Tags and 5th-Year Options → Free Agency (5 waves) → Draft (7 rounds, live board) → UDFA → next Training Camp (progression, new schedule).

Use the top-bar button to take one step, or **Sim ahead…** to jump to the trade deadline, playoffs, Super Bowl, free agency, the draft, the next season, or 3 or 10 seasons.

## Newsroom (Claude storylines)

Open **Newsroom**, paste a Claude API key (create one at console.anthropic.com → API keys) and save. The key stays in this browser's local storage and is sent only to the Claude API. It is never put in save files or exports.

After each single step you take, Claude Opus 5.5 writes the matching story: a season preview, weekly columns, playoff round recaps, the Super Bowl with a postgame press conference, the offseason notebook, free agency previews and winners and losers, draft grades (Round 1, Round 2 and a Day 3 roundup) and a training camp report. Quiet steps are skipped, and so is **Sim ahead**. You can also ask for a game recap from any box score, a trade reaction from the Trade Log (✍), a power rankings column, or last week's column.

Stories stick to what happened in your league. Quotes are invented, and each story shows roughly what it cost (usually 1–5 cents). This feature needs an internet connection; the rest of the simulator works offline.

## What's real vs. estimated

- **Real data:** 2026 projected starters and key backups for all 32 teams, QB2s, kickers and punters, the 2026 draft (rounds 1–2), 2026 head coaches and GMs, and 2025 standings (which drive the NFL schedule formula). It also includes known 2027 first-round pick trades (Parsons, Gardner) and real single-season records.
- **Estimated:** player ratings, most ages, most contract figures, and coach and GM tendencies.
- **Generated:** depth players that fill rosters to 53, all future draft classes, and replacement coaches and GMs.

## Files

- `js/data_teams.js`, `js/data_rosters.js`: the real-world data (one line per player, easy to edit)
- `js/gamesim.js`: play-by-play game engine
- `js/league.js`: calendar, standings, playoffs, awards
- `js/ai.js`: front-office AI (cap, free agency, trades, re-signing, coaching carousel)
- `js/draft.js`: prospects, scouting noise, draft, UDFAs
- `js/players.js`: contracts, salary cap, progression, depth charts
- `js/story.js`: Claude storylines (prompts, streaming, newsroom rendering)
- `js/ui.js`, `js/save.js`: interface and saves
- `test/`: headless Node checks (`node test/harness.js 5` sims 5 seasons and prints league averages; `node test/stories.js` builds every story prompt for a season without calling the API)
