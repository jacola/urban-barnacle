(function () {
  "use strict";
  const { fmt, el, link, pathName, loadPlayers } = window.PR;
  const PAGE_SIZE = 200;
  const UNKNOWN = "Unknown";
  const MARKS = ["Sa San", "Sam San", "Ee San", "Il San", "Level 99", "Below 99", UNKNOWN];
  const PATHS = ["Warrior", "Rogue", "Mage", "Poet", UNKNOWN];
  const SUBPATHS = ["Barbarian", "Chongun", "Do", "Merchant", "Ranger", "Spy", "Diviner", "Geomancer", "Shaman", "Druid", "Monk", "Muse", UNKNOWN];
  const SUBPATH_PATH = {
    Barbarian: "warrior", Chongun: "warrior", Do: "warrior",
    Merchant: "rogue", Ranger: "rogue", Spy: "rogue",
    Diviner: "mage", Geomancer: "mage", Shaman: "mage",
    Druid: "poet", Monk: "poet", Muse: "poet",
  };
  const ACTIVITY = ["active", "inactive", "absent", UNKNOWN];
  const REGISTRATION = ["registered", "unregistered", UNKNOWN];
  const EVIDENCE = ["Observed", "Estimated", UNKNOWN];
  const RANKING = ["Top 1000", "Path Top 250 only", "Outside rankings"];
  const ICONS = {
    marks: { "Il San": "il", "Ee San": "ee", "Sam San": "sam", "Sa San": "sa" },
    paths: new Set(["Warrior", "Rogue", "Mage", "Poet"]),
    subpaths: new Set(SUBPATHS.filter((name) => name !== UNKNOWN)),
  };
  const FILTERS = [
    { id: "ranking", label: "Ranking", options: RANKING },
    { id: "evidence", label: "Power", options: EVIDENCE },
    { id: "path", label: "Path", options: PATHS },
    { id: "subpath", label: "Subpath", options: SUBPATHS },
    { id: "mark", label: "Mark", options: MARKS },
    { id: "clan", label: "Clan", options: [] },
    { id: "activity", label: "Activity", options: ACTIVITY },
    { id: "registration", label: "Registration", options: REGISTRATION },
  ];
  const COLUMNS = [
    { id: "rank", label: "#", sortLabel: "official rank", number: true },
    { id: "pathRank", label: "Path #", number: true },
    { id: "mark", label: "Mark", defaultDesc: true },
    { id: "subpath", label: "Subpath", text: true },
    { id: "name", label: "Player", text: true },
    { id: "power", label: "Power", number: true },
    { id: "vita", label: "Vita", number: true },
    { id: "mana", label: "Mana", number: true },
    { id: "clan", label: "Clan", text: true },
    { id: "lastActive", label: "Last active", defaultDesc: true },
    { id: "gap", label: "To next", number: true },
  ];

  let rows = [];
  let shown = PAGE_SIZE;
  let directoryDate = "";
  let rankingDate = "";
  let sortKey = "rank";
  let sortDir = 1;
  let chart = null;
  const selected = {};

  function markGroup(mark) {
    if (!mark) return UNKNOWN;
    return /^Level \d+$/i.test(mark) && mark !== "Level 99" ? "Below 99" : mark;
  }

  function lastActive(activity, lastObserved) {
    const date = activity === "active" ? directoryDate : lastObserved;
    return { label: date || "N/A", sort: date || null,
      title: date ? `Last observed with an active indicator on ${date}; the exact login date is not published` : "No active observation yet" };
  }

  function evidence(row) {
    if (row.today?.power != null) return { kind: "Observed", value: row.today.power, date: rankingDate };
    if (row.stats?.power != null && row.stats.date >= directoryDate) return { kind: "Observed", value: row.stats.power, date: row.stats.date };
    const estimate = row.today?.estimate;
    if (estimate) return { kind: "Estimated", estimate, date: estimate.date };
    return { kind: UNKNOWN };
  }

  function evidenceText(e) {
    if (e.estimate) return window.PR.estimateText(e.estimate);
    return e.value != null ? fmt(e.value) : "-";
  }

  function addEstimatedGaps(rows) {
    const ranked = rows.filter(row => row.rank != null).sort((a, b) => a.rank - b.rank);
    let target;
    for (let i = 0; i < ranked.length;) {
      const start = i;
      while (i < ranked.length && ranked[i].rank === ranked[start].rank) i++;
      const tied = ranked.slice(start, i);
      for (const row of tied) {
        if (target?.evidence.estimate && row.today.power != null &&
            target.evidence.estimate.hi > row.today.power &&
            (!row.today.next || target.rank > row.today.next.rank)) {
          row.estimatedTarget = target;
        }
      }
      target = tied.find(row => row.today.power != null) || tied.find(row => row.evidence.estimate) || target;
    }
  }

  function statClass(date) {
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const checked = Date.parse(date);
    return today - checked > 5 * 86400000 ? "num stale-stat" : "num";
  }

  function icon(type, name) {
    const file = type === "marks" ? ICONS.marks[name] : name.toLowerCase();
    if (!file || (type !== "marks" && !ICONS[type].has(name))) return null;
    return el("img", { class: type === "marks" ? "mark-icon" : type === "subpaths" ? "subpath-icon" : "player-icon",
      src: `assets/${type}/${file}.${type === "paths" ? "gif" : "png"}`,
      alt: name, title: name, loading: "lazy" });
  }

  function values(row, field) {
    switch (field) {
      case "ranking": return [row.rank != null ? "Top 1000" : row.pathRank != null ? "Path Top 250 only" : "Outside rankings"];
      case "evidence": return [row.evidence.kind];
      case "path": return [row.path ? pathName(row.path) : UNKNOWN];
      case "subpath": return row.subpaths.length ? row.subpaths : [UNKNOWN];
      case "mark": return [markGroup(row.mark)];
      case "clan": return row.clans.length ? row.clans : [UNKNOWN];
      case "activity": return [row.activity || UNKNOWN];
      case "registration": return [row.registration || UNKNOWN];
      default: return [UNKNOWN];
    }
  }

  function filtered() {
    const query = document.getElementById("directory-search").value.trim().toLocaleLowerCase();
    return rows.filter((row) => (!query || row.name.toLocaleLowerCase().includes(query)) &&
      FILTERS.every((filter) => values(row, filter.id).some((value) => selected[filter.id].has(value))));
  }

  function sortValue(row, key) {
    switch (key) {
      case "name": return row.name;
      case "power": return row.evidence.value ?? row.evidence.estimate?.hi ?? null;
      case "vita": return row.today?.vita ?? row.stats?.vita ?? null;
      case "mana": return row.today?.mana ?? row.stats?.mana ?? null;
      case "rank": return row.rank;
      case "pathRank": return row.pathRank;
      case "path": return row.path ? pathName(row.path) : null;
      case "subpath": return row.subpaths[0];
      case "mark": return { "Sa San": 4, "Sam San": 3, "Ee San": 2, "Il San": 1 }[row.mark] ?? (/^Level \d+$/.test(row.mark || "") ? Number(row.mark.slice(6)) / 100 : null);
      case "clan": return row.clans[0];
      case "lastActive": return row.lastActive.sort;
      case "gap": return row.estimatedTarget ? row.estimatedTarget.evidence.estimate.hi - row.today.power : row.today?.next?.gap;
      default: return null;
    }
  }

  function compare(a, b) {
    // Keep unknown power after observed figures in either sort direction.
    if (sortKey === "power") {
      const order = { Observed: 0, Estimated: 1, [UNKNOWN]: 2 };
      const group = order[a.evidence.kind] - order[b.evidence.kind];
      if (group) return group;
    }
    const av = sortValue(a, sortKey), bv = sortValue(b, sortKey);
    if (av == null && bv != null) return 1;
    if (bv == null && av != null) return -1;
    let result = 0;
    if (av != null && bv != null) result = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv));
    return result * sortDir || a.name.localeCompare(b.name);
  }

  function renderHeader() {
    const tr = el("tr");
    for (const col of COLUMNS) {
      const active = sortKey === col.id;
      const button = el("button", { type: "button", onclick: () => {
        sortDir = sortKey === col.id ? -sortDir : col.defaultDesc ? -1 : col.text || col.id === "rank" || col.id === "pathRank" || col.id === "gap" ? 1 : -1;
        sortKey = col.id;
        shown = PAGE_SIZE;
        render();
      }, "aria-label": `Sort by ${col.sortLabel || col.label}${active ? (sortDir > 0 ? ", ascending" : ", descending") : ""}` },
      col.label, active ? el("span", { class: "arrow" }, sortDir > 0 ? "▲" : "▼") : "");
      tr.append(el("th", { class: `${col.number ? "num " : ""}sortable${active ? " active" : ""}`, title: col.sortLabel || "" }, button));
    }
    document.getElementById("directory-head").replaceChildren(tr);
  }

  function renderRow(row) {
    const e = row.evidence;
    const player = el("td", { class: "player", title: row.sources.join(" · ") }, link(row.key, row.name));
    const label = `Stat history for ${row.name}`;
    player.append(el("button", { type: "button", class: "link-button history-button", title: label,
      "aria-label": label, "aria-haspopup": "dialog", onclick: () => openHistory(row) }));
    if (row.tracked) player.append(" ", el("a", { class: "chart-link", href: `./#p=${encodeURIComponent(row.key)}` }, "chart"));
    const powerTitle = e.estimate ? window.PR.estimateTitle(e.estimate)
      : e.value != null ? `Vita + 2 × mana, checked ${e.date}` : "Current power unknown";
    const target = row.estimatedTarget;
    const gapTitle = target ? `${target.name}: ${window.PR.estimateTitle(target.evidence.estimate)}` : row.today?.next?.name || "";
    const vitaDate = row.today?.vita != null ? rankingDate : row.stats?.date;
    const manaDate = row.today?.mana != null ? rankingDate : row.stats?.date;
    const subpath = el("td", { title: row.subpaths.join(", ") }, ...row.subpaths.map((name) => icon("subpaths", name)).filter(Boolean));
    if (!row.subpaths.length) subpath.append("—");
    const mark = el("td", {}, icon("marks", row.mark) || row.mark || "—");
    const path = row.path ? pathName(row.path) : null;
    return el("tr", { class: row.tracked ? "tracked" : "" },
      el("td", { class: "num", title: "Official Top 1000 rank" }, row.rank != null ? fmt(row.rank) : "—"),
      el("td", { class: "num path-rank", title: row.pathRank != null ? `${path} Top 250 rank` : path ? `${path} path${row.inferredPath ? ` inferred from ${row.inferredPath}` : ""}; no current path rank` : "Path unknown" },
        row.pathRank != null ? fmt(row.pathRank) : "—", path ? " " : "", path ? icon("paths", path) : ""),
      mark, subpath,
      player,
      el("td", { class: statClass(e.date), title: powerTitle }, evidenceText(e)),
      el("td", { class: statClass(vitaDate), title: vitaDate ? `Stats checked ${vitaDate}` : "" }, sortValue(row, "vita") != null ? fmt(sortValue(row, "vita")) : "—"),
      el("td", { class: statClass(manaDate), title: manaDate ? `Stats checked ${manaDate}` : "" }, sortValue(row, "mana") != null ? fmt(sortValue(row, "mana")) : "—"),
      el("td", {}, row.clans.join(", ") || "—"),
      el("td", { title: row.lastActive.title }, row.lastActive.label),
      el("td", { class: "num", title: gapTitle }, target
        ? window.PR.estimateText(target.evidence.estimate, row.today.power) : fmt(row.today?.next?.gap)));
  }

  function render() {
    renderHeader();
    const matches = filtered().sort(compare);
    document.getElementById("directory-body").replaceChildren(...matches.slice(0, shown).map(renderRow));
    document.getElementById("directory-count").textContent = `Showing ${fmt(Math.min(shown, matches.length))} of ${fmt(matches.length)} matching players (${fmt(rows.length)} known).`;
    document.getElementById("directory-more").hidden = shown >= matches.length;
    renderChart(matches);
  }

  let historyRequest, historyChart, activeHistory;

  function historyPoints(days, stats, end, range, ranks = new Map(), bils = {}) {
    const start = range ? Date.parse(end) - (range - 1) * 86400000 : -Infinity;
    const records = { ...days };
    for (const [date, values] of Object.entries(bils)) {
      if (!Array.isArray(records[date])) records[date] = [...values, "bils.ca"];
    }
    if (stats?.power != null) records[stats.date] = [stats.vita, stats.mana];
    let previous;
    return Object.keys(records).sort().filter(date => date <= end).map(date => {
      const value = records[date];
      const x = Date.parse(date);
      const point = { x, date, rank: ranks.get(date) || null };
      if (Array.isArray(value)) {
        [point.vita, point.mana, point.source] = value;
        point.y = point.vita + 2 * point.mana;
      } else point.estimate = value;
      const power = point.y ?? window.PR.midpoint(point.estimate);
      if (previous) {
        point.since = previous.date;
        if (point.rank && previous.rank) point.climb = previous.rank - point.rank;
        if (power != null && previous.power != null) {
          point.gain = power - previous.power;
          point.estimatedGain = !!(previous.estimate || point.estimate);
        }
      }
      previous = { ...point, power };
      return point;
    }).filter(point => point.x >= start);
  }

  async function openHistory(row) {
    activeHistory = row.key;
    const dialog = document.getElementById("stat-dialog");
    const range = document.getElementById("stat-range");
    const nav = document.getElementById("stat-nav");
    nav.hidden = true;
    if (range.value === "custom") range.value = "30";
    const status = document.getElementById("stat-status");
    const canvas = document.getElementById("stat-chart");
    const calendar = document.getElementById("stat-activity");
    const body = document.getElementById("stat-rows");
    const scroll = body.closest(".stat-scroll");
    document.getElementById("stat-title").textContent = `${row.name} · Stat history`;
    status.textContent = "Loading history…";
    calendar.hidden = scroll.hidden = canvas.parentElement.hidden = true;
    range.disabled = true;
    dialog.showModal();
    dialog.scrollTop = 0;
    const request = historyRequest ??= window.PR.loadJson("data/stat-history.json");
    let archive, bils;
    try {
      [archive, bils] = await Promise.all([request, window.PR.loadBils(row.key)]);
    } catch {
      if (historyRequest === request) historyRequest = null;
      status.textContent = "Could not load stat history. Close and reopen to retry.";
      return;
    }
    if (!dialog.open || activeHistory !== row.key || historyRequest !== request) return;
    range.disabled = false;
    const end = directoryDate > rankingDate ? directoryDate : rankingDate;
    const ranks = new Map(row.dates.map((date, i) => [date, row.ranks?.[i]]));
    const all = historyPoints(archive[row.key], row.stats, end, 0, ranks, bils);
    calendar.hidden = false;
    window.PR.calendar(calendar, all, end);
    const change = (value, since, estimated = false) => el("td",
      { class: "num", title: since ? `Since ${since}` : "" },
      value == null ? "—" : `${estimated ? "≈ " : ""}${value > 0 ? "+" : ""}${fmt(value)}`);
    function draw(selection) {
      historyChart?.destroy();
      historyChart = null;
      const day = 86400000;
      const finish = Date.parse(selection?.[1] ?? end);
      const cutoff = selection ? Date.parse(selection[0]) : Number(range.value)
        ? finish - (Number(range.value) - 1) * day : all[0]?.x ?? finish;
      if (!selection) {
        const series = [
          { color: "#2563eb", data: all.filter(p => !p.estimate) },
          { color: "#b45309", data: all.filter(p => p.estimate).map(p => ({ date: p.date, y: p.estimate.hi })) },
        ];
        window.PR.navigator(nav, series, end, [new Date(cutoff).toISOString().slice(0, 10), end], dates => {
          range.value = "custom";
          draw(dates);
        });
      }
      const points = all.filter(p => p.x >= cutoff && p.x <= finish);
      scroll.hidden = !points.length;
      canvas.parentElement.hidden = !points.length || typeof Chart === "undefined";
      if (!points.length) {
        status.textContent = range.value === "0" ? "No recorded stats or pass estimates." : "No data in this range. Try All.";
        return;
      }
      body.replaceChildren(...points.slice().reverse().map(p => {
        const e = p.estimate;
        return el("tr", { class: e ? "estimated" : "" },
          el("td", {}, p.date), el("td", { class: "num" }, p.rank ? `#${p.rank}` : "—"),
          change(p.climb, p.since), el("td", { class: "num" }, e ? window.PR.estimateText(e) : fmt(p.y)),
          change(p.gain, p.since, p.estimatedGain),
          el("td", { class: "num" }, fmt(p.vita)), el("td", { class: "num" }, fmt(p.mana)),
          el("td", { title: e ? window.PR.estimateTitle(e) : "" },
            e ? `${e.ceiling ? "Passed" : !e.start ? "Below" : "Passed by"} ${e.name}`
              : p.source === "bils.ca" ? "Bils.ca" : "Observed"));
      }));
      scroll.scrollTop = scroll.scrollLeft = 0;
      const measured = points.filter(p => !p.estimate);
      const estimates = points.filter(p => p.estimate);
      status.textContent = `${measured.length} observation${measured.length === 1 ? "" : "s"} · ${estimates.length} estimate${estimates.length === 1 ? "" : "s"}` +
        ". Changes since the previous record. ≈ uses estimated midpoints.";
      if (typeof Chart === "undefined") {
        status.textContent += " Chart library failed to load.";
        return;
      }
      const datasets = measured.length ? [{ label: "Power", data: measured, borderColor: "#2563eb",
        backgroundColor: "#2563eb", borderWidth: 2, pointRadius: measured.length > 90 ? 1 : 3,
        spanGaps: 86400000 }] : [];
      for (const p of estimates) {
        const e = p.estimate;
        const values = e.lo == null ? [e.hi] : [e.lo, e.hi];
        datasets.push({ label: "Estimate", data: values.map(y => ({ ...p, y })),
          borderColor: "#b45309", backgroundColor: "#b45309", pointRadius: 4,
          pointStyle: e.lo == null ? "triangle" : "circle", pointRotation: 180 });
      }
      historyChart = new Chart(canvas, {
        type: "line", data: { datasets }, plugins: [window.PR.crosshair],
        options: { responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { intersect: false, mode: "nearest" },
          plugins: { legend: { display: false }, tooltip: { callbacks: {
            title: items => items[0].raw.date,
            label: ({ raw }) => raw.estimate ? `${window.PR.estimateText(raw.estimate)} · ${raw.estimate.name}` : `Power: ${fmt(raw.y)}`,
          } } },
          scales: {
            x: { type: "linear", min: cutoff, max: finish === cutoff ? finish + day : finish,
              ticks: { maxTicksLimit: 6, callback: value => new Date(value).toISOString().slice(0, 10) } },
            y: { position: "right", ticks: { callback: value => fmt(value) } },
          },
        },
      });
    }
    range.onchange = () => draw();
    dialog.onclose = () => { historyChart?.destroy(); historyChart = null; range.onchange = null; };
    draw();
  }

  function renderChart(matches) {
    const list = document.getElementById("chart-list").value;
    const metric = document.getElementById("chart-metric").value;
    const label = { power: "Power", vita: "Vita", mana: "Mana" }[metric];
    const rankKey = list === "overall" ? "rank" : "pathRank";
    const ranked = matches.filter((row) => row[rankKey] != null && (list === "overall" || row.path === list));
    const visible = ranked.filter((row) => row.today?.[metric] != null);
    if (metric !== "power") visible.sort((a, b) => b.today[metric] - a.today[metric] || a[rankKey] - b[rankKey]);
    const points = visible.map((row, i) => ({
      x: metric === "power" ? row[rankKey] : i > 0 && row.today[metric] === visible[i - 1].today[metric] ? null : i + 1,
      y: row.today[metric], name: row.name,
    }));
    // Players tied on vita or mana share the same competition rank.
    if (metric !== "power") {
      let tiedRank = 1;
      points.forEach((point) => { if (point.x == null) point.x = tiedRank; else tiedRank = point.x; });
    }
    points.sort((a, b) => a.x - b.x || a.name.localeCompare(b.name));
    const title = `${label} by ${metric === "power" ? "official" : label.toLowerCase()} ${list === "overall" ? "rank" : `${pathName(list)} rank`}`;
    const canvas = document.getElementById("rank-chart");
    const status = document.getElementById("chart-status");
    document.getElementById("rank-chart-title").textContent = title;
    canvas.setAttribute("aria-label", `${title} for players with visible stats`);
    if (chart) { chart.destroy(); chart = null; }
    if (!points.length || typeof Chart === "undefined") {
      canvas.hidden = true;
      status.textContent = points.length ? "Chart library failed to load." : "No ranked players with visible stats match these filters.";
      status.hidden = false;
      return;
    }
    canvas.hidden = false;
    status.hidden = true;
    chart = new Chart(canvas, {
      type: "line",
      data: { datasets: [{ data: points, borderColor: "#2563eb", backgroundColor: "#2563eb", borderWidth: 2,
        pointRadius: points.length > 200 ? 1 : 2, pointHoverRadius: 5, tension: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: {
          title: (items) => items.length ? `#${items[0].raw.x} ${items[0].raw.name}` : "",
          label: (item) => `${label}: ${fmt(item.raw.y)}`,
        } } },
        scales: {
          x: { type: "linear", min: 1, max: Math.max(2, metric === "power" ? (list === "overall" ? 1000 : 250) : visible.length),
            title: { display: true, text: metric === "power" ? "Official rank" : `Rank by ${label.toLowerCase()}` }, ticks: { precision: 0 } },
          y: { title: { display: true, text: label }, ticks: { callback: (value) => fmt(value) } },
        },
      },
    });
  }

  function updateFilterSummary(filter, summary) {
    const count = selected[filter.id].size;
    summary.textContent = `${filter.label}: ${count === filter.options.length ? "All" : count === 0 ? "None" : `${count}/${filter.options.length}`}`;
  }

  function renderFilters() {
    const container = document.getElementById("directory-filters");
    container.replaceChildren();
    for (const filter of FILTERS) {
      selected[filter.id] = new Set(filter.options);
      const details = el("details", { class: "filter-menu" });
      const summary = el("summary");
      updateFilterSummary(filter, summary);
      const choices = el("div", { class: "filter-choices" });
      const actions = el("div", { class: "filter-actions" });
      for (const [label, checked] of [["All", true], ["None", false]]) {
        actions.append(el("button", { type: "button", onclick: () => {
          choices.querySelectorAll('input[type="checkbox"]').forEach((input) => (input.checked = checked));
          selected[filter.id] = checked ? new Set(filter.options) : new Set();
          updateFilterSummary(filter, summary);
          shown = PAGE_SIZE;
          render();
        } }, label));
      }
      choices.append(actions);
      for (const option of filter.options) {
        const input = el("input", { type: "checkbox", checked: "", value: option });
        input.addEventListener("change", () => {
          if (input.checked) selected[filter.id].add(option);
          else selected[filter.id].delete(option);
          updateFilterSummary(filter, summary);
          shown = PAGE_SIZE;
          render();
        });
        choices.append(el("label", {}, input, option));
      }
      details.append(summary, choices);
      container.append(details);
    }
  }

  async function main() {
    try {
      const [directory, ranked] = await Promise.all([fetch("data/directory.json", { cache: "no-store" }).then((response) => {
        if (!response.ok) throw new Error("Directory not fetched yet");
        return response.json();
      }), loadPlayers()]);
      directoryDate = directory.date;
      rankingDate = ranked.dates.at(-1);
      const tracked = new Set(ranked.tracked);
      const keys = new Set([...Object.keys(directory.entries), ...Object.keys(ranked.players)]);
      rows = [...keys].map((key) => {
        const entry = directory.entries[key] || {};
        const promotion = /^(Il San|Ee San|Sam San|Sa San)\s+\(([WRMP])\)$/i.exec(entry.title || "");
        const titleMark = promotion ? MARKS.find((mark) => mark.toLowerCase() === promotion[1].toLowerCase()) : null;
        const titlePath = promotion ? { w: "warrior", r: "rogue", m: "mage", p: "poet" }[promotion[2].toLowerCase()] : null;
        const p = ranked.players[key];
        const today = p?.today;
        const stats = [p?.stats, entry.stats].filter(Boolean).sort((a, b) => b.date.localeCompare(a.date))[0];
        const subpaths = entry.subpaths || [];
        const mappedPaths = [...new Set(subpaths.map((name) => SUBPATH_PATH[name]).filter(Boolean))];
        const knownPath = (p?.last_path_rank && p.path) || entry.path || titlePath;
        const subpath = mappedPaths.length === 1 ? mappedPaths[0] : null;
        const row = {
          key, name: entry.name || p?.name || key, mark: entry.level_mark ?? titleMark,
          min_power: entry.min_power, activity: entry.activity,
          registration: entry.registration ?? ((entry.sources || []).some((source) => source.startsWith("letter-")) || today?.rank != null || today?.path_rank != null ? "registered" : null),
          clans: entry.clans || [], subpaths,
          sources: (entry.sources || []).map((source) => directory.source_urls?.[source] || source),
          path: knownPath || subpath || p?.path,
          inferredPath: knownPath ? null : subpath ? "subpath" : p?.path ? "ranking title" : null,
          rank: today?.rank, pathRank: today?.path_rank, ranks: p?.ranks, dates: ranked.dates,
          today, stats, tracked: tracked.has(key),
        };
        row.evidence = evidence(row);
        row.lastActive = lastActive(row.activity, entry.last_active_seen);
        return row;
      });
      addEstimatedGaps(rows);
      FILTERS.find((filter) => filter.id === "clan").options = [...new Set(rows.flatMap((row) => row.clans))].sort().concat(UNKNOWN);
      renderFilters();
      document.getElementById("directory-meta").textContent = `Rankings ${rankingDate} · directory ${directoryDate}.`;
      document.getElementById("directory-search").addEventListener("input", () => { shown = PAGE_SIZE; render(); });
      for (const id of ["chart-list", "chart-metric"]) document.getElementById(id).addEventListener("change", () => renderChart(filtered()));
      document.getElementById("directory-more").addEventListener("click", () => { shown += PAGE_SIZE; render(); });
      document.getElementById("directory-reset").addEventListener("click", () => {
        document.getElementById("directory-search").value = "";
        sortKey = "rank";
        sortDir = 1;
        shown = PAGE_SIZE;
        renderFilters();
        render();
      });
      render();
    } catch (error) {
      document.getElementById("directory-meta").textContent = error.message;
    }
  }
  main();
})();
