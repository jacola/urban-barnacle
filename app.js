(function () {
  "use strict";

  const { fmt, pathName, pathPlural, el, link, seriesDelta, deltaNode, loadPlayers } = window.PR;
  const COLORS = ["#2563eb", "#dc2626", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d"];
  const STORAGE_KEY = "powerrank.selected";
  const VIEW_KEY = "powerrank.view";
  const CHART_RANGE_KEY = "powerrank.chartRange";
  const CHART_RANGE_DAYS = { "1w": 7, "1m": 30, "2m": 60, "3m": 90, "1y": 365, all: null };
  const TABLE_ROWS = 30;
  const NEXT_ROWS = 3;

  // data.players: players.json - per-player daily series (rank, path rank, gap to next,
  // real-rank extras) plus current state for every player who has ever appeared on a list.
  const data = { players: null };
  let selected = [];
  let view = "overall"; // "overall" ranks or "path" (rank within the player's path Top 250)
  let chartRange = "1m";
  let powerWindow = null;
  let chart = null;
  let showAllRows = false;

  // ------------------------------------------------------------------ helpers

  function player(key) {
    return data.players.players[key];
  }

  function color(index) {
    return COLORS[index % COLORS.length];
  }

  // Rank on the given day index, or null when the player was not on the list.
  function rankOn(p, dayIndex) {
    return p.ranks[dayIndex] || null;
  }

  // Rank within the player's path Top 250 on that day, or null.
  function pathRankOn(p, dayIndex) {
    return p.path_ranks[dayIndex] || null;
  }

  // Rank in the current view (overall or within path).
  function viewRankOn(p, dayIndex) {
    return view === "path" ? pathRankOn(p, dayIndex) : rankOn(p, dayIndex);
  }

  // Official rank plus unregistered players definitely above; max includes uncertain ones.
  function realRankOn(p, dayIndex) {
    const rank = rankOn(p, dayIndex);
    return rank == null ? null : { rank: rank + p.unreg[dayIndex], max: rank + p.unreg_max[dayIndex] };
  }

  // Nearest better-ranked player with visible stats on that day, and the power needed to pass them.
  function nextOn(p, dayIndex) {
    const index = p.next[dayIndex];
    if (!index) return null;
    const key = data.players.keys[index - 1];
    const q = player(key);
    const rank = rankOn(q, dayIndex);
    const own = rankOn(p, dayIndex);
    return { key, name: q.name, rank, gap: p.gaps[dayIndex] || null, between: rank != null && own != null ? own - rank - 1 : 0 };
  }

  // Change versus the previous day the player had a value in the series (positive = climbed).
  function delta(p, dayIndex, series = rankOn) {
    return seriesDelta(series === pathRankOn ? p.path_ranks : p.ranks, dayIndex);
  }

  // Absent (unregistered) players whose last-known power is above this player's bounds today.
  function unregisteredAbove(p) {
    const today = p.today;
    const definite = [];
    const possible = [];
    if (!today) return { definite, possible };
    for (const key of data.players.absent) {
      const other = player(key);
      if (!other) continue;
      if (today.hi != null && other.lo > today.hi) definite.push(other);
      else if (other.hi == null || other.hi > today.lo) possible.push(other);
    }
    const byPower = (a, b) => (b.lo || 0) - (a.lo || 0);
    definite.sort(byPower);
    possible.sort(byPower);
    return { definite, possible };
  }

  // ------------------------------------------------------------------ selection & view

  function readSelection() {
    const fromHash = new URLSearchParams(location.hash.slice(1)).get("p");
    if (fromHash) return fromHash.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(stored)) return stored;
    } catch (error) {
      /* ignore corrupt storage */
    }
    return [...data.players.tracked];
  }

  function readView() {
    const fromHash = new URLSearchParams(location.hash.slice(1)).get("view");
    if (fromHash === "path" || fromHash === "overall") return fromHash;
    try {
      if (localStorage.getItem(VIEW_KEY) === "path") return "path";
    } catch (error) {
      /* ignore */
    }
    return "overall";
  }

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
      localStorage.setItem(VIEW_KEY, view);
    } catch (error) {
      /* storage unavailable */
    }
    const params = [];
    if (selected.length) params.push(`p=${selected.join(",")}`);
    if (view === "path") params.push("view=path");
    window.history.replaceState(null, "", location.pathname + location.search + (params.length ? `#${params.join("&")}` : ""));
  }

  function addPlayer(key) {
    if (!player(key) || selected.includes(key)) return;
    selected.push(key);
    persistState();
    render();
  }

  function removePlayer(key) {
    selected = selected.filter((k) => k !== key);
    persistState();
    render();
  }

  function resetSelection() {
    selected = [...data.players.tracked];
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* ignore */
    }
    persistState();
    render();
  }

  function setView(next) {
    view = next;
    document.querySelectorAll('input[name="view"]').forEach((input) => (input.checked = input.value === view));
    document.getElementById("show-real").disabled = view === "path";
    persistState();
    render();
  }

  // ------------------------------------------------------------------ search

  function setupSearch() {
    const input = document.getElementById("search");
    const list = document.getElementById("suggestions");
    const everyone = Object.entries(data.players.players).map(([key, p]) => ({ key, ...p }));

    function matches(query) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const rows = everyone.filter((p) => !selected.includes(p.key) && p.name.toLowerCase().includes(q));
      rows.sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q);
        const bStarts = b.name.toLowerCase().startsWith(q);
        if (aStarts !== bStarts) return aStarts ? -1 : 1;
        const aRank = a.today ? a.today.rank : 100000 + a.last_rank;
        const bRank = b.today ? b.today.rank : 100000 + b.last_rank;
        return aRank - bRank;
      });
      return rows.slice(0, 12);
    }

    function show() {
      const rows = matches(input.value);
      list.replaceChildren();
      if (!input.value.trim()) {
        list.hidden = true;
        return;
      }
      if (!rows.length) {
        list.append(el("li", { class: "empty" }, "No player with that name has appeared on the list."));
      }
      for (const p of rows) {
        const status = p.today
          ? [p.today.rank != null ? `#${p.today.rank}` : null, p.today.path_rank != null ? `${pathName(p.path)} #${p.today.path_rank}` : null].filter(Boolean).join(" · ")
          : `last seen ${p.last_active}`;
        list.append(
          el(
            "li",
            {},
            el(
              "button",
              { type: "button", onclick: () => choose(p.key) },
              el("span", {}, `${p.name} `, el("span", { class: "muted" }, p.title)),
              el("span", { class: "rank" }, status)
            )
          )
        );
      }
      list.hidden = false;
    }

    function choose(key) {
      addPlayer(key);
      input.value = "";
      list.hidden = true;
      input.focus();
    }

    input.addEventListener("input", show);
    input.addEventListener("focus", show);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        const first = matches(input.value)[0];
        if (first) choose(first.key);
        event.preventDefault();
      } else if (event.key === "Escape") {
        list.hidden = true;
      } else if (event.key === "ArrowDown") {
        const firstButton = list.querySelector("button");
        if (firstButton) {
          firstButton.focus();
          event.preventDefault();
        }
      }
    });
    list.addEventListener("keydown", (event) => {
      const buttons = [...list.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      if (event.key === "ArrowDown" && index < buttons.length - 1) buttons[index + 1].focus();
      else if (event.key === "ArrowUp" && index > 0) buttons[index - 1].focus();
      else if (event.key === "ArrowUp" && index === 0) input.focus();
      else if (event.key === "Escape") {
        list.hidden = true;
        input.focus();
      } else return;
      event.preventDefault();
    });
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".search")) list.hidden = true;
    });
  }

  // ------------------------------------------------------------------ cards

  function absentList(players, label) {
    if (!players.length) return null;
    return el(
      "details",
      { class: "absent-list" },
      el("summary", { class: "muted" }, label),
      el(
        "ul",
        {},
        ...players.map((a) =>
          el(
            "li",
            {},
            link(a.key || a.name.toLowerCase(), a.name),
            ` — ${a.lo === a.hi ? fmt(a.lo) + " power" : `${fmt(a.lo)}–${a.hi == null ? "?" : fmt(a.hi)} power`}, last seen #${a.last_rank} on ${a.last_seen}`
          )
        )
      )
    );
  }

  function realRankNode(p) {
    const today = p.today;
    const { definite, possible } = unregisteredAbove(p);
    const realRank = today.rank + definite.length;
    const wrap = el("div", { class: "real" });
    if (!definite.length && !possible.length) {
      wrap.append(el("span", { class: "muted" }, "Real rank #", String(realRank), " · no unregistered players above"));
      return wrap;
    }
    const range = possible.length ? `#${realRank}–#${realRank + possible.length}` : `#${realRank}`;
    wrap.append("Real rank ", el("strong", {}, range));
    const parts = [];
    if (definite.length) parts.push(`${definite.length} unregistered above`);
    if (possible.length) parts.push(`${possible.length} uncertain`);
    const detail = absentList([...definite, ...possible], "details");
    if (detail) {
      detail.querySelector("summary").after(el("div", { class: "muted" }, parts.join(", ")));
      wrap.append(" ", detail);
    }
    return wrap;
  }

  // Keep intervening estimates without counting them against the measured limit.
  // In the path view only players of the same path count, ordered by their path rank.
  function visibleAbove(p, limit) {
    const own = p.today;
    const inPath = view === "path";
    const ownRank = inPath ? own.path_rank : own.rank;
    const rows = [];
    if (ownRank == null) return rows;
    for (const key of data.players.keys) {
      const q = player(key);
      const t = q.today;
      if (!t || (t.power == null && !t.estimate)) continue;
      if (t.estimate && own.power != null && t.estimate.hi <= own.power) continue;
      if (inPath && q.path !== p.path) continue;
      const rank = inPath ? t.path_rank : t.rank;
      if (rank == null || rank >= ownRank) continue;
      rows.push({ key, name: q.name, rank, power: t.power, estimate: t.estimate });
    }
    rows.sort((a, b) => b.rank - a.rank || Number(!!a.estimate) - Number(!!b.estimate));
    const last = rows.filter(r => !r.estimate)[limit - 1];
    return last ? rows.slice(0, rows.indexOf(last) + 1) : rows;
  }

  function compactEstimate(e, base = 0) {
    const compact = n => n < 1000 ? String(n) : `${Math.floor(n / 1000)}k`;
    const hi = compact(e.hi - base);
    if (e.lo == null) return `≤${hi}`;
    const lo = compact(Math.max(0, e.lo - base));
    return lo === hi ? hi : `${lo}-${hi}`;
  }

  function nextTable(p) {
    const today = p.today;
    const inPath = view === "path";
    const ownRank = inPath ? today.path_rank : today.rank;
    const wrap = el("div", { class: "next" });
    if (ownRank == null) {
      const reason = inPath
        ? p.path
          ? `Not in the top 250 ${pathPlural(p.path)} today.`
          : "Path unknown (not in any path Top 250)."
        : "Not in the overall top 1000 today.";
      wrap.append(el("p", { class: "gap muted" }, reason));
      return wrap;
    }
    if (ownRank === 1) {
      wrap.append(el("p", { class: "gap" }, inPath ? `Top ${pathName(p.path)}` : "Top of the list"));
      return wrap;
    }
    const rows = visibleAbove(p, NEXT_ROWS);
    if (!rows.length) {
      wrap.append(el("p", { class: "gap muted" }, "No visible stats above"));
      return wrap;
    }
    const known = today.power != null;
    const estimates = rows.filter(r => r.estimate);
    const table = el(
      "table",
      { class: "next-table" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", {}, inPath ? "To pass in path" : "To pass"),
          el("th", { class: "num" }, known ? "Power needed" : "Their power")
        )
      )
    );
    const body = el("tbody");
    rows.forEach(r => {
      const cell = el("td", { class: "num" });
      if (r.estimate) {
        const base = today.power ?? 0;
        cell.title = `${window.PR.estimateText(r.estimate, base)} · ${window.PR.estimateTitle(r.estimate)}`;
        cell.append(compactEstimate(r.estimate, base));
      } else if (!known) {
        cell.append(fmt(r.power));
      } else {
        const gap = r.power - today.power;
        const text = fmt(gap);
        cell.append(gap <= 0 ? el("span", { class: "muted", title: "Ranking not refreshed yet" }, text) : text);
      }
      const name = el("td", {}, el("span", { class: "muted" }, `#${r.rank} `), link(r.key, r.name));
      const row = el("tr", {}, name, cell);
      if (r.estimate) {
        row.className = "estimated";
        row.hidden = true;
      }
      body.append(row);
    });
    table.append(body);
    const onlyEstimates = estimates.length === rows.length;
    table.hidden = onlyEstimates;
    wrap.append(table);
    if (estimates.length) {
      const toggle = el("button", { type: "button", class: "link-button estimate-toggle", "aria-expanded": "false" },
        `${estimates.length} estimate${estimates.length === 1 ? "" : "s"}`);
      toggle.addEventListener("click", () => {
        const expand = toggle.getAttribute("aria-expanded") === "false";
        toggle.setAttribute("aria-expanded", String(expand));
        table.hidden = onlyEstimates && !expand;
        for (const row of body.querySelectorAll(".estimated")) row.hidden = !expand;
      });
      wrap.prepend(toggle);
    }
    if (!known) wrap.append(el("p", { class: "stats" }, "Own stats are hidden, so the gap is unknown."));
    return wrap;
  }

  // "#86 ▲1" for the current view, with the other view's rank underneath.
  function rankHeader(p, lastDay) {
    const inPath = view === "path";
    const primary = inPath ? pathRankOn(p, lastDay) : rankOn(p, lastDay);
    const primaryDelta = delta(p, lastDay, inPath ? pathRankOn : rankOn);
    const secondary = inPath ? rankOn(p, lastDay) : pathRankOn(p, lastDay);
    const secondaryDelta = delta(p, lastDay, inPath ? rankOn : pathRankOn);

    const big = el("div", { class: "rank" }, primary == null ? "—" : `#${primary}`);
    if (primary != null && primaryDelta) big.append(deltaNode(primaryDelta, "small"));
    if (inPath) big.append(el("small", { class: "muted rank-label" }, p.path ? pathName(p.path) : "path unknown"));

    const sub = el("div", { class: "rank-sub" });
    if (inPath) {
      sub.append(secondary == null ? "Not in the overall top 1000" : `Overall #${secondary}`);
    } else if (!p.path) {
      sub.append(el("span", { class: "muted" }, "Path unknown (not in any path Top 250)"));
    } else {
      sub.append(secondary == null ? `${pathName(p.path)} · not in the top 250` : `${pathName(p.path)} #${secondary}`);
    }
    if (secondary != null && secondaryDelta) sub.append(deltaNode(secondaryDelta));
    return [big, sub];
  }

  function lastSeenText(p) {
    const where = p.last_rank != null ? `#${p.last_rank} overall` : p.last_path_rank != null ? `${pathName(p.path)} #${p.last_path_rank}` : "on the lists";
    return `Not on any list today (unregistered?). Last seen ${where} on ${p.last_active}.`;
  }

  function daysBefore(date, days) {
    return new Date(Date.parse(date) - days * 86400000).toISOString().slice(0, 10);
  }

  function addMeasurements(history) {
    for (const [key, days] of Object.entries(history)) {
      const p = player(key);
      if (!p) continue;
      for (const [date, value] of Object.entries(days)) {
        if (!Array.isArray(value)) {
          (p.estimates ??= new Map()).set(date, value);
          continue;
        }
        const [vita, mana, source] = value;
        const power = vita + 2 * mana;
        if (p.totals?.get(date)?.power === power) continue;
        (p.totals ??= new Map()).set(date, { vita, mana, power, source });
      }
    }
  }

  async function addBilsHistory(p) {
    const days = await window.PR.loadBils(p.key);
    const latest = Object.keys(days).sort().at(-1);
    if (!latest) return;
    for (const [date, [vita, mana]] of Object.entries(days)) {
      if (p.totals?.has(date)) continue;
      (p.totals ??= new Map()).set(date, { vita, mana, power: vita + 2 * mana, source: "bils.ca" });
    }
    if (p.gains && p.totals?.size > 1) {
      p.history = reconstructStats(p.totals, p.gains, p.key === "inkey" || p.key === "aero");
    }
    if (!p.stats || latest > p.stats.date) p.lastBils = { date: latest, ...p.totals.get(latest) };
    if (selected.includes(p.key)) {
      renderCards();
      if (typeof Chart !== "undefined") renderChart();
    }
  }

  async function loadProgress(file) {
    const response = await fetch(`data/backfill/${file}.csv`, { cache: "no-store" });
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    // Both trial exports contain only character keys, ISO dates, numbers and source IDs.
    for (const line of (await response.text()).trim().split(/\r?\n/).slice(1)) {
      const [key, date, vita, mana, power, source, exp] = line.split(",");
      const p = player(key);
      if (!p) continue;
      if (file === "stats") {
        (p.totals ??= new Map()).set(date, { vita: +vita, mana: +mana, power: +power, source });
      } else {
        (p.exp ??= new Map()).set(date, +exp);
        (p.gains ??= new Map()).set(date, { vita: +vita, mana: +mana });
      }
    }
  }

  function reconstructStats(observed, gains, allowEarlier) {
    const history = new Map(observed);
    const dates = new Set([...observed.keys(), ...gains.keys()]);
    let anchor, vita, mana;
    const firstObserved = [...observed.keys()].sort()[0];
    for (const date of [...dates].sort().reverse()) {
      if (!allowEarlier && date < firstObserved) break;
      const actual = observed.get(date);
      if (actual) {
        anchor = date;
        ({ vita, mana } = actual);
      }
      const gain = gains.get(date);
      if (!anchor || !gain) continue;
      // A dated balance includes that day's gain. Undo it only for earlier dates.
      if (!actual) {
        history.set(date, { vita, mana, power: vita + 2 * mana, anchor, extrapolated: date < firstObserved });
      }
      vita -= gain.vita;
      mana -= gain.mana;
      if (vita < 0 || mana < 0) anchor = null;
    }
    return history;
  }

  function statSummary(p) {
    const t = p.today;
    const totals = el("div", { class: "totals" });
    for (const [label, value] of [["Power", t.power], ["HP", t.vita], ["MP", t.mana]]) {
      totals.append(el("div", {}, label, el("strong", {}, fmt(value))));
    }
    if (p.totals.size < 2) return totals;
    const gains = el("div", { class: "gains" });
    for (const days of [1, 7, 30]) {
      const past = p.totals.get(daysBefore(t.date, days));
      if (past?.power == null) continue;
      const gain = t.power - past.power;
      const direction = gain > 0 ? "up" : gain < 0 ? "down" : "";
      gains.append(el("div", {}, `${days}d power`, el("strong", { class: direction }, (gain > 0 ? "+" : "") + fmt(gain))));
    }
    return gains.childElementCount ? el("div", {}, totals, gains) : totals;
  }

  function renderCards() {
    const cards = document.getElementById("cards");
    cards.replaceChildren();
    if (!selected.length) {
      cards.append(el("p", { class: "muted" }, "No characters selected. Use the search box to add one."));
      return;
    }
    const lastDay = data.players.dates.length - 1;
    selected.forEach((key, index) => {
      const p = player(key);
      const card = el("article", { class: "card" });
      card.style.borderLeftColor = color(index);
      card.append(el("button", { class: "remove", type: "button", title: "Remove from view", "aria-label": `Remove ${p ? p.name : key}`, onclick: () => removePlayer(key) }, "×"));

      if (!p) {
        card.classList.add("absent");
        card.append(el("h3", {}, key), el("p", { class: "muted" }, "Never appeared on the list in any snapshot."));
        cards.append(card);
        return;
      }
      const heading = el("h3", {}, link(key, p.name));
      if (p.title) heading.append(" ", el("span", { class: "title" }, p.title));
      card.append(heading);

      const today = p.today;
      const last = p.lastBils ?? p.stats;
      if (today) {
        card.append(...rankHeader(p, lastDay));
        if (today.rank != null) card.append(realRankNode(p));
        if (today.power != null) card.append(statSummary(p));
        else if (today.estimate) card.append(el("p", { class: "stats" },
          `Power: ${window.PR.estimateText(today.estimate)} · ${window.PR.estimateTitle(today.estimate)}`));
        else card.append(el("p", { class: "stats" }, today.stats_status === "no_page"
          ? "No character page." : "Own stats are hidden on the character page."));
        card.append(el("p", { class: "stats" }, `as of ${today.date}`));
        if (today.power == null && last) card.append(el("p", { class: "stats" },
          `Last observed${p.lastBils ? " on Bils.ca" : ""} (${last.date}): ${fmt(last.power)} power · ${fmt(last.vita)} HP · ${fmt(last.mana)} MP`));
        card.append(nextTable(p));
      } else {
        card.classList.add("absent");
        card.append(
          el("div", { class: "rank muted" }, "—"),
          el("p", { class: "gap" }, lastSeenText(p)),
          el("p", { class: "stats" }, last ? `Last known power ${fmt(last.power)} · Vita ${fmt(last.vita)} · Mana ${fmt(last.mana)} (${last.date})` : "No recorded stats.")
        );
      }
      cards.append(card);
    });
  }

  // ------------------------------------------------------------------ chart

  function periodKey(date, period) {
    if (period === "year") return date.slice(0, 4);
    if (period === "month") return date.slice(0, 7);
    if (period === "week") return daysBefore(date, (new Date(date).getUTCDay() + 6) % 7);
    return date;
  }

  function groupHistory(datasets, latest, period, exp, days) {
    const labels = new Set();
    if (days) {
      for (let i = 0; i < days; i++) labels.add(periodKey(daysBefore(latest, i), period));
    }
    const groups = datasets.map(({ data }) => {
      const entries = new Map();
      for (const point of data) {
        if (point.y == null) continue;
        const key = periodKey(point.x, period);
        labels.add(key);
        // Spending is additive; balances and ranks use the last available reading.
        entries.set(key, exp ? (entries.get(key) ?? 0) + point.y : { ...point, date: point.x, x: key });
      }
      return entries;
    });
    const dates = [...labels].sort();
    datasets.forEach((dataset, i) => {
      dataset.data = dates.map((date) => groups[i].get(date) ?? (exp ? null : { x: date, y: null }));
      if (exp) {
        dataset.borderWidth = 0;
        dataset.maxBarThickness = 32;
      } else {
        const maxDays = { day: 1, week: 7, month: 31, year: 366 }[period];
        dataset.spanGaps = true;
        dataset.segment = { borderDash: ({ p0, p1 }) =>
          Date.parse(p1.raw.x) - Date.parse(p0.raw.x) > maxDays * 86400000 ? [6, 4] : [] };
        dataset.tension = 0;
      }
    });
    return dates;
  }

  function renderChart(sliding = false) {
    if (typeof Chart === "undefined") return;
    const dates = data.players.dates;
    const inPath = view === "path";
    const metric = document.getElementById("metric");
    const rank = metric.value === "rank";
    const exp = metric.value === "exp";
    const relativeInput = document.getElementById("relative");
    relativeInput.disabled = exp;
    const relative = !exp && relativeInput.checked;
    const absoluteRank = rank && !relative;
    const realInput = document.getElementById("show-real");
    realInput.disabled = inPath || !rank;
    const showReal = rank && !inPath && realInput.checked;
    const latest = dates[dates.length - 1];
    const power = metric.value === "power";
    const nav = document.getElementById("power-nav");
    if (!power) {
      nav.hidden = true;
      powerWindow = null;
    }
    const until = powerWindow?.[1] ?? latest;
    // Include the baseline day for changes so the chart agrees with the gain cards.
    const cutoff = powerWindow?.[0] ?? (chartRange === "all" ? "" : daysBefore(latest, CHART_RANGE_DAYS[chartRange] - (relative ? 0 : 1)));
    if (power && sliding !== true) {
      const series = selected.map((key, i) => {
        const p = player(key);
        const points = Array.from(p?.history ?? p?.totals ?? [], ([date, row]) => ({ date, y: row.power }))
          .filter(pt => pt.date <= latest).sort((a, b) => a.date.localeCompare(b.date));
        return { data: points, color: color(i) };
      });
      window.PR.navigator(nav, series, latest, [cutoff, until], range => {
        powerWindow = range;
        document.querySelectorAll('input[name="chart-range"]').forEach(input => { input.checked = false; });
        renderChart(true);
      });
    }
    const visibleDates = dates.map((date, i) => ({ date, i })).filter(({ date }) => date >= cutoff);
    const datasets = [];
    let firstWithData = null;

    selected.forEach((key, index) => {
      const p = player(key);
      if (!p) return;
      const points = rank ? visibleDates.map(({ date, i }) => {
        if (showReal) {
          const real = realRankOn(p, i);
          return { x: date, y: real ? real.rank : null, real };
        }
        return { x: date, y: viewRankOn(p, i) };
      }) : Array.from((exp ? p.exp : p.history ?? p.totals) ?? [])
        .filter(([date]) => date >= cutoff && date <= until)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, row]) => ({ x: date, y: exp ? row : row[metric.value], row: exp ? null : row }));
      const start = points.find((point) => point.y != null);
      if (!start) return;
      const baseline = start.y;
      points.forEach((pt) => {
        if (pt.y == null) return;
        if (relative && start.row?.anchor) pt.estimatedBaseline = true;
        if (relative) pt.y = rank ? baseline - pt.y : pt.y - baseline;
        if (firstWithData == null || pt.x < firstWithData) firstWithData = pt.x;
      });
      datasets.push({
        label: showReal ? `${p.name} (real)` : rank && inPath && p.path ? `${p.name} (${pathName(p.path)})` : p.name,
        data: points,
        borderColor: color(index),
        backgroundColor: color(index),
        pointStyle: (ctx) => ctx.raw?.row?.anchor ? "triangle" : "circle",
        pointBackgroundColor: (ctx) => ctx.raw?.row?.anchor ? "#fff" : color(index),
        borderWidth: 2,
        pointRadius: rank && points.length > 120 ? 0 : (ctx) => ctx.raw?.row?.anchor ? 4 : 3,
        segment: rank || exp ? undefined : { borderDash: ({ p0, p1 }) =>
          p1.parsed.x - p0.parsed.x > 86400000 ? [6, 4] : [] },
        pointHoverRadius: 5,
        tension: rank ? 0.15 : 0,
        spanGaps: false,
      });
    });

    const interval = document.getElementById("interval");
    const all = chartRange === "all" && !powerWindow;
    interval.hidden = !all;
    const days = CHART_RANGE_DAYS[chartRange];
    const period = all ? (interval.value === "auto" ? (rank ? "week" : "year") : interval.value)
      : days > 90 ? "month" : days > 30 ? "week" : "day";
    const labels = exp || all ? groupHistory(datasets, latest, period, exp, days) : undefined;
    const note = document.getElementById("chart-note");
    const notes = [];
    if (datasets.length < selected.length) notes.push(datasets.length ? "Only characters with data in this period are plotted." : "No data for this selection and period.");
    if (relative) notes.push("Change from each character's first observation in this period. Positive values mean improvement.");
    if (relative && showReal) notes.push("Uses the best end of each estimated rank range.");
    if (all) notes.push(`${exp ? "Recorded EXP spent" : "Last available value"} per ${period}${period === "week" ? " (Monday start)" : ""}. Empty periods omitted.`);
    if (!exp && (all || !rank)) notes.push("Dashed lines bridge missing periods.");
    if (exp) notes.push(all ? "Source: StatAddict." : `StatAddict: recorded spending per ${period}${period === "week" ? " (starting Monday)" : ""} in the selected range. Missing records are unknown, not zero.`);
    else if (!rank) {
      notes.push("Filled circles: observed.");
      if (datasets.some((ds) => ds.data.some((pt) => pt.row?.anchor))) {
        notes.push("Open triangles: estimated from StatAddict gains.");
      }
      if (datasets.some((ds) => ds.data.some((pt) => pt.row?.extrapolated))) {
        notes.push("Estimates before the first observation are low confidence.");
      }
    }
    note.textContent = notes.join(" ");
    note.hidden = !notes.length;
    const ranks = absoluteRank ? datasets.flatMap(ds => ds.data.map(pt => pt.y).filter(y => y != null)) : [];
    const minRank = ranks.length ? Math.min(...ranks) : 1;
    const maxRank = ranks.length ? Math.max(...ranks) : 100;
    const step = maxRank <= 30 ? 5 : maxRank <= 150 ? 10 : maxRank <= 400 ? 25 : maxRank <= 700 ? 50 : 100;
    const yMin = Math.max(1, Math.floor((minRank - 2) / step) * step);
    const yMax = Math.ceil((maxRank + 2) / step) * step;
    // Start the axis at the earliest plotted point rather than an empty stretch before data began.
    const xMin = powerWindow?.[0] ?? (firstWithData === latest ? daysBefore(latest, 1) : firstWithData ?? visibleDates[0]?.date ?? cutoff);
    const ticks = yMin === 1 ? [1] : [];
    for (let value = Math.max(step, yMin); value <= yMax; value += step) ticks.push(value);

    if (chart) chart.destroy();
    chart = new Chart(document.getElementById("chart"), {
      type: exp ? "bar" : "line",
      plugins: power ? [window.PR.crosshair] : [],
      data: { datasets, labels },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: labels ? "index" : "nearest", axis: "x", intersect: false },
        scales: {
          x: labels ? {
            type: "category",
            ticks: {
              maxRotation: 0, autoSkipPadding: 12,
              callback(value) {
                const date = this.getLabelForValue(value);
                return !all && date.length === 10 ? date.slice(5) : date;
              },
            },
            grid: { display: false },
          } : {
            type: "time",
            min: xMin,
            max: until,
            time: { minUnit: "day", tooltipFormat: "yyyy-MM-dd" },
            ticks: { maxRotation: 0, autoSkipPadding: 16 },
            grid: { display: false },
          },
          y: !absoluteRank ? {
            position: power ? "right" : "left",
            title: { display: true, text: rank ? "Places gained" : metric.selectedOptions[0].text + (relative ? " change" : "") },
            ticks: exp ? { callback: (value) => `${fmt(value)}B` } : {},
            beginAtZero: relative || exp,
          } : {
            reverse: true,
            min: yMin,
            max: yMax,
            title: { display: true, text: inPath ? "Rank within path (1 = top)" : "Rank (1 = top)" },
            afterBuildTicks: (scale) => {
              scale.ticks = ticks.map((value) => ({ value }));
            },
          },
        },
        plugins: {
          legend: { position: "top" },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                if (!absoluteRank) return `${ctx.dataset.label}: ${relative && ctx.parsed.y > 0 ? "+" : ""}${fmt(ctx.parsed.y)}${exp ? "B" : ""}`;
                const real = ctx.raw.real;
                if (real && real.max !== real.rank) {
                  return `${ctx.dataset.label}: #${real.rank}–#${real.max}`;
                }
                return `${ctx.dataset.label}: #${ctx.parsed.y}`;
              },
              afterLabel: ({ raw }) => {
                const row = raw?.row;
                const date = raw?.date && period !== "day" ? raw.date : "";
                if (!row) return date;
                const source = row.anchor ? `Estimated from ${row.anchor} via StatAddict${row.extrapolated ? " (low confidence)" : ""}`
                  : `Observed: ${row.source === "bils.ca" ? "Bils" : "tracker"}${raw.estimatedBaseline ? " (estimated baseline)" : ""}`;
                return date ? `${date} · ${source}` : source;
              },
            },
          },
        },
      },
    });
  }

  // ------------------------------------------------------------------ table

  function renderTable() {
    const table = document.getElementById("history");
    const dates = data.players.dates;
    const top = el("tr", {}, el("th", { rowspan: 2 }, "Date"));
    const second = el("tr");
    const columns = [];

    for (const key of selected) {
      const p = player(key);
      if (!p) continue;
      top.append(el("th", { class: "group", colspan: 4 }, p.name));
      second.append(
        el("th", { class: "group" }, "Rank"),
        el("th", { title: p.path ? `Rank among the top 250 ${pathPlural(p.path)}` : "Path unknown (never in a path Top 250)" }, p.path ? pathName(p.path) : "Path"),
        el("th", { title: "Official rank + unregistered players with higher last-known power" }, "Real"),
        el("th", { title: "Power needed to pass the nearest better-ranked player with visible stats" }, "Power to next")
      );
      columns.push(p);
    }
    table.tHead.replaceChildren(top, second);

    const indices = dates.map((_, i) => i).reverse();
    const visible = showAllRows ? indices : indices.slice(0, TABLE_ROWS);
    const rows = visible.map((dayIndex) => {
      const tr = el("tr", {}, el("td", {}, dates[dayIndex]));
      for (const p of columns) {
        const rank = rankOn(p, dayIndex);
        const rankCell = el("td", { class: "group" });
        if (rank != null) {
          rankCell.append(`#${rank}`);
          const change = delta(p, dayIndex);
          if (change != null) rankCell.append(deltaNode(change));
        } else {
          rankCell.append(el("span", { class: "muted" }, "—"));
        }

        const pathRank = pathRankOn(p, dayIndex);
        const pathCell = el("td");
        if (pathRank != null) {
          pathCell.append(`#${pathRank}`);
          const change = delta(p, dayIndex, pathRankOn);
          if (change != null) pathCell.append(deltaNode(change));
        } else {
          pathCell.append(el("span", { class: "muted" }, "—"));
        }

        const real = realRankOn(p, dayIndex);
        const realCell = el("td");
        if (real) {
          realCell.append(`#${real.rank}`);
          if (real.max !== real.rank) realCell.append(el("span", { class: "uncertain" }, `–${real.max}`));
        } else {
          realCell.append(el("span", { class: "muted" }, "—"));
        }

        const next = rank != null ? nextOn(p, dayIndex) : null;
        const gapCell = el("td");
        if (next && next.gap != null) {
          const between = next.between > 0 ? `, ${next.between} hidden between` : "";
          gapCell.append(fmt(next.gap), el("span", { class: "target" }, `→ ${next.name} (#${next.rank}${between})`));
        } else if (rank === 1) {
          gapCell.append(el("span", { class: "muted" }, "top"));
        } else if (next) {
          gapCell.append(el("span", { class: "muted", title: "Own stats hidden" }, `? → ${next.name} (#${next.rank})`));
        } else {
          gapCell.append(el("span", { class: "muted" }, "—"));
        }
        tr.append(rankCell, pathCell, realCell, gapCell);
      }
      return tr;
    });
    table.tBodies[0].replaceChildren(...rows);

    const button = document.getElementById("show-all");
    if (dates.length > TABLE_ROWS) {
      button.hidden = false;
      button.textContent = showAllRows ? `Show latest ${TABLE_ROWS} days` : `Show all ${dates.length} days`;
    } else {
      button.hidden = true;
    }
  }

  // ------------------------------------------------------------------ main

  function renderActivity() {
    const select = document.getElementById("activity-player");
    const keys = selected.filter(key => player(key));
    document.getElementById("activity-panel").hidden = !keys.length;
    if (!keys.length) return;
    const previous = select.value;
    select.replaceChildren(...keys.map(key => el("option", { value: key }, player(key).name)));
    if (keys.includes(previous)) select.value = previous;
    async function draw() {
      const p = player(select.value);
      const root = document.getElementById("activity");
      if (root.dataset.key === p.key) return;
      root.dataset.key = p.key;
      root.textContent = "Loading activity…";
      await p.bilsRequest;
      if (root.dataset.key !== p.key) return;
      const points = new Map();
      for (const [date, estimate] of p.estimates ?? []) points.set(date, { date, estimate });
      for (const [date, stats] of p.totals ?? []) points.set(date, { date, y: stats.power });
      window.PR.calendar(root, [...points.values()].sort((a, b) => a.date.localeCompare(b.date)), data.players.dates.at(-1));
    }
    select.onchange = draw;
    draw();
  }

  function render() {
    for (const key of selected) {
      const p = player(key);
      if (p) p.bilsRequest ??= addBilsHistory(p);
    }
    renderActivity();
    renderCards();
    if (typeof Chart === "undefined") {
      document.querySelector(".chart-wrap").replaceChildren(el("p", { class: "muted" }, "Chart library failed to load."));
    } else {
      renderChart();
    }
    renderTable();
  }

  async function main() {
    try {
      data.players = await loadPlayers();
    } catch (error) {
      document.getElementById("cards").replaceChildren(el("p", { class: "muted" }, `No data yet (${error.message}). The daily workflow populates the data files.`));
      return;
    }

    const [archive] = await Promise.allSettled([
      window.PR.loadJson("data/stat-history.json"), loadProgress("stats"), loadProgress("stataddict"),
    ]);
    if (archive.status === "fulfilled") addMeasurements(archive.value);
    for (const p of Object.values(data.players.players)) {
      if (p.today?.power != null) (p.totals ??= new Map()).set(p.today.date, p.today);
      if (p.gains && p.totals?.size > 1) {
        // Earlier Miracle and zvyr gains exceed their first recorded HP balance.
        p.history = reconstructStats(p.totals, p.gains, p.key === "inkey" || p.key === "aero");
      }
    }
    const present = Object.values(data.players.players).filter((p) => p.today).length;
    const updated = data.players.generated_at.slice(0, 16).replace("T", " ");
    const days = data.players.dates.length;
    document.getElementById("meta").textContent =
      `${days} snapshot${days === 1 ? "" : "s"} · ${fmt(present)} on today's lists · ${fmt(Object.keys(data.players.players).length)} players known · ${fmt(data.players.absent.length)} unregistered · updated ${updated} UTC.`;

    selected = readSelection();
    view = readView();
    try {
      const saved = localStorage.getItem(CHART_RANGE_KEY);
      if (Object.hasOwn(CHART_RANGE_DAYS, saved)) chartRange = saved;
    } catch (error) {
      /* storage unavailable */
    }
    setupSearch();
    document.querySelectorAll('input[name="view"]').forEach((input) => {
      input.checked = input.value === view;
      input.addEventListener("change", () => setView(input.value));
    });
    document.getElementById("show-real").disabled = view === "path";
    document.getElementById("show-real").addEventListener("change", renderChart);
    document.getElementById("metric").addEventListener("change", () => {
      powerWindow = null;
      document.querySelector(`input[name="chart-range"][value="${chartRange}"]`).checked = true;
      renderChart();
    });
    document.getElementById("interval").addEventListener("change", renderChart);
    document.getElementById("relative").addEventListener("change", renderChart);
    document.querySelectorAll('input[name="chart-range"]').forEach((input) => {
      input.checked = input.value === chartRange;
      input.addEventListener("change", () => {
        powerWindow = null;
        chartRange = input.value;
        try {
          localStorage.setItem(CHART_RANGE_KEY, chartRange);
        } catch (error) {
          /* storage unavailable */
        }
        renderChart();
      });
    });
    document.getElementById("reset").addEventListener("click", resetSelection);
    document.getElementById("show-all").addEventListener("click", () => {
      showAllRows = !showAllRows;
      renderTable();
    });
    window.addEventListener("hashchange", () => {
      selected = readSelection();
      setView(readView());
    });
    render();
  }

  main();
})();
