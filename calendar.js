(function () {
  "use strict";
  const { el, fmt, midpoint } = window.PR;
  const DAY = 86400000;
  const iso = time => new Date(time).toISOString().slice(0, 10);
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

  function activity(points, end, year, estimates) {
    const last = Date.parse(end);
    const start = year ? Date.UTC(year, 0, 1) : last - 364 * DAY;
    const finish = year ? Math.min(last, Date.UTC(year, 11, 31)) : last;
    const readings = new Map();
    let previous;
    for (const point of points) {
      const time = Date.parse(point.date);
      if (time > finish) break;
      const power = point.y ?? (estimates ? midpoint(point.estimate) : null);
      if (power == null) continue;
      if (time >= start) {
        readings.set(point.date, {
          power, gain: previous ? power - previous.power : null,
          since: previous?.date, gap: !!previous && time - previous.time > DAY,
          estimated: !!(point.estimate || previous?.estimated),
        });
      }
      previous = { power, time, date: point.date, estimated: !!point.estimate };
    }
    return { start, finish, readings };
  }

  function level(reading) {
    if (!reading) return 0;
    const { gain } = reading;
    if (gain == null || gain <= 0) return 1;
    return gain < 1000 ? 2 : gain < 10000 ? 3 : gain < 50000 ? 4 : 5;
  }

  function describe(date, reading) {
    if (!reading) return `${date} · No reading`;
    const { gain, power, estimated, since } = reading;
    const change = gain == null ? "First reading" : `${gain > 0 ? "+" : ""}${fmt(gain)} since ${since}`;
    return `${date} · ${fmt(power)} power · ${change}${estimated ? " (estimated)" : ""}`;
  }

  function calendar(root, points, end) {
    const years = [...new Set(points.map(p => p.date.slice(0, 4)))].sort().reverse();
    const heading = el("strong");
    const estimates = el("input", { type: "checkbox" });
    const controls = el("div", { class: "activity-controls" }, heading,
      el("label", {}, estimates, " Include estimates"));
    const picker = el("div", { class: "activity-years", role: "group", "aria-label": "Calendar year" });
    const scroll = el("div", { class: "activity-scroll" });
    const detail = el("div", { class: "activity-detail", "aria-live": "polite" });
    const legend = el("div", { class: "activity-legend" },
      el("i", { class: "level-0" }), "No reading", el("i", { class: "level-1" }), "No gain",
      el("i", { class: "level-3 after-gap" }), "After gap",
      el("i", { class: "level-3 inferred" }), "Estimated", el("span", {}, "Less"),
      ...["1–999", "1k–9,999", "10k–49,999", "50k+"].map((title, i) => el("i", { class: `level-${i + 2}`, title })),
      "More");
    const main = el("div", { class: "activity-main" }, controls, scroll, detail, legend);
    root.replaceChildren(main, picker);
    let year = 0;

    function draw() {
      const { start, finish, readings } = activity(points, end, year, estimates.checked);
      const gains = [...readings.values()].filter(r => r.gain > 0).length;
      heading.textContent = `${gains} gain dates · ${readings.size} readings`;
      detail.textContent = `${iso(start)} to ${iso(finish)} · Select a day for details`;
      const offset = new Date(start).getUTCDay();
      const columns = Math.max(53, Math.ceil((offset + (finish - start) / DAY + 1) / 7));
      const grid = el("div", { class: "activity-grid" });
      grid.style.setProperty("--weeks", columns);
      for (const [label, row] of [["Mon", 3], ["Wed", 5], ["Fri", 7]]) {
        grid.append(el("span", { style: `grid-area:${row}/1` }, label));
      }
      const cells = [];
      for (let time = start, i = offset; time <= finish; time += DAY, i++) {
        const date = iso(time);
        const column = 2 + Math.floor(i / 7);
        if (date.endsWith("-01") && column <= columns) {
          grid.append(el("span", { style: `grid-area:1/${column}` }, month.format(time)));
        }
        const reading = readings.get(date);
        const title = describe(date, reading);
        const cell = el("button", { type: "button", title, "aria-label": title, tabindex: "-1",
          class: `level-${level(reading)}${reading?.gap ? " after-gap" : ""}${reading?.estimated ? " inferred" : ""}`,
          style: `grid-area:${2 + i % 7}/${column}` });
        const show = () => { detail.textContent = title; };
        cell.onmouseenter = cell.onclick = show;
        cell.onfocus = () => {
          grid.querySelector('[tabindex="0"]').tabIndex = -1;
          cell.tabIndex = 0;
          show();
        };
        cells.push(cell);
        grid.append(cell);
      }
      cells.at(-1).tabIndex = 0;
      grid.onkeydown = event => {
        const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
        if (!step) return;
        event.preventDefault();
        cells[cells.indexOf(event.target) + step]?.focus();
      };
      scroll.replaceChildren(grid);
      scroll.scrollLeft = year ? 0 : scroll.scrollWidth;
      for (const button of picker.children) button.setAttribute("aria-pressed", String(Number(button.value) === year));
    }
    for (const value of [0, ...years]) {
      picker.append(el("button", { type: "button", value, onclick: () => { year = Number(value); draw(); } },
        value || "Last year"));
    }
    estimates.onchange = draw;
    draw();
  }

  window.PR.calendar = calendar;
})();
