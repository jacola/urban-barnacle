(function () {
  "use strict";
  const { el } = window.PR;
  const DAY = 86400000;
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

  function moveRange(start, end, last, part, delta) {
    if (part === "start") return [clamp(start + delta, 0, end - 1), end];
    if (part === "end") return [start, clamp(end + delta, start + 1, last)];
    const shift = clamp(delta, -start, last - end);
    return [start + shift, end + shift];
  }

  // Use calendar days for player histories and snapshot indices for the Analysis chart.
  function navigator(root, series, endDate, selection, onChange, dates) {
    root.replaceChildren();
    let origin = Infinity, low = Infinity, high = -Infinity;
    for (const line of series) {
      for (const point of line.data) {
        if (point.y == null) continue;
        origin = Math.min(origin, Date.parse(point.date));
        low = Math.min(low, point.y);
        high = Math.max(high, point.y);
      }
    }
    if (dates) origin = Date.parse(dates[0]);
    const last = dates ? dates.length - 1 : (Date.parse(endDate) - origin) / DAY;
    root.hidden = !Number.isFinite(low) || !(last > 0);
    if (root.hidden) return;
    const index = date => dates ? dates.indexOf(date) : (Date.parse(date) - origin) / DAY;
    const dateAt = n => dates ? dates[n] : new Date(origin + n * DAY).toISOString().slice(0, 10);
    let start = selection?.[0] ? clamp(index(selection[0]), 0, last - 1) : 0;
    let end = selection?.[1] ? clamp(index(selection[1]), start + 1, last) : last;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 1000 60");
    svg.setAttribute("preserveAspectRatio", "none");
    for (const line of series) {
      const path = document.createElementNS(svg.namespaceURI, "path");
      const values = line.data.filter(p => p.y != null).map(p =>
        `${1000 * index(p.date) / last},${high === low ? 30 : 55 - 50 * (p.y - low) / (high - low)}`);
      if (!values.length) continue;
      path.setAttribute("d", `M${values.join(" L")}`);
      path.setAttribute("stroke", line.color);
      path.setAttribute("vector-effect", "non-scaling-stroke");
      svg.append(path);
    }
    const label = el("strong", { "data-part": "move", title: "Drag to move the selected dates" });
    const track = el("div", { class: "nav-track" }, svg);
    const handles = ["start", "move", "end"].map((part, i) => el("div", {
      class: `nav-${part}`, tabindex: "0", role: "slider", "data-part": part,
      "aria-label": ["Start date", "Move date window", "End date"][i],
    }));
    track.append(...handles);
    root.append(track, el("div", { class: "nav-dates" }, el("span", {}, dateAt(0)), label, el("span", {}, dateAt(last))));
    function paint() {
      track.style.setProperty("--left", `${100 * start / last}%`);
      track.style.setProperty("--right", `${100 * (last - end) / last}%`);
      label.textContent = `${dateAt(start)} – ${dateAt(end)}`;
      handles.forEach((handle, i) => {
        handle.setAttribute("aria-valuemin", i === 2 ? start + 1 : 0);
        handle.setAttribute("aria-valuemax", [end - 1, last - end + start, last][i]);
        handle.setAttribute("aria-valuenow", i === 2 ? end : start);
        handle.setAttribute("aria-valuetext", i === 1 ? label.textContent : dateAt(i === 2 ? end : start));
      });
    }
    paint();
    let drag, frame;
    function update([a, b]) {
      if (a === start && b === end) return;
      start = a;
      end = b;
      paint();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (track.isConnected) onChange([dateAt(start), dateAt(end)]);
      });
    }
    root.onpointerdown = e => {
      if (e.button !== 0 || drag || (e.target !== label && !track.contains(e.target))) return;
      const rect = track.getBoundingClientRect();
      const part = e.target.dataset.part || "move";
      if (!e.target.dataset.part) {
        const center = (e.clientX - rect.left) * last / rect.width;
        update(moveRange(start, end, last, part, Math.round(center - (start + end) / 2)));
      }
      drag = { id: e.pointerId, x: e.clientX, width: rect.width, part, start, end };
      root.setPointerCapture(e.pointerId);
    };
    root.onpointermove = e => {
      if (drag?.id !== e.pointerId) return;
      const delta = Math.round((e.clientX - drag.x) * last / drag.width);
      update(moveRange(drag.start, drag.end, last, drag.part, delta));
    };
    root.onlostpointercapture = () => { drag = null; };
    track.onkeydown = e => {
      const step = e.shiftKey ? 7 : 1;
      const delta = { ArrowLeft: -step, ArrowRight: step, ArrowDown: -step, ArrowUp: step, Home: -last, End: last }[e.key];
      if (delta == null) return;
      e.preventDefault();
      update(moveRange(start, end, last, e.target.dataset.part, delta));
    };
  }

  window.PR.navigator = navigator;
  window.PR.crosshair = {
    id: "power-crosshair",
    afterDatasetsDraw(chart) {
      const active = chart.tooltip?.getActiveElements()[0];
      if (!active) return;
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.strokeStyle = "#64748b";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(active.element.x, chartArea.top);
      ctx.lineTo(active.element.x, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };
})();
