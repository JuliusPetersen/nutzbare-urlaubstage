import { usable, compare, pairsOf, slotOf, shortNight, parseTime, parsePrice, nextDay, clock, de, RULES } from "./metric.js";

const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n && k !== "list" ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((k) => k !== null && k !== undefined));
  return n;
};
const euro = (x) => Math.round(x).toLocaleString("de-DE") + " €";
const days = (x, d = 1) => `${de(x, d)} ${de(x, d) === de(1, d) ? "Tag" : "Tage"}`;
const START = Date.UTC(2026, 4, 1);
const dateOf = (d, opt = { weekday: "short", day: "numeric", month: "long" }) =>
  new Intl.DateTimeFormat("de-DE", { ...opt, timeZone: "UTC" }).format(new Date(START + d * 864e5));

const EXAMPLE = {
  nights: 7,
  context: "Beispiel: Köln/Bonn nach Palma de Mallorca mit Eurowings, 11. bis 18. Juli 2026. Die Flugzeiten sind echt, die Preise lassen sich ändern.",
  a: { dep: 800, land: 919, home: 915, price: 1115, trip: "EDDK-LEPA-71" },
  b: { dep: 652, land: 772, home: 1360, price: 1195, trip: "EDDK-LEPA-71" },
};
// Press release 26/2026 of the Munich court. The booking had no return time in the release, so both sides use the same one.
const COURT = {
  nights: 12,
  context: "Fall des Amtsgerichts München: Antalya, 15. bis 27. April 2026, 2.935 Euro für zwei Personen. Angebot A ist der geänderte Hinflug, B der gebuchte. Den Rückflug nennt das Gericht nicht, deshalb steht bei beiden derselbe.",
  a: { dep: 990, land: 1245, home: 900, price: 1467.5 },
  b: { dep: 460, land: 715, home: 900, price: 1467.5 },
};

const state = { nights: 7, context: "", a: {}, b: {} };
const rules = () => ({ ...RULES, toHotel: +$("#toHotel").value, fromHotel: +$("#fromHotel").value });

function strip(u, nights, small) {
  const cells = [];
  for (let i = 0; i <= nights; i++) {
    const share = i === 0 ? Math.max(0, u.first) : i === nights ? Math.max(0, u.last) : 1;
    const day = el("span", { className: "d" });
    const sun = el("span", { className: "sun" });
    sun.style.width = `${share * 100}%`;
    if (i === 0) sun.style.marginLeft = "auto";
    day.append(sun);
    cells.push(day);
  }
  return el("span", { className: small ? "strip small" : "strip", role: "img", "aria-label": `${days(u.days)} von ${nights + 1} Reisetagen nutzbar, am ersten Tag ${Math.round(Math.max(0, u.first) * 100)} Prozent, am letzten ${Math.round(Math.max(0, u.last) * 100)} Prozent` }, ...cells);
}

const FIELDS = [["land", "Landung am Ziel"], ["home", "Rückflug ab"], ["price", "Preis pro Person"]];

function buildOffers() {
  const box = $("#offers");
  for (const k of ["a", "b"]) {
    const card = el("fieldset", { className: "offer", id: `offer-${k}` }, el("legend", {}, `Angebot ${k.toUpperCase()}`),
      el("p", { className: "big" }), el("div", { className: "stripbox" }), el("p", { className: "ends" }));
    const row = el("div", { className: "inputs" });
    for (const [f, label] of FIELDS) {
      const id = `${k}-${f}`;
      const input = el("input", { id, type: "text", autocomplete: "off", inputMode: f === "price" ? "decimal" : "text" });
      input.setAttribute("aria-describedby", `${id}-e`);
      input.addEventListener("input", () => read(k, f, input));
      row.append(el("label", { htmlFor: id }, label, input, el("span", { className: "err", id: `${id}-e` })));
    }
    const checks = el("div", { className: "checks" });
    for (const [f, label] of [["land", "Landung erst nach Mitternacht"], ["home", "Rückflug erst nach Mitternacht"]]) {
      const c = el("input", { id: `${k}-${f}-next`, type: "checkbox" });
      c.addEventListener("change", () => { const s = state[k]; s.fixed = { ...s.fixed, [f]: true }; if (s[f] !== null) s[f] = (s[f] % 1440) + (c.checked ? 1440 : 0); own(k); });
      checks.append(el("label", { className: "check", htmlFor: `${k}-${f}-next` }, c, label));
    }
    card.append(row, checks);
    box.append(card);
  }
}

function read(k, f, input) {
  const v = f === "price" ? parsePrice(input.value) : parseTime(input.value);
  const bad = v === null;
  input.setAttribute("aria-invalid", bad);
  $(`#${k}-${f}-e`).textContent = bad ? (f === "price" ? "Betrag in Euro, zum Beispiel 1.115" : "Uhrzeit, zum Beispiel 14:30") : "";
  state[k][f] = bad ? null : v;
  if (f === "price") return draw();
  if (!bad) {
    const c = $(`#${k}-${f}-next`);
    if (!state[k].fixed?.[f]) c.checked = nextDay(v, f); // the reader's own tick stays
    if (c.checked) state[k][f] = v + 1440;
  }
  own(k);
}

// Typed times are no longer the loaded flights, so the line above the offers must not say so.
function own(k) {
  if (k) { state[k].dep = null; state[k].trip = null; }
  state.context = "Eigene Angaben. Zurück zum Beispiel geht es unten.";
  $("#context").textContent = state.context;
  draw();
}

function nightsError(bad) {
  $("#nights").setAttribute("aria-invalid", bad);
  $("#nights-e").textContent = bad ? "2 bis 21 Nächte" : "";
}

function fill() {
  $("#nights").value = state.nights;
  nightsError(false);
  for (const k of ["a", "b"]) for (const [f] of FIELDS) {
    const i = $(`#${k}-${f}`), v = state[k][f];
    i.value = f === "price" ? v.toLocaleString("de-DE", { maximumFractionDigits: 2 }) : clock(v);
    i.removeAttribute("aria-invalid");
    $(`#${k}-${f}-e`).textContent = "";
    if (f !== "price") $(`#${k}-${f}-next`).checked = v >= 1440;
  }
  $("#context").textContent = state.context;
  draw();
}

const load = (x) => { Object.assign(state, { nights: x.nights, context: x.context, a: { ...x.a }, b: { ...x.b } }); fill(); };

function draw() {
  const r = rules(), n = state.nights, out = {};
  for (const k of ["a", "b"]) {
    const s = state[k], card = $(`#offer-${k}`), ok = s.land !== null && s.home !== null && n;
    if (!ok) { $(".big", card).textContent = "Angabe fehlt"; $(".stripbox", card).replaceChildren(); $(".ends", card).textContent = ""; continue; }
    const u = usable(s.land, s.home, n, r);
    out[k] = { ...u, price: s.price };
    $(".big", card).replaceChildren(el("strong", {}, days(u.days)), ` von ${n + 1} nutzbar`);
    $(".stripbox", card).replaceChildren(strip(u, n));
    $(".ends", card).textContent = `Im Hotel gegen ${clock(u.inHotel)} Uhr${u.inHotel >= 1440 ? " am Folgetag" : ""}, Abfahrt gegen ${clock(u.outHotel)} Uhr${u.outHotel < 0 ? " am Vorabend" : ""}.${shortNight(s.dep, u) ? " Mit kurzer Nacht." : ""}`;
  }
  $("#verdict").replaceChildren(...verdict(out, n));
}

function verdict({ a, b }, n) {
  if (!a || !b || a.price === null || b.price === null) return ["Bitte die markierten Felder ausfüllen."];
  // Read the comparison from the offer with less holiday towards the one with more.
  const [lo, hi, L, H] = b.days >= a.days ? [a, b, "A", "B"] : [b, a, "B", "A"];
  const c = compare(lo, hi, n);
  if (Math.abs(c.gain) < 0.05) return [el("strong", {}, "Beide lassen gleich viel Urlaub übrig."), " Hier entscheidet der Preis."];
  const more = `${H} bringt ${days(c.gain)} mehr. Bei ${euro(c.perDay)} pro Reisetag ist das ${euro(c.worth)} wert.`;
  if (c.extra <= 0) return [el("strong", {}, `${H} ist das bessere Angebot.`), ` ${more} ${c.extra < 0 ? `Es ist sogar ${euro(-c.extra)} billiger.` : "Es kostet genauso viel."}`];
  if (c.better === "gleich") return [el("strong", {}, "Beide Angebote sind gleich gut."), ` ${more} Genau so hoch ist der Aufpreis.`];
  return c.better === "A"
    ? [el("strong", {}, `${L} ist das bessere Angebot.`), ` ${more} Der Aufpreis liegt aber bei ${euro(c.extra)}.`]
    : [el("strong", {}, `${H} ist das bessere Angebot.`), ` ${more} Der Aufpreis liegt bei ${euro(c.extra)}.`];
}

const plus = (m) => (m >= 1440 ? " (+1)" : ""); // the clock time belongs to the next calendar day

// List of all pairs of one day
const cache = {};
const getDest = async (d) => (cache[d] ??= await fetch(`data/flights_${d}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
let current = null, showAll = false, wanted = "";

async function initList(sum) {
  const dest = $("#dest");
  for (const id of ["LEPA", "LTAI", "LEIB", "LPFR", "LGRP", "LGKO"]) dest.append(el("option", { value: id }, sum.dest[id].name));
  dest.addEventListener("change", () => setDest());
  $("#airport").addEventListener("change", () => setAirport());
  for (const s of ["#day", "#fOut", "#fBack"]) $(s).addEventListener("change", () => { showAll = false; list(); });
  $("#more").addEventListener("click", () => { showAll = true; list(); $("#list").focus(); });
  $("#filters").addEventListener("submit", (e) => e.preventDefault());
  await setDest("EDDK", 71);
}
async function setDest(airport, day) {
  const d = wanted = $("#dest").value;
  try { const got = await getDest(d); if (d !== wanted) return; current = got; } // a slower answer for an earlier choice is dropped
  catch { delete cache[d]; if (d !== wanted) return; $("#listinfo").textContent = "Die Flugdaten ließen sich nicht laden. Bitte die Seite neu laden."; $("#list").replaceChildren(); return; }
  const keep = airport ?? $("#airport").value;
  $("#airport").replaceChildren(...Object.entries(current.airports).map(([k, v]) => el("option", { value: k }, v.name)));
  if (current.airports[keep]) $("#airport").value = keep;
  setAirport(day);
}
function setAirport(day) {
  const a = current.airports[$("#airport").value];
  const back = new Set(a.back.map((f) => `${f[0]}-${f[1]}`));
  const ds = [...new Set(a.out.filter((f) => back.has(`${f[0] + 7}-${f[1]}`)).map((f) => f[0]))].sort((x, y) => x - y);
  const keep = day ?? +$("#day").value;
  $("#day").replaceChildren(...ds.map((d) => el("option", { value: d }, dateOf(d))));
  if (ds.length) $("#day").value = ds.reduce((p, d) => (Math.abs(d - keep) < Math.abs(p - keep) ? d : p), ds[0]);
  showAll = false;
  list();
}
function list() {
  const a = current.airports[$("#airport").value], day = +$("#day").value, r = rules();
  const all = pairsOf(a, day, 7, r);
  const so = $("#fOut").value, sb = $("#fBack").value;
  const hit = all.filter((p) => (!so || slotOf(p.dep) === so) && (!sb || slotOf(p.home) === sb));
  const span = (x) => (x.length > 1 ? ` Sie reichen von ${de(x.at(-1).days)} bis ${de(x[0].days)} nutzbaren Tagen.` : "");
  $("#listinfo").textContent = !all.length ? "An diesem Tag gibt es keine passende Kombination."
    : !hit.length ? "Kein Flugpaar passt zu diesem Filter. Stell Hinflug oder Rückflug auf egal."
    : (so || sb ? `${hit.length} von ${all.length} Kombinationen passen.` : `${all.length} ${all.length === 1 ? "Kombination" : "Kombinationen"} an diesem Tag.`) + span(hit);
  const shown = showAll || hit.length <= 8 ? hit : hit.slice(0, 4).concat(hit.slice(-4));
  $("#more").hidden = shown.length === hit.length;
  $("#more").textContent = `Alle ${hit.length} Kombinationen zeigen`;
  $("#list").replaceChildren(...shown.flatMap((p, i) => {
    const use = (k) => {
      const b = el("button", { type: "button" }, `als ${k.toUpperCase()}`);
      b.setAttribute("aria-label", `Flüge ab ${clock(p.dep)} und zurück ${clock(p.home)} als Angebot ${k.toUpperCase()} einsetzen`);
      b.addEventListener("click", () => {
        state.nights = 7;
        const trip = [$("#airport").value, $("#dest").value, day].join("-");
        state[k] = { dep: p.dep, land: p.land, home: p.home, price: state[k].price ?? EXAMPLE[k].price, trip };
        const other = state[k === "a" ? "b" : "a"];
        for (const f of ["land", "home", "price"]) other[f] ??= EXAMPLE[k === "a" ? "b" : "a"][f];
        state.context = `${k.toUpperCase()} kommt aus der Liste: ${a.name} nach ${current.name} mit ${current.airlines[p.airline]}, Hinflug am ${dateOf(day, { day: "numeric", month: "long" })} 2026. Preise bitte selbst eintragen.${other.trip === trip ? "" : ` ${k === "a" ? "B" : "A"} ${other.trip ? "gehört noch zu einer anderen Reise" : "enthält eigene Angaben"}.`}`;
        fill();
        $(".tool").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        $(`#${k}-price`).focus({ preventScroll: true });
      });
      return b;
    };
    const row = el("li", {},
      el("span", { className: "times" }, el("span", {}, `hin ${clock(p.dep)} bis ${clock(p.land)}${plus(p.land)}`), el("span", {}, `zurück ${clock(p.home)}${plus(p.home)}`), el("span", { className: "al" }, current.airlines[p.airline] + (shortNight(p.dep, p) ? ", kurze Nacht" : ""))),
      strip(p, 7, true), el("span", { className: "num" }, de(p.days)), el("span", { className: "use" }, use("a"), use("b")));
    return !showAll && hit.length > 8 && i === 4 ? [el("li", { className: "gap" }, `${hit.length - 8} weitere dazwischen`), row] : [row];
  }));
}

// Charts
const ORDER = ["LEPA", "LEIB", "LTAI", "LPFR", "LGRP", "LGKO"];
function ranges(sum) {
  const x = (v) => ((v - 6) / 2) * 100;
  const box = $("#ranges");
  box.append(el("p", { className: "note" }, "Skala: nutzbare Tage von 8. Rechts steht, an wie vielen Anreisetagen mindestens ein halber Tag Unterschied möglich ist."), el("div", { className: "rrow head", "aria-hidden": "true" }, el("span"), el("span", { className: "axis" }, ...[6, 6.5, 7, 7.5, 8].map((t) => { const s = el("span", {}, de(t, t % 1 ? 1 : 0)); s.style.left = `${x(t)}%`; return s; })), el("span")));
  for (const d of ORDER) {
    const v = sum.dest[d];
    const bar = el("span", { className: "band" }), dot = el("span", { className: "dot" });
    bar.style.left = `${x(v.p10)}%`; bar.style.width = `${x(v.p90) - x(v.p10)}%`; dot.style.left = `${x(v.med)}%`;
    const track = el("span", { className: "track", role: "img", "aria-label": `Median ${de(v.med)} Tage, acht von zehn Reisen zwischen ${de(v.p10)} und ${de(v.p90)}` }, bar, dot);
    track.title = `Median ${de(v.med, 2)} Tage, 8 von 10 Reisen zwischen ${de(v.p10)} und ${de(v.p90)}`;
    box.append(el("div", { className: "rrow" }, el("span", { className: "rn" }, v.name), track, el("span", { className: "share" }, `an ${Math.round(v.half * 100)} % der Anreisetage`)));
  }
  box.append(el("p", { className: "note" }, "Der Punkt ist der Median, der Balken enthält acht von zehn Reisen. Rechts zählen nur Anreisetage mit Auswahl, also mit mehreren Kombinationen für sieben Nächte vom selben Flughafen."));
  table($("#rangetable"), ["Ziel", "Flugpaare", "Median", "Durchschnitt", "acht von zehn zwischen", "Anreisetage mit Auswahl", "Abstand beste zu schlechteste, Median", "mindestens halber Tag"],
    ORDER.map((d) => { const v = sum.dest[d]; return [v.name, v.n.toLocaleString("de-DE"), de(v.med), de(v.mean), `${de(v.p10)} und ${de(v.p90)}`, v.choice_days.toLocaleString("de-DE"), de(v.spread), `${Math.round(v.half * 100)} %`]; }));
}
const table = (t, head, rows) => t.append(el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c, i) => (i ? el("td", {}, c) : el("th", { scope: "row" }, c)))))));

const AI = [["kein Filter", "Alle Flüge zeigen"], ["Abschnitte, bestmöglich", "Drei Abschnitte, bestmöglich eingestellt"], ["Regler, bestmöglich", "Regler für die Abflugzeiten, bestmöglich eingestellt"],
  ["sonnet slots", "Drei Abschnitte, Claude Sonnet"], ["haiku slots", "Drei Abschnitte, Claude Haiku"], ["sonnet hours", "Uhrzeiten am Hotel, Claude Sonnet"], ["haiku hours", "Uhrzeiten am Hotel, Claude Haiku"]];
const CHART = [["Abschnitte, bestmöglich", "s"], ["sonnet slots", "s"], ["Regler, bestmöglich", "h"], ["sonnet hours", "h"]];
function ai(sum) {
  const n = sum.ai.with_wish, label = Object.fromEntries(AI);
  for (const [d, name] of [["LEPA", "Mallorca"], ["LTAI", "Antalya"]]) {
    const rows = sum.ai.by_dest[d];
    $("#aibars").append(el("h3", {}, name), ...CHART.map(([k, c]) => {
      const bar = el("span", { className: `bar ${c}` });
      bar.style.width = `${(rows[k].good80 / n) * 100}%`;
      return el("div", { className: "brow" }, el("span", { className: "bl" }, label[k]), el("span", { className: "bt" }, bar), el("span", { className: "bn" }, `${rows[k].good80} von ${n}`));
    }));
  }
  const both = (k, f) => ["LEPA", "LTAI"].map((d) => f(sum.ai.by_dest[d][k]));
  table($("#aitable"), ["Übersetzung", "Mallorca, getroffen", "Antalya, getroffen", "Mallorca, F1", "Antalya, F1"],
    AI.map(([k, l]) => [l, ...both(k, (r) => `${r.good80} von ${n}`), ...both(k, (r) => de(r.f1, 2))]));
}

// What more bookings are worth, with the reader's own numbers
function money() {
  const v = ["m-n", "m-price", "m-com", "m-up"].map((id) => { const x = parsePrice($(`#${id}`).value), bad = x === null || (id !== "m-n" && id !== "m-price" && x > 100); $(`#${id}`).setAttribute("aria-invalid", bad); return bad ? null : x; });
  $("#m-out").replaceChildren(...(v.includes(null) ? ["Bitte in jedes Feld eine Zahl über null eintragen, Prozente bis 100."]
    : ["Das wären rund ", el("strong", {}, `${de(v[0] * v[3] / 100, 0)} ${Math.round(v[0] * v[3] / 100) === 1 ? "Buchung" : "Buchungen"}`), " und ", el("strong", {}, euro(v[0] * v[3] / 100 * v[1] * v[2] / 100)), " Provision mehr im Jahr."]));
}

function facts(sum) {
  const c1 = usable(COURT.a.land, 900, 12), c2 = usable(COURT.b.land, 900, 12);
  const { LEPA, LTAI } = sum.dest, P = sum.ai.by_dest.LEPA, A = sum.ai.by_dest.LTAI;
  const f = { pmi_spread: de(LEPA.spread), pmi_two: de(LEPA.random_two), ayt_spread: de(LTAI.spread), ai_n: sum.ai.with_wish,
    pmi_slots: P["Abschnitte, bestmöglich"].good80, ayt_slots: A["Abschnitte, bestmöglich"].good80, ayt_hours: A["sonnet hours"].good80, ayt_slider: A["Regler, bestmöglich"].good80,
    night_first: Math.round(sum.night.LTAI.night_first * 100), room_spread: de(sum.sens["Zimmer erst ab 15 Uhr"].LEPA.spread), room_night: de(sum.sens["Zimmer erst ab 15 Uhr"].night),
    night_share: Math.round(sum.night.LTAI.night_share * 100), night_med: de(sum.night.LTAI.med_night), eve_med: de(sum.night.LTAI.med_evening),
    ayt_med: de(LTAI.med), ayt_long: de(sum.sens["langer Weg (3 h und 4,5 h)"].LTAI.med), court_loss: de(c2.days - c1.days), flights: sum.meta.flights.toLocaleString("de-DE") };
  for (const n of document.querySelectorAll("[data-fact]")) if (f[n.dataset.fact] !== undefined) n.textContent = f[n.dataset.fact];
}

buildOffers();
load(EXAMPLE);
$("#court").addEventListener("click", () => load(COURT));
$("#reset").addEventListener("click", () => load(EXAMPLE));
$("#nights").addEventListener("input", (e) => { const v = Math.round(+e.target.value); state.nights = v >= 2 && v <= 21 ? v : null; nightsError(!state.nights); own(); });
for (const id of ["m-n", "m-price", "m-com", "m-up"]) $(`#${id}`).addEventListener("input", money);
money();
for (const s of ["#toHotel", "#fromHotel"]) $(s).addEventListener("change", () => { draw(); if (current) list(); });
fetch("data/summary.json").then((r) => r.json()).then((sum) => { facts(sum); ranges(sum); ai(sum); return initList(sum); })
  .catch(() => { $("#listinfo").textContent = "Die Daten ließen sich nicht laden. Bitte die Seite neu laden."; });
