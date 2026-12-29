import { usable, compare, pairsOf, slotOf, shortNight, parseTime, parsePrice, clock, de, RULES } from "./metric.js";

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
    card.append(row);
    box.append(card);
  }
}

function read(k, f, input) {
  const v = f === "price" ? parsePrice(input.value) : parseTime(input.value);
  const bad = v === null;
  input.setAttribute("aria-invalid", bad);
  $(`#${k}-${f}-e`).textContent = bad ? (f === "price" ? "Betrag in Euro, zum Beispiel 1.115" : "Uhrzeit, zum Beispiel 14:30") : "";
  if (f === "land") state[k].dep = null; // a typed landing no longer belongs to a known flight
  state[k][f] = bad ? null : v;
  draw();
}

function fill() {
  $("#nights").value = state.nights;
  for (const k of ["a", "b"]) for (const [f] of FIELDS) {
    const i = $(`#${k}-${f}`), v = state[k][f];
    i.value = f === "price" ? v.toLocaleString("de-DE", { maximumFractionDigits: 2 }) : clock(v);
    i.removeAttribute("aria-invalid");
    $(`#${k}-${f}-e`).textContent = "";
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
    $(".ends", card).textContent = `Im Hotel gegen ${clock(u.inHotel)} Uhr, Abfahrt gegen ${clock(u.outHotel)} Uhr${u.outHotel < 0 ? " am Vorabend" : ""}.${shortNight(s.dep, u) ? " Mit kurzer Nacht." : ""}`;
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
  return c.better === "A"
    ? [el("strong", {}, `${L} ist das bessere Angebot.`), ` ${more} Der Aufpreis liegt aber bei ${euro(c.extra)}.`]
    : [el("strong", {}, `${H} ist das bessere Angebot.`), ` ${more} Der Aufpreis liegt bei ${euro(c.extra)}.`];
}

// List of all pairs of one day
const cache = {};
const getDest = async (d) => (cache[d] ??= await fetch(`data/flights_${d}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
let current = null, showAll = false;

async function initList(sum) {
  const dest = $("#dest");
  for (const id of ["LEPA", "LTAI", "LEIB", "LPFR", "LGRP", "LGKO"]) dest.append(el("option", { value: id }, sum.dest[id].name));
  dest.addEventListener("change", () => setDest());
  $("#airport").addEventListener("change", () => setAirport());
  for (const s of ["#day", "#fOut", "#fBack"]) $(s).addEventListener("change", () => { showAll = false; list(); });
  $("#more").addEventListener("click", () => { showAll = true; list(); });
  $("#filters").addEventListener("submit", (e) => e.preventDefault());
  await setDest("EDDK", 71);
}
async function setDest(airport, day) {
  try { current = await getDest($("#dest").value); }
  catch { $("#listinfo").textContent = "Die Flugdaten ließen sich nicht laden. Bitte die Seite neu laden."; $("#list").replaceChildren(); return; }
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
        state.context = `${k.toUpperCase()} kommt aus der Liste: ${a.name} nach ${current.name} mit ${current.airlines[p.airline]}, Hinflug am ${dateOf(day, { day: "numeric", month: "long" })} 2026. Preise bitte selbst eintragen.${other.trip === trip ? "" : ` ${k === "a" ? "B" : "A"} gehört noch zu einer anderen Reise.`}`;
        fill();
        $(".tool").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        $(`#${k}-price`).focus({ preventScroll: true });
      });
      return b;
    };
    const row = el("li", {},
      el("span", { className: "times" }, el("span", {}, `hin ${clock(p.dep)} bis ${clock(p.land)}`), el("span", {}, `zurück ${clock(p.home)}`), el("span", { className: "al" }, current.airlines[p.airline] + (shortNight(p.dep, p) ? ", kurze Nacht" : ""))),
      strip(p, 7, true), el("span", { className: "num" }, de(p.days)), el("span", { className: "use" }, use("a"), use("b")));
    return !showAll && hit.length > 8 && i === 4 ? [el("li", { className: "gap" }, `${hit.length - 8} weitere dazwischen`), row] : [row];
  }));
}

// Charts
const ORDER = ["LEPA", "LEIB", "LTAI", "LPFR", "LGRP", "LGKO"];
function ranges(sum) {
  const x = (v) => ((v - 6) / 2) * 100;
  const box = $("#ranges");
  box.append(el("div", { className: "rrow head", "aria-hidden": "true" }, el("span"), el("span", { className: "axis" }, ...[6, 6.5, 7, 7.5, 8].map((t) => { const s = el("span", {}, de(t, t % 1 ? 1 : 0)); s.style.left = `${x(t)}%`; return s; })), el("span", {}, "mindestens ein halber Tag Unterschied")));
  for (const d of ORDER) {
    const v = sum.dest[d];
    const bar = el("span", { className: "band" }), dot = el("span", { className: "dot" });
    bar.style.left = `${x(v.p10)}%`; bar.style.width = `${x(v.p90) - x(v.p10)}%`; dot.style.left = `${x(v.med)}%`;
    const track = el("span", { className: "track", role: "img", "aria-label": `Mittel ${de(v.med)} Tage, acht von zehn Reisen zwischen ${de(v.p10)} und ${de(v.p90)}` }, bar, dot);
    track.title = `Mittel ${de(v.med, 2)} Tage, 8 von 10 Reisen zwischen ${de(v.p10)} und ${de(v.p90)}`;
    box.append(el("div", { className: "rrow" }, el("span", { className: "rn" }, v.name), track, el("span", { className: "share" }, v.choice_days < 50 ? `nur ${v.choice_days} Fälle mit Auswahl` : `in ${Math.round(v.half * 100)} % der Fälle`)));
  }
  box.append(el("p", { className: "note" }, "Der Punkt ist der mittlere Wert, der Balken enthält acht von zehn Reisen. Ein Fall ist ein Tag, an dem eine Airline vom selben Flughafen mehrere Kombinationen für sieben Nächte flog."));
  table($("#rangetable"), ["Ziel", "Flugpaare", "Mittel", "acht von zehn zwischen", "Fälle mit Auswahl", "mittlerer Abstand", "mindestens halber Tag"],
    ORDER.map((d) => { const v = sum.dest[d]; return [v.name, v.n.toLocaleString("de-DE"), de(v.med), `${de(v.p10)} und ${de(v.p90)}`, v.choice_days.toLocaleString("de-DE"), de(v.spread), `${Math.round(v.half * 100)} %`]; }));
}
const table = (t, head, rows) => t.append(el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c, i) => (i ? el("td", {}, c) : el("th", { scope: "row" }, c)))))));

const AI = [["Abschnitte, bestmöglich", "Drei Abschnitte, bestmöglich eingestellt", "s"], ["sonnet slots", "Drei Abschnitte, Claude Sonnet", "s"], ["haiku slots", "Drei Abschnitte, Claude Haiku", "s"], ["haiku hours", "Uhrzeiten am Hotel, Claude Haiku", "h"], ["sonnet hours", "Uhrzeiten am Hotel, Claude Sonnet", "h"]];
function ai(sum) {
  const n = sum.ai.with_wish;
  for (const [k, label, c] of AI) {
    const bar = el("span", { className: `bar ${c}` });
    bar.style.width = `${(sum.ai.rows[k].good / n) * 100}%`;
    $("#aibars").append(el("div", { className: "brow" }, el("span", { className: "bl" }, label), el("span", { className: "bt" }, bar), el("span", { className: "bn" }, `${sum.ai.rows[k].good} von ${n}`)));
  }
  const pc = (v) => `${Math.round(v * 100)} %`;
  table($("#aitable"), ["Übersetzung", "gezeigte Flüge, die passen", "passende Flüge, die gezeigt werden", "F1", "Wünsche getroffen"],
    [["kein Filter", "Kein Filter"], ...AI].map(([k, l]) => { const r = sum.ai.rows[k]; return [l, pc(r.precision), pc(r.recall), de(r.f1, 2), `${r.good} von ${n}`]; }));
}

function facts(sum) {
  const c1 = usable(COURT.a.land, 900, 12), c2 = usable(COURT.b.land, 900, 12);
  const f = { ayt_med: de(sum.dest.LTAI.med), pmi_spread: de(sum.dest.LEPA.spread), ai_n: sum.ai.with_wish, ai_best: sum.ai.rows["Abschnitte, bestmöglich"].good,
    ai_sh: sum.ai.rows["sonnet hours"].good, ayt_long: de(sum.sens["langer Weg (3 h und 4,5 h)"].LTAI.med), court_loss: de(c2.days - c1.days), flights: sum.meta.flights.toLocaleString("de-DE") };
  for (const n of document.querySelectorAll("[data-fact]")) if (f[n.dataset.fact] !== undefined) n.textContent = f[n.dataset.fact];
}

buildOffers();
load(EXAMPLE);
$("#court").addEventListener("click", () => load(COURT));
$("#reset").addEventListener("click", () => load(EXAMPLE));
$("#nights").addEventListener("input", (e) => { const v = Math.round(+e.target.value); state.nights = v >= 2 && v <= 21 ? v : null; e.target.setAttribute("aria-invalid", !state.nights); draw(); });
for (const s of ["#toHotel", "#fromHotel"]) $(s).addEventListener("change", () => { draw(); if (current) list(); });
fetch("data/summary.json").then((r) => r.json()).then((sum) => { facts(sum); ranges(sum); ai(sum); return initList(sum); })
  .catch(() => { $("#listinfo").textContent = "Die Daten ließen sich nicht laden. Bitte die Seite neu laden."; });
