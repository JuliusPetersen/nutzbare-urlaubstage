"""Leisure flights between Germany and eight package destinations, summer 2026.

Source: OPDI flight list v0.0.2 (EUROCONTROL PRC with OpenSky Network), one parquet file a month.
Output: .cache/flights.parquet with local times. Nothing here is a timetable: the times are
the first and last radio contact of flights that took place.
"""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
URL = "https://www.eurocontrol.int/performance/data/download/OPDI/v002/flight_list/flight_list_{}.parquet"
MONTHS = ["202605", "202606", "202607", "202608", "202609"]

# ICAO code: (name, UTC offset in summer 2026)
DESTS = {
    "LTAI": ("Antalya", 3), "LEPA": ("Palma de Mallorca", 2), "LGRP": ("Rhodos", 3),
    "LGKO": ("Kos", 3), "LEIB": ("Ibiza", 2), "LPFR": ("Faro (Algarve)", 1),
    "LBBG": ("Burgas", 3), "LGZA": ("Zakynthos", 3), "LTFE": ("Bodrum", 3), "LBWN": ("Varna", 3),
}
JETS = ("A19N A20N A21N A318 A319 A320 A321 A332 A333 A339 A359 B734 B737 B738 B739 B38M B39M "
        "B752 B753 B763 B788 B789 BCS1 BCS3 E190 E195 E290 E295").split()


def fetch(month):
    out = CACHE / f"fl_{month}.parquet"
    if not out.exists():
        subprocess.run(["curl", "-sfL", "-o", str(out), URL.format(month)], check=True)


def build():
    CACHE.mkdir(exist_ok=True)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(fetch, MONTHS))
    c = duckdb.connect()
    c.execute("create table dest(icao varchar, name varchar, tz int)")
    c.executemany("insert into dest values (?,?,?)", [(k, *v) for k, v in DESTS.items()])
    jets = ",".join(f"'{j}'" for j in JETS)
    c.execute(f"""
      create table raw as
      select distinct trim(flt_id) flt, substr(trim(flt_id),1,3) op, registration reg, typecode,
             adep, ades, cast(first_seen as timestamp) dep, cast(last_seen as timestamp) arr
      from read_parquet('{CACHE}/fl_2026*.parquet')
      where adep is not null and ades is not null and typecode in ({jets})
        and regexp_matches(trim(flt_id), '^[A-Z]{{3}}[0-9]')""")
    # Germany is UTC+2 all summer. A flight must last 1 to 6 hours, else the record is broken.
    c.execute("""
      create table flights as
      select 'out' leg, op, flt, reg, adep de, ades dest, d.tz,
             dep + interval 2 hour dep_local, arr + to_hours(d.tz) arr_local
      from raw join dest d on ades = d.icao where adep like 'ED%'
        and epoch(arr - dep) between 3600 and 21600
      union all
      select 'back', op, flt, reg, ades, adep, d.tz,
             dep + to_hours(d.tz), arr + interval 2 hour
      from raw join dest d on adep = d.icao where ades like 'ED%'
        and epoch(arr - dep) between 3600 and 21600""")
    c.execute(f"copy flights to '{CACHE}/flights.parquet' (format parquet)")
    return c


if __name__ == "__main__":
    c = build()
    print(c.sql("select dest, count(*) filter(leg='out') outb, count(*) filter(leg='back') back, count(distinct de) airports, count(distinct op) ops from flights group by 1 order by 2 desc"))
