// node --test tests/   (needs `python analysis/export.py` to have run)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { usable, compare, pairsOf, parseTime, parsePrice, slotOf, shortNight, clock, de } from "../public/metric.js";

const root = new URL("../", import.meta.url);
const text = (p) => readFileSync(new URL(p, root), "utf8");
const sum = JSON.parse(text("public/data/summary.json"));
const html = text("public/index.html");
const near = (a, b, e = 0.006) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (i - l); };

test("hand-checked trip: land 13:00, fly home 18:00, 7 nights", () => {
  const u = usable(780, 1080, 7); // hotel 15:00 to 22:00 = 7 of 14 h, 8:00 to 14:30 = 6.5 of 14 h
  near(u.first, 0.5, 1e-9); near(u.last, 6.5 / 14, 1e-9); near(u.days, 6 + 0.5 + 6.5 / 14, 1e-9);
});
test("bounds: best case is all travel days, late arrival and early return leave the full days", () => {
  near(usable(300, 1439, 7).days, 7 + (22 - 8 - (22 - 20.4833)) / 14, 0.01);
  near(usable(1320, 420, 7).days, 6, 1e-9);
  assert.ok(usable(1320, 30, 7).days < 6); // picked up the evening before
  assert.ok(usable(1440 + 420, 900, 7).days < usable(1320, 900, 7).days); // landing at 7 the next morning
});
test("court case: later outbound costs a bit more than half a day", () => {
  const loss = usable(715, 900, 12).days - usable(1245, 900, 12).days;
  near(loss, 0.577, 0.001);
  near(1467.5 / 13, 112.88, 0.005); // full day price in the press release
});
test("comparison", () => {
  const a = { days: 6, price: 800 }, b = { days: 7, price: 850 };
  assert.equal(compare(a, b, 7).better, "B");           // one day is worth 100
  assert.equal(compare(a, { days: 7, price: 950 }, 7).better, "A");
  assert.equal(compare(a, { days: 7, price: 900 }, 7).better, "gleich");
});
test("page flights reproduce the Python numbers", () => {
  for (const [d, tol] of [["LEPA", 0.02], ["LTAI", 0.03]]) {
    const f = JSON.parse(text(`public/data/flights_${d}.json`)); const all = [], spread = [];
    for (const a of Object.values(f.airports)) for (let day = 0; day < 146; day++) {
      const p = pairsOf(a, day, 7); all.push(...p.map((x) => x.days));
      const by = Map.groupBy ? Map.groupBy(p, (x) => x.airline) : p.reduce((m, x) => m.set(x.airline, [...(m.get(x.airline) ?? []), x]), new Map());
      for (const g of by.values()) if (g.length > 1) spread.push(g[0].days - g.at(-1).days);
    }
    near(q(all, 0.5), sum.dest[d].med, tol); near(q(all, 0.1), sum.dest[d].p10, tol); near(q(spread, 0.5), sum.dest[d].spread, tol);
    assert.ok(Math.abs(all.length / sum.dest[d].n - 1) < 0.02, `${all.length} vs ${sum.dest[d].n}`);
  }
});
test("numbers written into the page match the data", () => {
  const f = { ayt_med: de(sum.dest.LTAI.med), pmi_spread: de(sum.dest.LEPA.spread), ai_n: sum.ai.with_wish, ai_best: sum.ai.rows["Abschnitte, bestmöglich"].good,
    ai_sh: sum.ai.rows["sonnet hours"].good, ayt_long: de(sum.sens["langer Weg (3 h und 4,5 h)"].LTAI.med), court_loss: "0,6", flights: sum.meta.flights.toLocaleString("de-DE") };
  const cov = JSON.parse(text("data/coverage_2024-08.json")).map((r) => Math.round(r.share * 100));
  f.cov = `${Math.min(...cov)} bis ${Math.max(...cov)}`;
  for (const [k, v] of Object.entries(f)) for (const m of html.matchAll(new RegExp(`data-fact="${k}">([^<]+)<`, "g"))) assert.equal(m[1], String(v), k);
  assert.ok(html.includes(`content="Eine Woche Antalya hat acht Reisetage. Nutzbar sind im Mittel ${f.ayt_med}."`));
});
test("sample size in the proposal", () => {
  const p = 0.03, r = p * 1.05, n = ((1.96 + 0.8416) ** 2 * (p * (1 - p) + r * (1 - r))) / (r - p) ** 2;
  assert.equal(Math.round(n / 1000), 208);
  assert.ok(html.includes("208.000"));
});
test("messy input", () => {
  assert.equal(parseTime("14:30"), 870); assert.equal(parseTime(" 9 Uhr"), 540); assert.equal(parseTime("7.05"), 425);
  for (const x of ["", "25:00", "12:60", "abc", null, "-3"]) assert.equal(parseTime(x), null);
  assert.equal(parsePrice("1.115"), 1115); assert.equal(parsePrice("1.115,50 €"), 1115.5); assert.equal(parsePrice("999.90"), 999.9); assert.equal(parsePrice("2935 Euro"), 2935);
  for (const x of ["", "0", "-5", "abc", "1e9", null]) assert.equal(parsePrice(x), null);
});
test("helpers", () => {
  assert.equal(slotOf(179), "abends"); assert.equal(slotOf(180), "morgens"); assert.equal(slotOf(720), "mittags"); assert.equal(slotOf(1020), "abends");
  assert.equal(clock(1530), "1:30"); assert.equal(clock(-30), "23:30");
  assert.equal(shortNight(150, usable(400, 1200, 7)), true); assert.equal(shortNight(600, usable(720, 1200, 7)), false);
});
test("public files stay clean", () => {
  for (const f of readdirSync(new URL("public/", root)).filter((x) => /\.(html|js|css)$/.test(x))) {
    const t = text(`public/${f}`);
    assert.doesNotMatch(t, /@gmail|\/Users\/|TODO|FIXME|\[FEHLT|undefined-|lorem/i, f);
  }
  assert.match(html, /name="robots" content="noindex"/); assert.match(html, /nicht von CHECK24 beauftragt/);
});
