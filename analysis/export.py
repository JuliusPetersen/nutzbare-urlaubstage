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
        select dest, count(*) n, count(distinct de) airports, quantile_cont(ud,.1) p10, median(ud) med, avg(ud) mean, quantile_cont(ud,.9) p90,
               avg((ud<=6.5)::int) le65, avg((h_first<1)::int) no_first, avg((h_last<1)::int) no_last, avg(short_night::int) short_night
        from pairs where dest in ({lst}) and {keep} group by 1""")}
    # What a customer can choose from on one day at one airport: every airline, out and back with the same one.
    for r in rows(c, f"""
        with s as (select dest,de,dd,max(ud)-min(ud) sp from pairs where dest in ({lst}) and {keep} group by all having count(*)>1)
        select dest, count(*) choice_days, median(sp) spread, avg(sp) spread_mean, avg((sp>=.5)::int) half, avg((sp>=1)::int) whole from s group by 1"""):
        a[r["dest"]].update(r)
    for r in rows(c, f"""
        with s as (select dest,de,op,dd,max(ud)-min(ud) sp from pairs where dest in ({lst}) and {keep} group by all having count(*)>1)
        select dest, count(*) one_airline_days, median(sp) one_airline_spread from s group by 1"""):
        a[r["dest"]].update(r)
    # two combinations drawn at random from the same day, instead of best against worst
    for r in rows(c, f"""
        with p as (select dest,de,dd,ud,row_number() over () i from pairs where dest in ({lst}) and {keep}),
             g as (select a.dest,a.de,a.dd,avg(abs(a.ud-b.ud)) m from p a join p b on a.dest=b.dest and a.de=b.de and a.dd=b.dd and a.i<b.i group by all)
        select dest, avg(m) random_two from g group by 1"""):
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
    slots = rows(c, """with m as (select dest, ud, avg(ud) over (partition by dest,slot_out,slot_back) g, avg(ud) over (partition by dest) a from pairs)
        select dest, 1-sum((ud-g)^2)/sum((ud-a)^2) r2 from m where dest in ('LEPA','LTAI') group by 1""")
    night = {r["dest"]: r for r in rows(c, """select dest, avg((hour(od)<3)::int) night_share, median(ud) filter (hour(od)<3) med_night, median(ud) filter (hour(od)>=17) med_evening
        from pairs where dest in ('LEPA','LTAI') group by 1""")}
    for x in rows(c, """with t as (select dest, de, dd, arg_max(hour(od), ud) h from pairs where dest in ('LEPA','LTAI') group by all having count(*)>1)
        select dest, avg((h<3)::int) night_first from t group by 1"""): night[x["dest"]]["night_first"] = x["night_first"]
    combo = rows(c, """select dest, slot_out, slot_back, count(*) n, quantile_cont(ud,.05) p5, median(ud) med, quantile_cont(ud,.95) p95
        from pairs where dest in ('LEPA','LTAI') group by all order by 1,2,3""")
    sens = {}
    for name, kw in {"Grundannahme": {}, "kurzer Weg (1,5 h und 3 h)": dict(to_hotel=1.5, from_hotel=3), "langer Weg (3 h und 4,5 h)": dict(to_hotel=3, from_hotel=4.5),
                     "Tag von 9 bis 20 Uhr": dict(day_from=9, day_to=20), "verschiedene Airlines erlaubt": dict(same_airline=False), "Zimmer erst ab 15 Uhr": dict(room_from=15), "übliche Zeiten je Rufzeichen und Wochentag": dict(typical=True)}.items():
        c2 = duckdb.connect(); metric.pairs(c2, **kw); s = summary(c2)
        sens[name] = {d: {k: s[d][k] for k in ("med", "p10", "p90", "spread", "half")} for d in ("LEPA", "LTAI")}
        sens[name]["night"] = c2.execute("select median(ud) from pairs where dest='LTAI' and hour(od)<3").fetchone()[0]
    ai = json.loads((ROOT / "data/wishes_result.json").read_text())
    meta = {"flights": c.sql(f"select count(*) from '{metric.CACHE}/flights.parquet' where dest in ({','.join(repr(k) for k in SHOW)})").fetchone()[0],
            "from": "2026-05-01", "to": "2026-09-30"}
    for d, r in base.items(): r["name"] = SHOW[d]
    (OUT / "summary.json").write_text(json.dumps(rnd({"meta": meta, "dest": base, "night": night, "slots": slots, "combo": combo, "sens": sens,
        "ai": {"by_dest": ai["by_dest"], "wishes": ai["wishes"], "with_wish": ai["with_wish"]}}), ensure_ascii=False, indent=1))
    for d in SHOW:
        al, ap = [], {}
        for r in rows(c, f"""select leg, de, op, (day - date '2026-05-01') dy,
                cast(round(epoch(dep_local - cast(day as timestamp))/60) as int) dm, cast(round(epoch(arr_local - cast(day as timestamp))/60) as int) am
                from {metric.FLIGHTS} where dest='{d}' order by de, dy, dm"""):
            if r["de"] not in AIRPORTS or r["op"] not in AIRLINES: continue
            if r["op"] not in al: al.append(r["op"])
            ap.setdefault(r["de"], {"out": [], "back": []})["out" if r["leg"] == "out" else "back"].append([r["dy"], al.index(r["op"]), r["dm"], r["am"]])
        ap = {k: v for k, v in ap.items() if len(v["out"]) >= 60 and len(v["back"]) >= 60}
        (OUT / f"flights_{d}.json").write_text(json.dumps({"name": SHOW[d], "airlines": [AIRLINES[x] for x in al],
            "airports": {k: {"name": AIRPORTS[k], **v} for k, v in sorted(ap.items(), key=lambda t: AIRPORTS[t[0]])}}, ensure_ascii=False, separators=(",", ":")))
    print(json.dumps(rnd({"base": base, "night": night, "slots": slots, "sens": sens}), ensure_ascii=False, indent=0)[:6500])


if __name__ == "__main__":
    main()
