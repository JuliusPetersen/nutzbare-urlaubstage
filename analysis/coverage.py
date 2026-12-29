"""How many of the officially counted departures does the flight list contain? August 2024, the last summer in Eurostat's table."""
import json, subprocess, urllib.request
from pathlib import Path
import duckdb
from flights import CACHE, JETS, URL

API = ("https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/avia_par_de"
       "?format=JSON&freq=M&unit=FLIGHT&tra_meas=CAF_PAS_DEP&time=2024-08&airp_pr=DE_{}_{}_{}")
ROUTES = [(a, c, d) for c, d in (("ES", "LEPA"), ("TR", "LTAI")) for a in ("EDDF", "EDDL", "EDDM")]


def main():
    f = CACHE / "fl_202408.parquet"
    if not f.exists():
        subprocess.run(["curl", "-sfL", "-o", str(f), URL.format("202408")], check=True)
    jets = ",".join(f"'{j}'" for j in JETS)
    seen = dict(duckdb.sql(f"""select adep || ades, count(distinct (trim(flt_id), first_seen)) from read_parquet('{f}')
        where typecode in ({jets}) and epoch(cast(last_seen as timestamp) - cast(first_seen as timestamp)) between 3600 and 21600 group by 1""").fetchall())
    out = []
    for a, c, d in ROUTES:
        v = json.load(urllib.request.urlopen(API.format(a, c, d), timeout=30))["value"]
        off = int(next(iter(v.values())))
        out.append({"from": a, "to": d, "official": off, "in_data": seen.get(a + d, 0), "share": round(seen.get(a + d, 0) / off, 2)})
        print(out[-1])
    (Path(__file__).resolve().parent.parent / "data/coverage_2024-08.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
