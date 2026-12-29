"""How well can a free-text search serve wishes about flight times?

Every wish has a hand-written rule (data/wishes_gold.json). A translation is judged by the real flight
pairs it lets through: precision (shown pairs that fit the wish) and recall (fitting pairs that are shown).
Two translations are compared: today's three time slots per flight, and hours at the hotel.
"""
import itertools, json, sys
from pathlib import Path
import duckdb, numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import metric

ROOT = Path(__file__).resolve().parent.parent
SLOTS = ("morgens", "mittags", "abends")


def table():
    c = duckdb.connect(); metric.pairs(c)
    d = c.sql("""select dest, epoch(od - cast(dd as timestamp))/3600 od, hotel_in hi, hotel_out ho,
        epoch(rd_t - cast(cast(rd_t as date) as timestamp))/3600 rd,
        epoch(ra - cast(cast(rd_t as date) as timestamp))/3600 ra, ud, slot_out, slot_back
        from pairs where dest in ('LTAI','LEPA') order by dest, od, rd, ra""").df()
    # both destinations count the same
    d["w"] = d.dest.map(1 / d.dest.value_counts())
    return d


def by_hours(d, rule):
    m = np.ones(len(d), bool)
    for k, (lo, hi) in rule.items():
        if lo is not None: m &= (d[k] >= lo).values
        if hi is not None: m &= (d[k] <= hi).values
    return m


def flat_to_rule(x):
    r = {}
    for k, v in x.items():
        if v is None: continue
        f, side = k.split("_"); r.setdefault(f, [None, None])[0 if side == "min" else 1] = float(v)
    return r


def by_slots(d, x):
    m = np.ones(len(d), bool)
    if x.get("hin"): m &= d.slot_out.isin(x["hin"]).values
    if x.get("rueck"): m &= d.slot_back.isin(x["rueck"]).values
    return m


def score(d, shown, fit):
    w = d.w.values; s, f, b = w[shown].sum(), w[fit].sum(), w[shown & fit].sum()
    p = b / s if s else 0.0; r = b / f if f else 0.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def best_slots(d, fit):
    subsets = [list(s) for n in (0, 1, 2) for s in itertools.combinations(SLOTS, n)]
    return max((score(d, by_slots(d, {"hin": a, "rueck": b}), fit) for a in subsets for b in subsets), key=lambda t: t[2])


def run():
    d = table()
    gold = json.loads((ROOT / "data/wishes_gold.json").read_text())["rules"]
    real = [k for k, v in gold.items() if v]          # two wishes say that times do not matter
    fits = {k: by_hours(d, gold[k]) for k in real}
    out = {"pairs": len(d), "wishes": len(gold), "with_wish": len(real), "rows": {}, "per_wish": {}}
    cols = {"kein Filter": lambda k: score(d, np.ones(len(d), bool), fits[k]),
            "Abschnitte, bestmöglich": lambda k: best_slots(d, fits[k])}
    for model in ("haiku", "sonnet"):
        for kind, fn in (("slots", lambda x: by_slots(d, x)), ("hours", lambda x: by_hours(d, flat_to_rule(x)))):
            p = ROOT / f"data/ai/{model}_{kind}.json"
            if p.exists():
                ans = json.loads(p.read_text())
                cols[f"{model} {kind}"] = lambda k, ans=ans, fn=fn: score(d, fn(ans.get(k, {})), fits[k])
                out[f"egal_{model}_{kind}"] = [ans.get(k) for k, v in gold.items() if not v]
    for name, fn in cols.items():
        s = {k: fn(k) for k in real}; a = np.array(list(s.values()))
        out["rows"][name] = {"precision": round(a[:, 0].mean(), 3), "recall": round(a[:, 1].mean(), 3),
                             "f1": round(a[:, 2].mean(), 3), "good": int((a[:, 2] >= .8).sum())}
        out["per_wish"][name] = {k: [round(float(x), 2) for x in v] for k, v in s.items()}
    out["share_fitting"] = {k: round(float(d.w.values[f].sum() / d.w.sum()), 3) for k, f in fits.items()}
    return out


if __name__ == "__main__":
    o = run(); (ROOT / "data/wishes_result.json").write_text(json.dumps(o, ensure_ascii=False, indent=1))
    for k, v in o["rows"].items(): print(f"{k:28}", v)
    print({k: v for k, v in o.items() if k.startswith("egal")})
