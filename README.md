# NexusTK Power Rank Tracker

A GitHub Pages site that archives the NexusTK
[Top 1000 of Nexus](http://users.nexustk.com/webreport/PowerAll.htm) power
ranking (and the per-path Top 250 pages) once a day and charts the rank of any
character over time, including how much power they need to reach the next
rank, their rank **within their path**, and their **real rank** (what their
rank would be if currently unregistered players were counted).

Power is calculated as `vita + 2 * mana`, using the stats that players expose
on their character pages.

## What the site shows

**Analysis** (`top100.html`) compares class mix and power for the Top 100,
250, 500 or 1000, including published ties. Each historical sample uses that day's membership.
The optional midpoint toggle includes two-sided estimates, not upper bounds.
The leaderboards compare the first and last snapshots of the selected period.
Players absent at the start are listed separately from ranked entrants;
measured gains require observations on both dates. A separate leaderboard
uses two-sided estimate midpoints when either endpoint is estimated.

The **Tracker** (`index.html`) follows selected characters over time.
**Players** (`directory.html`) joins the official Top 1000 and per-path Top 250
with the A–Z character indexes and the clan/subpath lists linked from
[Nexus Atlas](https://www.nexusatlas.com/userlist.php). Its columns sort by
official and path rank, mark, subpath, name, numeric power, vita, mana,
clan, last observed active date and power to next. The path icon sits beside
the path rank; path remains available as a filter. Checkbox menus filter multiple
values within each category, including activity and registration even though
these are no longer separate columns. Subpaths display icons only, with names
available on hover and to screen readers. Power evidence is
separated into observed, estimated and unknown values, sorted in that order.
Cached stats, ordinary ranking bounds and mark minimums alone display `-`.
Hover over power for the observation date or estimate source.
Power, vita and mana turn grey when their check date is more than five days old;
newer figures keep the normal text color.
The four path icons are copied locally from Nexus Atlas. Mark and subpath
icons are supplied by the site owner; four NPC subpath icons are also included
for future directory coverage. The [subpath index](https://www.nexusatlas.com/subpaths/index.php)
provides subpath-to-path mapping. The chart below the unified table
uses the same search and filters, with overall/path and power/vita/mana
controls. Only ranked players with visible stats can be plotted by rank.

The old `rankings.html` address redirects to the chart on Players.

* **Search box** – type a name to add any character who has ever appeared on
  the list; press **×** on a card to remove it. The selection is kept in the
  URL (`#p=inkey,aero`) and in the browser, so links are shareable.
  *Reset to defaults* restores the characters listed in `config.json`
  (currently empty). Previously saved browser selections are kept.
* **Overall / Within path** – switches the cards, the "to pass" tables and
  the chart between the overall Top 1000 and the character's path Top 250
  (Warriors, Rogues, Mages, Poets). Kept in the URL as `view=path`.
* **Cards** – current rank and daily change (both overall and within path),
  real rank (with the list of unregistered players above), the three nearest
  better-ranked players with measured power and the power needed to pass each.
  Expand to include intervening estimates. Cards show 1-, 7- and 30-day gains
  only when measured totals exist for both dates.
* **Chart** – rank over time (1 at the top) for the last 7, 30, 60, 90 or 365 days
  of snapshots (1w / 1m / 2m / 3m / 1y), starting no earlier than the first
  date with data; the selected period is remembered. In the
  overall view, *Show real rank* replaces the official-rank lines with
  real-rank lines.
* **History table** – overall rank, path rank, real rank and power to next
  per day for every selected character.

### Real rank

Players who unregister disappear from the official list. Every player's
last-known power is cached, so *real rank* = official rank + number of
missing players whose last-known power is higher. For players who hide their
stats, power is bounded by the nearest visible neighbours, which can produce
an uncertain range (`#38–#40`). `real_rank_max_absent_days` in `config.json`
limits how long a missing player keeps counting (default: forever).

### Path rank

The four per-path pages each list a Top 250. They add only a handful of
characters that are not already in the overall Top 1000, but they reveal each
player's path and exact rank within it. For players never listed on a path page,
the build infers the path from titles unique to one path in the archive
(for example, Essence is a poet). This does not assign a path rank.
A player who drops out of the overall
Top 1000 but is still on a path page is still registered and is not counted
as unregistered for real rank.

### Power to next

History compares against the nearest better-ranked player with visible stats.
Cards and Players also consider closer estimated targets. Tied ranks are skipped.
For a hidden player, the build checks when a visible player moved from below
to immediately above them among visible rivals in the overall rankings.
Their measured power before and after brackets the crossing, assuming the hidden
player's power stayed constant. Missing days are labelled `Est. (gap)`.
If only the later measurement is available, including a first appearance below
a visible rival, `Est. ≤` shows an upper bound, not a confirmed crossing.
These historical estimates can go stale. They never supply vita, mana, rank
chart points or real-rank inputs. Estimated gaps subtract measured own power and
are sorted by their upper endpoint.

The graph icon on Players opens a dated table and power graph for 1w, 1m,
2m, 3m, 6m, 1y or all available history. Blue points are recorded stats.
The power activity calendar here and on Tracker shows the last 365 days
or a selected calendar year. Green reflects increases since the prior
measurement. Stripes mark changes spanning multiple days, not a single
day's earnings. Turn on estimates to include two-sided midpoints; orange
outlines flag changes with an estimated endpoint. Blank dates are not
evidence of inactivity. Select a square for its date, power and change.
Orange marks show pass ranges or upper bounds on evidence dates only.
Rank climbs and power gains compare consecutive records; `≈` marks gains
using an estimated midpoint. A missing rank or one-sided bound is not zero.
When a hidden player overtakes someone, the upper endpoint comes from the
nearest visible player above. The lower endpoint uses measured power or a
direct pass floor from someone now below, assuming no power loss. Inferred
overtakes are never reused as evidence for further estimates.
For the same player, each estimate retains at least the previous measurement
or stronger intervening minimum, assuming no power loss. A new measurement
resets this floor. Estimates below that floor are discarded.

### Power chart navigator

On Tracker (Power), individual stat history and Analysis, the mini chart
shows the full series. Drag its blue handles to resize the window, drag the
selection or date label to pan, or click outside to recenter. Focus a handle
or the selection and use the arrow keys for single steps, Shift for seven,
or Home/End for the boundaries. Choose a preset to reset the window.
Analysis uses snapshot dates and recalculates rankings, gains and class mix
for the selected endpoints. The activity calendar stays independent.

## Layout

| Path | Purpose |
| --- | --- |
| `config.json` | Characters with full daily tracking, and fetch settings. |
| `scripts/powerrank.py` | Stdlib-only Python: `fetch` archives today's data, `build` regenerates the site data. |
| `data/raw/YYYY-MM-DD.htm`, `YYYY-MM-DD-<path>.htm` | Raw archived copies of the overall and per-path ranking pages. |
| `data/snapshots/YYYY-MM-DD.json` | Parsed rankings (overall and per path) plus every character stat looked up that day. Source of truth. |
| `data/players.json` | Per-player daily series (rank, power to next, real-rank extras), current state and last-known power for every player ever seen. What the site reads. Derived. |
| `data/directory.json` | Latest full directory with links to its A–Z and clan/subpath sources, refreshed daily. Activity and membership are a current snapshot rather than historical rank data. |
| `data/history.json` | Human-readable daily record (stats, next player, real rank) for the `config.json` characters. Derived. |
| `data/stat-history.json` | Maps ranked players and dates to `[vita, mana]`, `[vita, mana, "bils.ca"]` or pass evidence. Snapshot observations take precedence. |
| `data/backfill/bils/` | Full public Bils measurements by initial, loaded on demand for selected players and directory history. |
| `index.html`, `app.js` | The tracker page (Chart.js via CDN). |
| `rankings.html` | Redirect from the former separate rankings page to the Players chart. |
| `common.js`, `style.css` | Shared helpers and styles. |
| `.github/workflows/fetch.yml` | Daily cron: fetch + build + directory, then commit the result. |

## Setup

1. Push this directory to the `main` branch of a GitHub repository.
2. **Settings → Pages**: Source "Deploy from a branch", branch `main`, folder `/ (root)`.
3. **Actions** tab: run "Daily ranking snapshot" once via *Run workflow* to
   confirm it works (it takes ~20 minutes because of the character lookups).
   Afterwards it is scheduled every day at 06:00 JST (21:00 UTC on the
   previous day). GitHub Actions may delay scheduled starts, and fetching
   takes about 20 minutes, so updated data appears after the job finishes.

The site is then served at `https://<user>.github.io/<repo>/`.

> GitHub disables cron workflows in repositories with no activity for 60 days.
> The bot's daily commits normally keep it alive, but if the chart stops
> updating, check the Actions tab and re-enable the workflow.

## Configuration (`config.json`)

| Key | Default | Meaning |
| --- | --- | --- |
| `tracked` | `[]` | Characters selected by default on the site; an empty list starts with no selection. Their stats and neighbours are always looked up first, and they get a readable record in `history.json`. Add or remove names at any time; `build` back-fills from the archived snapshots. |
| `request_delay_seconds` | `1.0` | Pause between requests to the site. |
| `stats_refresh_days` | `1` | Re-fetch a character page only if the last lookup is at least this many days old. |
| `max_lookups_per_run` | `1100` | Safety cap on character lookups per run (tracked characters and their neighbours are always looked up first). |
| `max_lookups_above` | `10` | How far to walk up the list past hidden stats to find the "next" player. |
| `max_consecutive_errors` | `20` | Stop looking up stats for the day after this many consecutive failures. |
| `min_rows` | `500` | Refuse to archive a ranking page with fewer rows (guards against error pages). |
| `min_path_rows` | `100` | Skip a per-path page with fewer rows for the day. |
| `real_rank_max_absent_days` | `null` | Ignore missing players last seen more than this many days ago when computing real rank. |

## Running locally

```sh
python3 scripts/powerrank.py --cache-dir .cache fetch   # archive today's page + stats
python3 scripts/powerrank.py build                       # regenerate history, players and stat-history JSON
python3 scripts/powerrank.py directory                   # fetch all A-Z and clan/subpath lists
python3 -m http.server 8000                              # open http://localhost:8000
```

`--cache-dir` (or `POWERRANK_CACHE_DIR`) stores every fetched page locally so
repeated development runs never re-hit the site. `fetch --max-lookups N`
limits character lookups for a quick run.

For a one-time Bils backfill, run `python3 scripts/backfill_bils.py` and then
`python3 scripts/powerrank.py build`. The importer checks the union of directory
and ranked names, prioritizing those with dated stats. It pauses one second
between profiles and saves only validated date, vita and mana records.
Use `--limit 10` for a small batch. Rerun without a limit to resume from
`.cache/bils/`. Completed profiles are checkpointed individually; public
history files update every 50 profiles and on exit. Older Bils records
do not replace current hidden stats.

`players.json` holds one value per player per day for each series, so it grows
by roughly 7 MB (about 1 MB gzipped) per year of snapshots. If that ever gets
unwieldy the series can be split into one file per year.

### Load on users.nexustk.com

The directory job also checks up to 25 additional registered characters per
day outside the ranking lists, carrying those stats forward in `directory.json`.
Use `directory --max-lookups 0` for a source-only refresh.

The daily job makes five requests for the ranking pages, 55 requests for the
26 A–Z and 29 clan/subpath pages (four concurrent), and one request per
ranked character (~1060 static HTML files, fetched directly from
`/userfiles/<name>.html` rather than through the redirecting CGI), paced by
`request_delay_seconds`. Set `stats_refresh_days` to e.g. `7` to spread the
lookups over a week (~150 per day) if you want to be lighter on the site;
tracked characters and their neighbours are still refreshed daily.

The official membership legend defines active as played within 15 days,
inactive as 15–30 days, and absent as 30+ days. It does not provide a precise
last-login timestamp. The Players table records the last directory date on
which a player was observed with an active indicator, starting with this
feature's first snapshot. N/A means no such observation yet. A–Z entries
confirm registration but show only names and titles; a missing mark or
activity means unknown. Mark lower bounds follow the game's Il/Ee/Sam/Sa
San requirements (160k/320k/640k/1.28m power); a player can have much more.
