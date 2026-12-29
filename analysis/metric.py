"""Usable holiday days for one pair of flights, and what CHECK24-style time slots say about them."""
import duckdb
from pathlib import Path
CACHE = Path(__file__).resolve().parent.parent / ".cache"
DAY_FROM, DAY_TO = 8.0, 22.0      # hours that count as holiday
TO_HOTEL, FROM_HOTEL = 2.0, 3.5   # landing to room, room to take-off


# Which day does a flight between 0 and 3 h belong to? A return counts as the evening before. That is an assumption: three in four from
# Antalya leave by 0:30, and otherwise the same flight shows up twice on one day. By callsign alone the Antalya gap would be 0.64, not 0.48.
# Outbound night flights to Antalya are regular, so there the callsign decides: the day before if it leaves after 20 h more often than at 0 to 3 h.
FLIGHTS = f"""(select *, cast(dep_local as date) - (case when hour(dep_local) < 3 and (leg = 'back' or eve > ngt) then 1 else 0 end) as day from
    (select *, count(*) filter (hour(dep_local) >= 20) over w eve, count(*) filter (hour(dep_local) < 3) over w ngt
     from '{CACHE}/flights.parquet' window w as (partition by leg, flt, de, dest)))"""


def slot(ts):
    """CHECK24's three slots start at 3, 12 and 17 h. The last one is read as running until 3 h, which is the reading that helps the slots most."""
    return f"case when hour({ts}) between 3 and 11 then 'morgens' when hour({ts}) between 12 and 16 then 'mittags' else 'abends' end"


def pairs(c, to_hotel=TO_HOTEL, from_hotel=FROM_HOTEL, day_from=DAY_FROM, day_to=DAY_TO, nights=7, same_airline=True, room_from=None, typical=False):
    """All out/back pairs from one airport with the same airline and `nights` nights in between."""
    span = day_to - day_from
    # typical: every flight at the median time of its callsign on that weekday, which takes most delays out
    flights = FLIGHTS if not typical else f"""(select * replace (cast(day as timestamp) + to_seconds(cast(median(epoch(dep_local - cast(day as timestamp))) over t as bigint)) as dep_local,
        cast(day as timestamp) + to_seconds(cast(median(epoch(arr_local - cast(day as timestamp))) over t as bigint)) as arr_local)
        from {FLIGHTS} window t as (partition by leg, flt, de, dest, dayofweek(day)))"""
    ready = f"greatest(hotel_in, {room_from})" if room_from else "hotel_in"   # time before the room is ready does not count
    air = "and o.op = r.op" if same_airline else ""
    c.execute(f"""
      create or replace table pairs as
      with f as {flights},
           p as (select o.dest, o.de, o.op, r.op op_back, o.day dd, r.day rd, o.dep_local od, o.arr_local oa, r.dep_local rd_t, r.arr_local ra,
                   epoch(o.arr_local - cast(o.day as timestamp))/3600 + {to_hotel} hotel_in,
                   epoch(r.dep_local - cast(r.day as timestamp))/3600 - {from_hotel} hotel_out
                 from f o join f r on o.leg='out' and r.leg='back' and o.dest=r.dest and o.de=r.de and r.day = o.day + {nights} {air}),
           h as (select *,
             -- a hotel arrival after 8 the next morning, or a pick-up on the evening before, also costs time of the full day next to it
             greatest(0, least({span}, {day_to}-{ready})) - greatest(0, hotel_in-24-{day_from}) h_first,
             greatest(0, least({span}, hotel_out-{day_from})) - greatest(0, {day_to}-(hotel_out+24)) h_last from p)
      select *, ({nights}-1) + (h_first + h_last)/{span} ud, {slot("od")} slot_out, {slot("rd_t")} slot_back,
             (hotel_in >= 24 or hotel_out < 6) short_night
      from h""")


if __name__ == "__main__":
    c = duckdb.connect()
    pairs(c)
    print(c.sql("""select dest, count(*) n, round(quantile_cont(ud,.1),2) p10, round(median(ud),2) med, round(avg(ud),2) mean, round(quantile_cont(ud,.9),2) p90
      from pairs group by 1 order by 2 desc"""))
    print(c.sql(f"select leg, dest, count(*) filter (hour(dep_local)<3) night, count(*) filter (cast(dep_local as date) <> day) moved from {FLIGHTS} group by 1,2 having night>0 order by 1,3 desc"))
