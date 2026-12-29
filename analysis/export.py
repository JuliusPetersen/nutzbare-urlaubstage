"""Writes everything the page shows: public/data/summary.json and one flight file per destination."""
import json, sys
from pathlib import Path
import duckdb
sys.path.insert(0, str(Path(__file__).parent))
import metric

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/data"
SHOW = {"LEPA": "Palma de Mallorca", "LTAI": "Antalya", "LEIB": "Ibiza", "LPFR": "Faro (Algarve)", "LGRP": "Rhodos", "LGKO": "Kos"}
AIRPORTS = {"EDDL": "Düsseldorf", "EDDK": "Köln/Bonn", "EDDF": "Frankfurt", "EDDM": "München", "EDDH": "Hamburg", "EDDB": "Berlin",
            "EDDS": "Stuttgart", "EDDN": "Nürnberg", "EDDV": "Hannover", "EDDG": "Münster/Osnabrück", "EDLP": "Paderborn", "EDDP": "Leipzig/Halle",
            "EDLW": "Dortmund", "EDDW": "Bremen", "EDSB": "Karlsruhe/Baden-Baden", "EDDR": "Saarbrücken", "EDDE": "Erfurt", "EDJA": "Memmingen",
            "EDLV": "Weeze", "EDHL": "Lübeck", "EDFE": "Egelsbach", "EDNY": "Friedrichshafen", "EDFH": "Hahn"}
AIRLINES = {"EWG": "Eurowings", "RYR": "Ryanair", "CFG": "Condor", "TUI": "TUIfly", "OCN": "Discover", "DLH": "Lufthansa", "EJU": "easyJet",
            "MBU": "Marabu", "SXS": "SunExpress", "PGT": "Pegasus", "CAI": "Corendon", "CXI": "Corendon Europe", "MGH": "Mavi Gök",
            "FHY": "Freebird", "FHM": "Freebird Europe", "THY": "Turkish Airlines", "SDR": "Sundair"}


def rows(c, sql):
    r = c.execute(sql); names = [d[0] for d in r.description]
    return [dict(zip(names, x)) for x in r.fetchall()]


def summary(c, keep="true"):
    lst = ",".join(f"'{k}'" for k in SHOW)
    a = {r["dest"]: r for r in rows(c, f"""
        select dest, count(*) n, count(distinct de) airports, quantile_cont(ud,.1) p10, median(ud) med, quantile_cont(ud,.9) p90,
               avg((ud<=6.5)::int) le65, avg((h_first<1)::int) no_first, avg((h_last<1)::int) no_last, avg(short_night::int) short_night
        from pairs where dest in ({lst}) and {keep} group by 1""")}
    for r in rows(c, f"""
        with s as (select dest,de,op,dd,max(ud)-min(ud) sp from pairs where dest in ({lst}) and {keep} group by all having count(*)>1)
        select dest, count(*) choice_days, median(sp) spread, avg((sp>=.5)::int) half, avg((sp>=1)::int) whole from s group by 1"""):
        a[r["dest"]].update(r)
    return a


def rnd(o):
    if isinstance(o, float): return round(o, 3)
    if isinstance(o, dict): return {k: rnd(v) for k, v in o.items()}
    return [rnd(x) for x in o] if isinstance(o, list) else o


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    c = duckdb.connect(); metric.pairs(c)
    base = summary(c)
    slots = rows(c, """with t as (select *, case when hour(od)<3 then 'nachts' else slot_out end a, case when hour(rd_t)<3 then 'nachts' else slot_back end b from pairs),
        m as (select dest, ud, avg(ud) over (partition by dest,slot_out,slot_back) g3, avg(ud) over (partition by dest,a,b) g4, avg(ud) over (partition by dest) g from t)
        select dest, 1-sum((ud-g3)^2)/sum((ud-g)^2) r3, 1-sum((ud-g4)^2)/sum((ud-g)^2) r4 from m where dest in ('LEPA','LTAI') group by 1""")
    combo = rows(c, """select dest, slot_out, slot_back, count(*) n, quantile_cont(ud,.05) p5, median(ud) med, quantile_cont(ud,.95) p95
        from pairs where dest in ('LEPA','LTAI') group by all order by 1,2,3""")
    sens = {}
    for name, kw in {"Grundannahme": {}, "kurzer Weg (1,5 h und 3 h)": dict(to_hotel=1.5, from_hotel=3), "langer Weg (3 h und 4,5 h)": dict(to_hotel=3, from_hotel=4.5),
                     "Tag von 9 bis 20 Uhr": dict(day_from=9, day_to=20), "verschiedene Airlines erlaubt": dict(same_airline=False)}.items():
        c2 = duckdb.connect(); metric.pairs(c2, **kw); s = summary(c2)
        sens[name] = {d: {k: s[d][k] for k in ("med", "p10", "p90", "spread", "half")} for d in ("LEPA", "LTAI")}
    ai = json.loads((ROOT / "data/wishes_result.json").read_text())
    meta = {"flights": c.sql(f"select count(*) from '{metric.CACHE}/flights.parquet' where dest in ({','.join(repr(k) for k in SHOW)}) and (leg='out' or hour(dep_local) >= {metric.BACK_FROM})").fetchone()[0],
            "from": "2026-05-01", "to": "2026-09-30"}
    for d, r in base.items(): r["name"] = SHOW[d]
    (OUT / "summary.json").write_text(json.dumps(rnd({"meta": meta, "dest": base, "slots": slots, "combo": combo, "sens": sens,
        "ai": {"rows": ai["rows"], "wishes": ai["wishes"], "with_wish": ai["with_wish"]}}), ensure_ascii=False, indent=1))
    for d in SHOW:
        al, ap = [], {}
        for r in rows(c, f"""select leg, de, op, (cast(dep_local as date) - date '2026-05-01') dy,
                hour(dep_local)*60+minute(dep_local) dm, cast(round(epoch(arr_local - cast(cast(dep_local as date) as timestamp))/60) as int) am
                from '{metric.CACHE}/flights.parquet' where dest='{d}' and (leg='out' or hour(dep_local) >= {metric.BACK_FROM}) order by de, dy, dm"""):
            if r["de"] not in AIRPORTS or r["op"] not in AIRLINES: continue
            if r["op"] not in al: al.append(r["op"])
            ap.setdefault(r["de"], {"out": [], "back": []})["out" if r["leg"] == "out" else "back"].append([r["dy"], al.index(r["op"]), r["dm"], r["am"]])
        ap = {k: v for k, v in ap.items() if len(v["out"]) >= 60 and len(v["back"]) >= 60}
        (OUT / f"flights_{d}.json").write_text(json.dumps({"name": SHOW[d], "airlines": [AIRLINES[x] for x in al],
            "airports": {k: {"name": AIRPORTS[k], **v} for k, v in sorted(ap.items(), key=lambda t: AIRPORTS[t[0]])}}, ensure_ascii=False, separators=(",", ":")))
    print(json.dumps(rnd({"base": base, "slots": slots, "sens": sens}), ensure_ascii=False, indent=0)[:6500])


if __name__ == "__main__":
    main()
