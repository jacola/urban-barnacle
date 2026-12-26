const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8")
  .replace("  main();", "  Object.assign(globalThis, { reconstruct: reconstructStats, groupHistory, data, addMeasurements, visibleAbove, compactEstimate });");
const context = { window: { PR: {} } };
vm.createContext(context);
vm.runInContext(source, context);

vm.runInContext(fs.readFileSync(path.join(__dirname, "../common.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../navigator.js"), "utf8")
  .replace("window.PR.navigator = navigator;", "globalThis.moveRange = moveRange;"), context);
for (const [part, delta, expected] of [
  ["move", -30, [0, 10]], ["move", 30, [20, 30]], ["move", 3, [13, 23]],
  ["start", 20, [19, 20]], ["end", -20, [10, 11]],
]) {
  assert.deepEqual(Array.from(context.moveRange(10, 20, 30, part, delta)), expected);
}
vm.runInContext(fs.readFileSync(path.join(__dirname, "../calendar.js"), "utf8")
  .replace("window.PR.calendar = calendar;", "globalThis.activity = activity;"), context);
const points = [
  { date: "2023-12-31", y: 100 }, { date: "2024-01-01", y: 120 },
  { date: "2024-02-28", estimate: { lo: 130, hi: 150 } },
  { date: "2024-02-29", y: 160 }, { date: "2024-03-01", estimate: { hi: 190 } },
];
const measured = context.activity(points, "2025-01-10", 2024, false).readings;
assert.equal(measured.size, 2);
assert.equal(measured.get("2024-01-01").gain, 20);
assert.equal(measured.get("2024-02-29").gain, 40);
assert.equal(measured.get("2024-02-29").gap, true);
const mixed = context.activity(points, "2025-01-10", 0, true).readings;
assert.equal(mixed.size, 2);
assert.equal(mixed.get("2024-02-29").gain, 20);
assert.equal(mixed.get("2024-02-29").estimated, true);
assert.equal(mixed.get("2024-02-29").gap, false);

assert.equal(context.compactEstimate({ lo: 8832192, hi: 9270965, gap: true }, 8334997), "497k-935k");
assert.equal(context.compactEstimate({ hi: 8467880 }, 8334997), "≤132k");
assert.equal(context.compactEstimate({ lo: 95, hi: 850 }, 100), "0-750");

const players = {
  own: { today: { rank: 6, power: 100 } },
  hidden: { today: { rank: 5, estimate: { hi: 110 } } },
  first: { today: { rank: 4, power: 120 } },
  second: { today: { rank: 3, power: 130 } },
  third: { today: { rank: 2, power: 140 } },
  fourth: { today: { rank: 1, power: 150 } },
};
context.data.players = { keys: Object.keys(players), players };
const targets = context.visibleAbove(players.own, 3);
assert.deepEqual(Array.from(targets, t => t.key), ["hidden", "first", "second", "third"]);
context.addMeasurements({ own: { "2026-12-24": [30, 25], "2026-12-18": { lo: 50, hi: 70 } } });
assert.equal(players.own.totals.get("2026-12-24").power, 80);
assert.ok(!players.own.totals.has("2026-12-18"));

const observed = new Map([
  ["2026-01-02", { vita: 30, mana: 20 }],
  ["2026-01-06", { vita: 55, mana: 39 }],
]);
const gains = new Map([1, 2, 3, 5, 6, 7].map(day =>
  [`2026-01-0${day}`, { vita: 5, mana: 2 }]));
const history = context.reconstruct(observed, gains, true);

assert.equal(history.get("2026-01-03").power, 45 + 2 * 35);
assert.equal(history.get("2026-01-03").anchor, "2026-01-06");
assert.equal(history.get("2026-01-02"), observed.get("2026-01-02"));
assert.equal(history.get("2026-01-01").power, 25 + 2 * 18);
assert.equal(history.get("2026-01-01").extrapolated, true);
assert.ok(!history.has("2026-01-04"), "No interpolation across missing dates");
assert.ok(!history.has("2026-01-07"), "No estimates beyond the latest anchor");
assert.equal(observed.size, 2);
assert.ok(!context.reconstruct(observed, gains, false).has("2026-01-01"));

const readings = [
  { x: "2025-12-31", y: 10 },
  { x: "2026-01-04", y: 15, row: { anchor: "2026-01-06" } },
  { x: "2026-01-05", y: 20 },
];
const weekly = [{ data: readings }, { data: readings.slice(2) }];
context.groupHistory(weekly, "2026-01-05", "week", false, null);
assert.equal(weekly[0].data[0].x, "2025-12-29");
assert.equal(weekly[0].data[0].y, 15);
assert.equal(weekly[0].data[0].row.anchor, "2026-01-06");
assert.equal(weekly[1].data[0].y, null);
const yearly = [{ data: readings }];
context.groupHistory(yearly, "2026-01-05", "year", true, null);
assert.equal(yearly[0].data[1], 35);
