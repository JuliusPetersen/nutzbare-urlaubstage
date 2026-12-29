// node --test tests/   (needs `python analysis/export.py` to have run)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { usable, compare, pairsOf, parseTime, parsePrice, nextDay, slotOf, shortNight, clock, de } from "../public/metric.js";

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
      if (p.length > 1) spread.push(p[0].days - p.at(-1).days);
    }
    near(q(all, 0.5), sum.dest[d].med, tol); near(q(all, 0.1), sum.dest[d].p10, tol); near(q(spread, 0.5), sum.dest[d].spread, 0.03);
    assert.ok(Math.abs(all.length / sum.dest[d].n - 1) < 0.02, `${all.length} vs ${sum.dest[d].n}`);
  }
});
const read = (n) => Number(n.replace(/\./g, "").replace(",", "."));
const P = sum.ai.by_dest.LEPA, A = sum.ai.by_dest.LTAI, N = sum.night.LTAI, D = sum.dest;
const best = "Abschnitte, bestmöglich", slider = "Regler, bestmöglich";
test("numbers written into the page match the data", () => {
  const cov = JSON.parse(text("data/coverage_2024-08.json")).map((r) => Math.round(r.share * 100));
  const f = { pmi_spread: de(D.LEPA.spread), pmi_two: de(D.LEPA.random_two), ayt_med: de(D.LTAI.med), ayt_long: de(sum.sens["langer Weg (3 h und 4,5 h)"].LTAI.med),
    ai_n: sum.ai.with_wish, night_share: Math.round(N.night_share * 100), night_med: de(N.med_night), eve_med: de(N.med_evening), court_loss: "0,6", ayt_slider: A[slider].good80, night_first: Math.round(N.night_first * 100),
    room_spread: de(sum.sens["Zimmer erst ab 15 Uhr"].LEPA.spread), room_night: de(sum.sens["Zimmer erst ab 15 Uhr"].night),
    flights: sum.meta.flights.toLocaleString("de-DE"), cov: `${Math.min(...cov)} und ${Math.max(...cov)}` };
  const seen = [...html.matchAll(/data-fact="(\w+)">([^<]+)</g)];
  assert.ok(seen.length >= 11);
  for (const [, k, v] of seen) assert.equal(v, String(f[k]), k);
  assert.ok(html.includes(`content="Gleicher Tag, gleicher Flughafen, ${f.pmi_spread} Urlaubstage Unterschied"`));
  assert.ok(html.includes(`auf ${cov.length} verglichenen Strecken`));
});
test("which destinations are recommended", () => {
  assert.equal(de(sum.sens["übliche Zeiten je Rufzeichen und Wochentag"].LEPA.spread), "1,2");
  assert.equal(Math.round(D.LEPA.half * 100), 86);
  for (const d of ["LTAI", "LEIB"]) assert.ok(Math.abs(D[d].half - 0.5) < 0.03, d);
  for (const d of ["LGRP", "LPFR", "LGKO"]) assert.ok(D[d].half <= 0.35, d);
});
test("claims about the wishes, in page, proposal and README", () => {
  assert.deepEqual([P[best].good80, A[best].good80, P["sonnet hours"].good80, A["sonnet hours"].good80, P[slider].good80, A[slider].good80], [33, 27, 36, 33, 36, 35]);
  assert.deepEqual([A[best].good70, A["sonnet hours"].good70, A[best].good90, A["sonnet hours"].good90], [34, 37, 11, 30]);
  const memo = text("docs/entscheidungsvorlage.html"), readme = text("README.md");
  for (const t of [memo, readme]) for (const x of [de(D.LEPA.spread), de(D.LTAI.spread), de(D.LEIB.spread), de(N.med_night), de(N.med_evening)]) assert.ok(t.includes(x), x);
  assert.ok(readme.includes(`dann sind es ${D.LGKO.choice_days}.`));
  const s = Object.values(sum.sens).map((x) => x.LEPA.spread); assert.equal(`${de(Math.min(...s))} bis ${de(Math.max(...s))}`, "1,0 bis 1,3");
});
test("sample sizes and the money example", () => {
  const n = (p, r) => ((1.96 + 0.8416) ** 2 * (p * (1 - p) + r * (1 - r))) / (r - p) ** 2;
  assert.equal(Math.round(n(0.03, 0.0315) / 1000), 208); assert.equal(Math.round(n(0.03, 0.0306) / 1e5), 13); assert.equal(Math.round(n(0.5, 0.52) / 100), 98); assert.equal(Math.round(n(0.03, 0.0303) / 1e5), 51);
  for (const x of ["208.000", "1,3 Millionen", "9.800"]) assert.ok(html.includes(x), x);
  const memo = text("docs/entscheidungsvorlage.html");
  assert.equal(Math.round(100000 * 0.01 * 2230 * 0.1), read("223.000")); assert.equal(Math.round(100000 * 0.05 * 160 * 0.1), read("80.000"));
  assert.ok(memo.includes("223.000 Euro") && memo.includes("80.000 Euro"));
});
test("landing after midnight costs the first day", () => {
  assert.equal(nextDay(90), true); assert.equal(nextDay(240), false); assert.equal(nextDay(20, "home"), true); assert.equal(nextDay(200, "home"), false);
  near(usable(540, 20 + 1440, 7).days, usable(540, 1435, 7).days + 25 / 840, 0.001); // 0:20 is the end of the last day, not its start
  const u = usable(90 + 1440, 915, 7);
  near(u.first, 0, 1e-9); near(u.days, 6.27, 0.01);
  near(usable(90 + 1440, 270, 7).days, 6 - 0, 0.001);
});
test("ties are called ties", () => {
  assert.equal(compare({ days: 6.55, price: 1115 }, { days: 7.254, price: 1213 }, 7).better, "gleich");
});
test("messy input", () => {
  assert.equal(parseTime("14:30"), 870); assert.equal(parseTime(" 9 Uhr"), 540); assert.equal(parseTime("7.05"), 425);
  for (const x of ["", "25:00", "12:60", "abc", null, "-3"]) assert.equal(parseTime(x), null);
  assert.equal(parsePrice("1.115"), 1115); assert.equal(parsePrice("1.115,50 €"), 1115.5); assert.equal(parsePrice("999.90"), 999.9); assert.equal(parsePrice("0.125"), 0.125); assert.equal(parsePrice("2935 Euro"), 2935);
  for (const x of ["", "0", "-5", "abc", "1e9", null]) assert.equal(parsePrice(x), null);
});
test("helpers", () => {
  assert.equal(slotOf(179), "abends"); assert.equal(slotOf(180), "morgens"); assert.equal(slotOf(720), "mittags"); assert.equal(slotOf(1020), "abends");
  assert.equal(clock(1530), "1:30"); assert.equal(clock(-30), "23:30");
  assert.equal(shortNight(150, usable(400, 1200, 7)), true); assert.equal(shortNight(9, usable(250, 780, 7)), true); assert.equal(shortNight(null, usable(45, 1200, 7)), true); assert.equal(shortNight(null, usable(600, 1200, 7)), false); assert.equal(shortNight(600, usable(720, 1200, 7)), false);
});
test("public files stay clean", () => {
  for (const f of readdirSync(new URL("public/", root)).filter((x) => /\.(html|js|css)$/.test(x))) {
    const t = text(`public/${f}`);
    assert.doesNotMatch(t, /@gmail|\/Users\/|TODO|FIXME|\[FEHLT|undefined-|lorem/i, f);
  }
  assert.match(html, /name="robots" content="noindex"/); assert.match(html, /nicht von CHECK24 beauftragt/);
});
