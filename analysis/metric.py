"""Usable holiday days for one pair of flights, and what CHECK24-style time slots say about them."""
import duckdb
from pathlib import Path
CACHE = Path(__file__).resolve().parent.parent / ".cache"
DAY_FROM, DAY_TO = 8.0, 22.0      # hours that count as holiday
TO_HOTEL, FROM_HOTEL = 2.0, 3.5   # landing to room, room to take-off
BACK_FROM = 3   # returns that left between 0 and 3 h are mostly delayed evening flights, booked for the day before (1.4% Palma, 5.6% Antalya)


def pairs(c, to_hotel=TO_HOTEL, from_hotel=FROM_HOTEL, day_from=DAY_FROM, day_to=DAY_TO, nights=7, same_airline=True):
    """All out/back pairs from one airport with the same airline and `nights` nights in between."""
    span = day_to - day_from
    air = "and o.op = r.op" if same_airline else ""
    c.execute(f"""
      create or replace table pairs as
      with o as (select *, cast(dep_local as date) dd from '{CACHE}/flights.parquet' where leg='out'),
           r as (select *, cast(dep_local as date) rd from '{CACHE}/flights.parquet' where leg='back' and hour(dep_local) >= {BACK_FROM}),
           p as (select o.dest, o.de, o.op, r.op op_back, o.dd, o.dep_local od, o.arr_local oa, r.dep_local rd_t, r.arr_local ra,
                   epoch(o.arr_local - cast(o.dd as timestamp))/3600 + {to_hotel} hotel_in,
                   epoch(r.dep_local - cast(r.rd as timestamp))/3600 - {from_hotel} hotel_out
                 from o join r on o.dest=r.dest and o.de=r.ades_de and r.rd = o.dd + {nights} {air})
      , h as (select *,
             -- a hotel arrival after 8 the next morning, or a pick-up on the evening before, also costs time of the full day next to it
             greatest(0, least({span}, {day_to}-hotel_in)) - greatest(0, hotel_in-24-{day_from}) h_first,
             greatest(0, least({span}, hotel_out-{day_from})) - greatest(0, {day_to}-(hotel_out+24)) h_last from p)
      select *, ({nights}-1) + (h_first + h_last)/{span} ud,
             case when hour(od) >= 3 and hour(od) < 12 then 'morgens' when hour(od) >= 12 and hour(od) < 17 then 'mittags' else 'abends' end slot_out,
             case when hour(rd_t) >= 3 and hour(rd_t) < 12 then 'morgens' when hour(rd_t) >= 12 and hour(rd_t) < 17 then 'mittags' else 'abends' end slot_back,
             (hotel_in >= 24 or hotel_out < 6) short_night
      from h""".replace("r.ades_de", "r.de"))


if __name__ == "__main__":
    c = duckdb.connect()
    # in the back leg, `de` holds the German airport
    pairs(c)
    pd = __import__("pandas"); pd.set_option("display.width", 220)
    print(c.sql("""select dest, count(*) n, count(distinct de) ap, round(min(ud),2) mn, round(quantile_cont(ud,.1),2) p10, round(quantile_cont(ud,.25),2) p25,
      round(median(ud),2) med, round(quantile_cont(ud,.75),2) p75, round(quantile_cont(ud,.9),2) p90, round(max(ud),2) mx,
      round(avg((ud<6.5)::int),2) lt65, round(avg((h_first<1)::int),2) no_first, round(avg((h_last<1)::int),2) no_last, round(avg(short_night::int),2) short_night
      from pairs group by 1 order by 2 desc""").df().to_string())
    print("spread on one day, one airport, one airline")
    print(c.sql("""with s as (select dest,de,op,dd,max(ud)-min(ud) sp,count(*) n from pairs group by all having count(*)>1)
      select dest,count(*) cases,round(median(sp),2) med,round(quantile_cont(sp,.75),2) p75,round(avg((sp>=1)::int),2) ge1,round(avg((sp>=.5)::int),2) ge05 from s group by 1 order by 2 desc""").df().to_string())
    print("inside one slot combination")
    print(c.sql("""select dest,slot_out,slot_back,count(*) n,round(quantile_cont(ud,.05),2) p5,round(median(ud),2) med,round(quantile_cont(ud,.95),2) p95 from pairs where dest in ('LTAI','LEPA') group by all order by 1,2,3""").df().to_string())
    print(c.sql("""with m as (select *, avg(ud) over (partition by dest,slot_out,slot_back) g, avg(ud) over (partition by dest) a from pairs)
      select dest, round(1-sum((ud-g)^2)/sum((ud-a)^2),2) r2_slots from m group by 1 order by 1""").df().to_string())
