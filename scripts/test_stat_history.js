const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8")
  .replace("  main();", "  Object.assign(globalThis, { reconstruct: reconstructStats, groupHistory });");
const context = { window: { PR: {} } };
vm.createContext(context);
vm.runInContext(source, context);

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
