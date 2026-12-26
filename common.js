// Helpers shared by the tracker (app.js) and the rankings page (rankings.js).
window.PR = (function () {
  "use strict";

  const PATH_NAMES = { warrior: "Warrior", rogue: "Rogue", mage: "Mage", poet: "Poet" };
  const numberFormat = new Intl.NumberFormat("en-US");
  const fmt = (n) => (n == null ? "—" : numberFormat.format(n));
  const charUrl = (key) => `http://users.nexustk.com/?name=${encodeURIComponent(key)}`;
  const pathName = (path) => PATH_NAMES[path] || "Path";
  const pathPlural = (path) => (PATH_NAMES[path] ? `${PATH_NAMES[path]}s` : "path");

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (name === "class") node.className = value;
      else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
  }

  function link(key, text) {
    return el("a", { href: charUrl(key), target: "_blank", rel: "noopener" }, text);
  }

  // Change versus the previous day with a value in a 0-padded series (positive = climbed).
  function seriesDelta(series, dayIndex) {
    const current = series[dayIndex] || null;
    if (current == null) return null;
    for (let i = dayIndex - 1; i >= 0; i--) {
      if (series[i]) return series[i] - current;
    }
    return null;
  }

  function deltaNode(value, tag = "span") {
    if (value == null) return el(tag, { class: "delta muted" }, "");
    if (value === 0) return el(tag, { class: "delta muted" }, "=");
    const up = value > 0;
    return el(tag, { class: `delta ${up ? "up" : "down"}` }, `${up ? "▲" : "▼"}${Math.abs(value)}`);
  }

  async function loadJson(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  }

  // Loads players.json and tags each player with its key.
  async function loadPlayers() {
    const players = await loadJson("data/players.json");
    for (const [key, p] of Object.entries(players.players)) p.key = key;
    return players;
  }

  const bilsFiles = new Map();
  async function loadBils(key) {
    const prefix = key[0];
    if (!/^[a-z0-9_]$/.test(prefix)) return {};
    if (!bilsFiles.has(prefix)) {
      bilsFiles.set(prefix, loadJson(`data/backfill/bils/${prefix}.json`).catch(() => {
        bilsFiles.delete(prefix);
        return {};
      }));
    }
    const file = await bilsFiles.get(prefix);
    return file[key] ?? {};
  }

  function midpoint(e) {
    return e?.lo != null && e.hi != null ? Math.round((e.lo + e.hi) / 2) : null;
  }

  function estimateText(e, base = 0) {
    if (e.lo == null) return `Est. ≤${fmt(e.hi - base)}`;
    return `${e.gap ? "Est. (gap)" : "Est."} ${fmt(Math.max(0, e.lo - base))}–${fmt(e.hi - base)}`;
  }

  function estimateTitle(e) {
    if (e.prior_date) {
      const comparison = e.ceiling ? `Moved ahead of ${e.name}; upper bound from ${e.ceiling}` : `Ranked below ${e.name}`;
      return `${comparison} on ${e.date}. Minimum carried forward from ${e.prior_date}, assuming no power loss.${e.gap ? " Some rankings were missing." : ""}`;
    }
    if (e.ceiling) return `Moved ahead of ${e.name} between ${e.start} and ${e.date}. Lower bound from ${e.floor} (${e.floor_date}), assuming no power loss; upper bound from ${e.ceiling}.${e.gap ? " Some rankings were missing." : ""}`;
    if (e.lo == null) return `Upper bound only: ranked below ${e.name} on ${e.date}. No measured crossing.`;
    return `${e.name} moved ahead between ${e.start} and ${e.date}${e.gap ? " (missing rankings)" : ""}. Assumes unchanged hidden power.`;
  }

  return { PATH_NAMES, fmt, charUrl, pathName, pathPlural, el, link, seriesDelta, deltaNode, loadJson, loadPlayers,
    estimateText, estimateTitle, midpoint, loadBils };
})();
