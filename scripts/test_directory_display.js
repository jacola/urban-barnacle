const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Exercise the page's real formatting and evidence functions without fetching data.
const source = fs.readFileSync(path.join(__dirname, "../directory.js"), "utf8")
  .replace("  main();", `
    directoryDate = "2026-10-13";
    rankingDate = "2026-10-13";
    globalThis.testFns = { evidence, evidenceText, sortValue, statClass, addEstimatedGaps, historyPoints };
  `);
const context = { window: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../common.js"), "utf8"), context);
vm.runInContext(source, context);
const { evidence, evidenceText, sortValue, statClass } = context.testFns;

for (const row of [
  {},
  { rank: 1, today: { lo: 20841511, hi: null } },
  { rank: 2, today: { lo: 0, hi: 20841511 } },
  { rank: 3, today: { lo: 20841511, hi: 22000000 } },
  { min_power: 1280000 },
  { stats: { power: 9544231, date: "2026-10-01" } },
]) {
  row.evidence = evidence(row);
  assert.equal(row.evidence.kind, "Unknown");
  assert.equal(evidenceText(row.evidence), "-");
  assert.equal(sortValue(row, "power"), null);
}
assert.equal(evidenceText(evidence({ today: { power: 20841511 } })), "20,841,511");
assert.equal(evidenceText(evidence({ stats: { power: 123, date: "2026-10-13" } })), "123");
const dateAgo = days => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
assert.equal(statClass(dateAgo(5)), "num");
assert.equal(statClass(dateAgo(6)), "num stale-stat");
const estimate = { lo: 110, hi: 120, date: "2026-10-12", name: "Rival" };
const target = { rank: 2, today: { estimate } };
const own = { rank: 3, today: { power: 105, next: { rank: 1, gap: 30 } } };
for (const row of [own, target]) row.evidence = evidence(row);
context.testFns.addEstimatedGaps([own, target]);
assert.equal(evidenceText(target.evidence), "Est. 110–120");
assert.equal(sortValue(own, "gap"), 15);
assert.equal(context.window.PR.estimateText(own.estimatedTarget.evidence.estimate, 105), "Est. 5–15");
assert.equal(context.window.PR.estimateText({ ...estimate, gap: true }, 115), "Est. (gap) 0–5");
assert.equal(context.window.PR.estimateText({ hi: 120 }, 105), "Est. ≤15");
assert.equal(evidenceText(evidence({ today: { estimate, power: 112 } })), "112");
const days = { "2026-09-13": [20, 40], "2026-09-14": [30, 40], "2026-10-12": estimate };
const points = context.testFns.historyPoints(days, null, "2026-10-13", 30);
assert.equal(points.length, 2);
assert.equal(points[0].y, 110);
assert.equal(points[1].estimate, estimate);
assert.equal(points[1].vita, undefined);
assert.equal(context.testFns.historyPoints(days, null, "2026-10-13", 0).length, 3);
const series = context.testFns.historyPoints(days, null, "2026-10-13", 30,
  new Map([["2026-09-13", 30], ["2026-09-14", 26], ["2026-10-12", 27]]));
assert.equal(series[0].climb, 4);
assert.equal(series[0].gain, 10);
assert.equal(series[0].estimatedGain, false);
assert.equal(series[1].climb, -1);
assert.equal(series[1].gain, 5);
assert.equal(series[1].estimatedGain, true);
const bound = context.testFns.historyPoints({ ...days, "2026-10-13": { hi: 130 } }, null, "2026-10-13", 1);
assert.equal(bound[0].gain, undefined);
assert.equal(bound[0].climb, undefined);
const imported = context.testFns.historyPoints(days, null, "2026-10-13", 0, new Map(), {
  "2026-09-14": [90, 40], "2026-10-12": [40, 40],
});
assert.equal(imported[1].y, 110, "local observation wins");
assert.equal(imported[2].y, 120, "public measurement replaces a historical estimate");
assert.equal(imported[2].source, "bils.ca");
console.log("Directory display regression checks passed.");
