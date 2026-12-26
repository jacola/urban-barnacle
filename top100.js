(function () {
  "use strict";
  const { el, fmt, pathName, PATH_NAMES, loadPlayers, loadJson } = window.PR;
  const charts = [];
  const byId = id => document.getElementById(id);
  const series = [
    ["min", "Minimum", "#0f766e"],
    ["avg", "Average", "#2563eb"],
    ["max", "Maximum", "#9333ea"],
  ];

  function summarize(rows) {
    const values = rows.map(r => r.power).filter(v => v != null);
    const count = values.length;
    return {
      total: rows.length, count, estimated: rows.filter(r => r.estimated).length,
      min: count ? Math.min(...values) : null,
      avg: count ? Math.round(values.reduce((sum, v) => sum + v, 0) / count) : null,
      max: count ? Math.max(...values) : null,
    };
  }

  function analyze(data, history, days, includeEstimates, limit = 100) {
    const dates = data.dates;
    const end = dates.at(-1);
    const first = days ? dates.findIndex(date => Date.parse(date) >= Date.parse(end) - days * 86400000) : 0;
    const players = Object.values(data.players);
    const ranges = new Map();
    const trend = [];
    let current;
    for (const [i, date] of dates.entries()) {
      const rows = [];
      for (const p of players) {
        const record = history[p.key]?.[date];
        const observed = Array.isArray(record) ? record[0] + 2 * record[1] : null;
        if (record) {
          if (record.lo != null && record.hi != null) ranges.set(p.key, record);
          else ranges.delete(p.key);
        }
        const rank = p.ranks[i];
        if (i < first || !rank || rank > limit) continue;
        const latest = date === end;
        const range = latest ? p.today?.estimate : ranges.get(p.key);
        const measured = latest ? p.today?.power ?? observed : observed;
        const estimated = includeEstimates && measured == null && range?.lo != null && range.hi != null;
        const power = estimated ? Math.round((range.lo + range.hi) / 2) : measured;
        rows.push({ p, rank, measured, estimated, power });
      }
      if (i < first) continue;
      rows.sort((a, b) => a.rank - b.rank);
      const boundary = rows.length >= limit ? rows.filter(r => r.rank === rows.at(-1).rank) : [];
      const cutoff = boundary.find(r => r.measured != null) || boundary.find(r => r.estimated);
      trend.push({ date, ...summarize(rows), threshold: cutoff?.power ?? null, estimatedCutoff: cutoff?.estimated });
      current = rows;
    }
    for (const r of current) {
      r.previous = r.p.ranks[first];
      r.climb = r.previous ? r.previous - r.rank : null;
      const start = history[r.p.key]?.[dates[first]];
      r.gain = r.measured != null && Array.isArray(start) ? r.measured - start[0] - 2 * start[1] : null;
    }
    const paths = Object.keys(PATH_NAMES);
    if (current.some(r => !PATH_NAMES[r.p.path])) paths.push(null);
    const classes = paths.map(path => ({
      label: path ? pathName(path) : "Unknown",
      ...summarize(current.filter(r => path ? r.p.path === path : !PATH_NAMES[r.p.path])),
    }));
    return { trend, current, classes };
  }

  function chart(id, type, labels, datasets, tooltip) {
    const pie = type === "pie";
    charts.push(new Chart(byId(id), {
      type, data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: pie ? "nearest" : "index", intersect: pie },
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: tooltip } },
        scales: pie ? {} : {
          x: { ticks: { maxTicksLimit: 8 } },
          y: { beginAtZero: type === "bar", ticks: { callback: v => `${+(v / 1e6).toFixed(2)}M` } },
        },
      },
    }));
  }

  function datasets(rows, metrics) {
    return metrics.map(([key, label, color]) => ({
      label, data: rows.map(r => r[key]), borderColor: color, backgroundColor: color,
      pointRadius: key === "threshold" ? 4 : rows.length > 60 ? 1 : 2, borderWidth: 2,
      pointStyle: key === "threshold" ? "rectRot" : "circle",
    }));
  }

  function leaderboard(title, rows, metric, value) {
    const panel = el("section", { class: "panel" }, el("h2", {}, title));
    if (!rows.length) {
      panel.append(el("p", { class: "muted" }, "None in this period."));
      return panel;
    }
    const body = el("tbody");
    for (const row of rows) {
      body.append(el("tr", {}, el("td", {}, `#${row.rank}`),
        el("td", {}, el("a", { href: `./#p=${encodeURIComponent(row.p.key)}` }, row.p.name)),
        el("td", { class: "num" }, value(row))));
    }
    panel.append(el("div", { class: "board-wrap" }, el("table", { class: "board" },
      el("thead", {}, el("tr", {}, el("th", {}, "Now"), el("th", {}, "Player"), el("th", { class: "num" }, metric))), body)));
    return panel;
  }

  function render(data, history) {
    const include = byId("estimates").checked;
    const limit = Number(byId("scope").querySelector(":checked").value);
    byId("analysis-title").textContent = `Top ${limit} analysis`;
    const { trend, current, classes } = analyze(data, history, Number(byId("period").value), include, limit);
    const last = trend.at(-1);
    const sample = r => `${r.count - r.estimated} measured${include ? ` + ${r.estimated} estimated` : ""} of ${r.total}`;
    byId("analysis-status").textContent = `${trend[0].date} to ${last.date} · ${trend.length} snapshots · ${sample(last)} today`;
    const metric = (name, value) => el("div", { class: "panel" }, el("span", { class: "muted" }, name), el("strong", {}, value));
    byId("metrics").replaceChildren(
      metric("Entry threshold", (last.estimatedCutoff ? "Est. " : "") + fmt(last.threshold)),
      ...series.map(([key, label]) => metric(`${label} power`, fmt(last[key]))));
    byId("coverage").textContent = "Each snapshot uses that day's ranked players. Hover for sample sizes. Gaps mean no qualifying data.";
    const best = key => current.filter(r => r[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 10);
    byId("leaders").replaceChildren(
      leaderboard("Largest rank climbs", best("climb"), "Places gained", r => `+${r.climb} (from #${r.previous})`),
      leaderboard("Fastest measured gains", best("gain"), "Power gained", r => `+${fmt(r.gain)}`));
    if (limit < 1000) {
      byId("leaders").append(leaderboard(`New to the Top ${limit}`, current.filter(r => r.previous > limit),
        "Start rank", r => `#${r.previous}`));
    }
    byId("leaders").append(leaderboard("Unranked at the start", current.filter(r => !r.previous),
      "Class", r => PATH_NAMES[r.p.path] || "Unknown"));
    while (charts.length) charts.pop().destroy();
    if (typeof Chart === "undefined") {
      byId("analysis-status").textContent += " · Chart library failed to load.";
      return;
    }
    chart("classes", "pie", classes.map(c => `${c.label} · ${c.total}`), [{
      data: classes.map(c => c.total), backgroundColor: ["#dc6b32", "#0f766e", "#6366f1", "#2563eb", "#94a3b8"],
    }], { label: item => `${classes[item.dataIndex].label}: ${item.raw} (${Math.round(100 * item.raw / last.total)}%)` });
    chart("comparison", "bar", classes.map(c => [c.label, `${c.count}/${c.total}`]), datasets(classes, series),
      { footer: items => sample(classes[items[0].dataIndex]) });
    chart("trend", "line", trend.map(r => r.date), datasets(trend, [...series, ["threshold", "Entry threshold", "#d97706"]]),
      { footer: items => sample(trend[items[0].dataIndex]) });
  }

  async function main() {
    try {
      const [data, history] = await Promise.all([loadPlayers(), loadJson("data/stat-history.json")]);
      if (!data.dates.length) throw new Error("No snapshots available");
      byId("analysis").hidden = false;
      const update = () => render(data, history);
      byId("scope").onchange = byId("period").onchange = byId("estimates").onchange = update;
      update();
    } catch (error) {
      byId("analysis-status").textContent = `Unable to load analysis: ${error.message}`;
    }
  }
  main();
})();
