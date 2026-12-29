// Usable holiday days for one pair of flights. Same rules as analysis/metric.py.
// Times are minutes after midnight; an arrival after midnight counts on, so 1:30 the next day is 1530.
export const RULES = { from: 8 * 60, to: 22 * 60, toHotel: 120, fromHotel: 210 };

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function usable(landing, takeoffHome, nights, r = RULES) {
  const span = r.to - r.from;
  const inHotel = landing + r.toHotel;
  const outHotel = takeoffHome - r.fromHotel;
  // A pick-up on the evening before, or an arrival after 8 the next morning, also costs time of the full day next to it.
  const first = (clamp(r.to - inHotel, 0, span) - Math.max(0, inHotel - 1440 - r.from)) / span;
  const last = (clamp(outHotel - r.from, 0, span) - Math.max(0, r.to - (outHotel + 1440))) / span;
  return { days: nights - 1 + first + last, first, last, inHotel, outHotel, max: nights + 1 };
}

// Price per travel day as the Munich court counted it: price per person divided by all travel days.
export const dayPrice = (price, nights) => price / (nights + 1);

// How much more the offer with more usable time may cost before it stops being the better deal.
export function compare(a, b, nights) {
  const gain = b.days - a.days;
  const perDay = dayPrice(a.price, nights);
  const worth = gain * perDay;
  const extra = b.price - a.price;
  return { gain, perDay, worth, extra, better: extra < worth ? "B" : extra > worth ? "A" : "gleich" };
}

// The number says nothing about sleep, so short nights are flagged next to it.
export const shortNight = (dep, u) => (dep !== null && dep >= 120 && dep < 360) || u.inHotel >= 1440 || u.outHotel < 360;

export const slotOf = (m) => { const h = Math.floor((((m % 1440) + 1440) % 1440) / 60); return h >= 3 && h < 12 ? "morgens" : h >= 12 && h < 17 ? "mittags" : "abends"; };

// Every pair of one day: same airline, `nights` later. flights: {out:[[day,airline,dep,arr]], back:[...]}
export function pairsOf(airport, day, nights, r = RULES) {
  const outs = airport.out.filter((f) => f[0] === day);
  const backs = airport.back.filter((f) => f[0] === day + nights);
  const res = [];
  for (const o of outs) for (const b of backs) if (o[1] === b[1])
    res.push({ airline: o[1], dep: o[2], land: o[3], home: b[2], homeLand: b[3], ...usable(o[3], b[2], nights, r) });
  return res.sort((x, y) => y.days - x.days);
}

export function parseTime(s) {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?\s*$/i.exec(s || "");
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null;
  return +m[1] * 60 + +(m[2] || 0);
}
export function parsePrice(s) {
  let t = String(s ?? "").replace(/[€\s]|eur(o)?/gi, "");
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return t && Number.isFinite(n) && n > 0 && n < 100000 ? n : null;
}
export const clock = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`; };
export const de = (x, d = 1) => x.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
