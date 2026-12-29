"""How well can a free-text search serve wishes about flight times?

Every wish has a rule in hours (data/wishes_gold.json), set by Claude before any test model saw the wishes. A translation is judged by the real flight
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
        epoch(rd_t - cast(rd as timestamp))/3600 rd, epoch(ra - cast(rd as timestamp))/3600 ra, ud, slot_out, slot_back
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


def best_sliders(d, fits):
    """Best case for one slider per flight on the take-off time, in whole hours, either from or until."""
    ends = [(0, h) for h in range(1, 29)] + [(h, 28) for h in range(1, 28)]
    out, back = (np.array([(d[c].values >= lo) & (d[c].values <= hi) for lo, hi in ends], np.float64) for c in ("od", "rd"))
    res = {}
    with np.errstate(all="ignore"):   # numpy on macOS reports false warnings for this product
        shown = out @ back.T
        for k, f in fits.items():
            both = (out * f) @ back.T
            f1 = 2 * both / (shown + f.sum())
            i, j = np.unravel_index(np.nanargmax(f1), f1.shape)
            res[k] = score(d, (out[i] * back[j]).astype(bool), f)
    return res


def run():
    whole = table()
    gold = json.loads((ROOT / "data/wishes_gold.json").read_text())["rules"]
    real = [k for k, v in gold.items() if v]          # two wishes say that times do not matter
    out = {"wishes": len(gold), "with_wish": len(real), "by_dest": {}, "per_wish": {}}
    answers = {}
    for model in ("haiku", "sonnet"):
        for kind in ("slots", "hours"):
            answers[f"{model} {kind}"] = json.loads((ROOT / f"data/ai/{model}_{kind}.json").read_text())
            out[f"egal_{model}_{kind}"] = [answers[f"{model} {kind}"].get(k) for k, v in gold.items() if not v]
    # A search has one destination, so every wish is scored for Palma and Antalya on their own.
    for dest in ("LEPA", "LTAI"):
        d = whole[whole.dest == dest].reset_index(drop=True)
        fits = {k: by_hours(d, gold[k]) for k in real}
        cols = {"kein Filter": lambda k: score(d, np.ones(len(d), bool), fits[k]),
                "Abschnitte, bestmöglich": lambda k: best_slots(d, fits[k])}
        sliders = best_sliders(d, fits)
        cols["Regler, bestmöglich"] = lambda k: sliders[k]
        for name, ans in answers.items():
            fn = by_slots if name.endswith("slots") else lambda d, x: by_hours(d, flat_to_rule(x))
            cols[name] = lambda k, ans=ans, fn=fn: score(d, fn(d, ans.get(k, {})), fits[k])
        out["by_dest"][dest] = {}
        for name, fn in cols.items():
            s = {k: fn(k) for k in real if fits[k].any()}; a = np.array(list(s.values()))
            out["by_dest"][dest][name] = summary(a); out["per_wish"][f"{dest} {name}"] = {k: [round(float(x), 2) for x in v] for k, v in s.items()}
        out["by_dest"][dest]["possible"] = sum(bool(f.any()) for f in fits.values())
    return out


def summary(a):
    return {"precision": round(float(a[:, 0].mean()), 3), "recall": round(float(a[:, 1].mean()), 3), "f1": round(float(a[:, 2].mean()), 3),
            **{f"good{int(t * 100)}": int((a[:, 2] >= t).sum()) for t in (.7, .8, .9)}, "n": len(a)}


if __name__ == "__main__":
    o = run(); (ROOT / "data/wishes_result.json").write_text(json.dumps(o, ensure_ascii=False, indent=1))
    for dest, r in o["by_dest"].items():
        print(dest, r.get("possible", ""))
        for k, v in r.items():
            if k != "possible": print(f"  {k:26}", v)
    print({k: v for k, v in o.items() if k.startswith("egal")})
