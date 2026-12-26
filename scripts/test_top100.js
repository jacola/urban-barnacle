const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ window: {} });
for (const file of ["common.js", "top100.js"]) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  vm.runInContext(source.replace("  main();", "  globalThis.analyze = analyze;"), context);
}

const dates = ["2026-12-01", "2026-12-02"];
const players = {};
for (let i = 1; i <= 99; i++) players[i] = { key: String(i), ranks: [i, i], path: "poet" };
players[1].today = { power: 500 };
players[2].today = { estimate: { lo: 300, hi: 400 } };
players[3].today = { estimate: { hi: 300 } };
players.out = { key: "out", ranks: [100, 101], path: "mage" };
players.in = { key: "in", ranks: [101, 100], path: "rogue" };
players.back = { key: "back", ranks: [0, 100], path: "mage", today: { estimate: { lo: 100, hi: 200 } } };
const history = { 1: { [dates[0]]: [200, 100] }, out: { [dates[0]]: [100, 50] } };
const measured = context.analyze({ dates, players }, history, 30, false);
assert.equal(measured.trend[0].threshold, 200);
assert.equal(measured.trend[1].threshold, null);
assert.equal(measured.trend[1].total, 101);
assert.equal(measured.current[0].gain, 100);
assert.equal(measured.current.find(r => r.p.key === "back").climb, null);
assert.equal(measured.current.find(r => r.p.key === "in").climb, 1);
const mixed = context.analyze({ dates, players }, history, 30, true);
assert.equal(mixed.trend[1].threshold, 150);
assert.equal(mixed.trend[1].estimated, 2);
assert.equal(mixed.trend[1].avg, 333);
assert.equal(mixed.current[1].gain, null);
assert.equal(mixed.classes.find(c => c.label === "Rogue").avg, null);
history[2] = { [dates[0]]: { lo: 200, hi: 300 } };
history[3] = { [dates[0]]: [100, 20] };
const leaders = context.analyze({ dates, players }, history, 30, false);
assert.equal(leaders.current[0].estimatedGain, null);
assert.equal(leaders.current[1].estimatedGain, 100);
assert.equal(leaders.current[1].gain, null);
assert.equal(leaders.current[2].estimatedGain, null);

for (let i = 102; i <= 1000; i++) players[i] = { key: String(i), ranks: [i, i], path: "mage" };
players[1000].today = { power: 50 };
const full = context.analyze({ dates, players }, history, 30, false, 1000);
assert.equal(full.trend[0].total, 1000);
assert.equal(full.trend[1].threshold, 50);
assert.equal(full.classes.find(c => c.label === "Mage").total, 901);

const past = { dates: [...dates, "2026-12-03"], players: {
  a: { key: "a", path: "mage", ranks: [6, 4, 1], today: { power: 900 } },
  b: { key: "b", path: "rogue", ranks: [101, 102, 2], today: { power: 850 } },
} };
const pastHistory = { a: { [dates[0]]: [100, 10], [dates[1]]: [120, 10] } };
const slice = context.analyze(past, pastHistory, 0, false, 100, dates);
assert.equal(slice.current.length, 1);
assert.equal(slice.current[0].climb, 2);
assert.equal(slice.current[0].gain, 20);
assert.equal(slice.trend.at(-1).avg, 140);
