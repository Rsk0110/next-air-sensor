"""python -m pipeline.build delhi  ->  web/data/delhi.json"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import numpy as np

from . import model as m
from . import sources as src

N_SITES = 20
NEAR_KM = 2.0   # radius for "people nearby" and place names
WITHIN_KM = 3.0  # radius for the headline "people near a sensor" figure


def reason(pop_near, dist, vuln, word, road, industry):
    parts = [f"{round(pop_near, -3):,.0f} people within {NEAR_KM:.0f} km"]
    parts.append("no known PM2.5 sensor in the area" if not np.isfinite(dist)
                 else f"nearest known PM2.5 sensor is {dist:.1f} km away")
    if word and vuln >= 0.6:
        parts.append(f"{word} than {vuln:.0%} of the city's grid cells")
    if industry <= 1:
        parts.append("within 1 km of industrial land")
    elif road <= 1:
        parts.append("within 1 km of a major road")
    return "; ".join(parts)


def near_name(places, place_xy, point):
    if not places:
        return "Unnamed area"
    return f"Near {places[int(m.distances(point[None], place_xy)[0].argmin())][2]}"


def place_list(places, place_xy, radius_km):
    """Named places inside the circle for the page's search box. Repeated names get a compass direction."""
    inside = [(q[2], q[0], q[1], x, y) for q, (x, y) in zip(places, place_xy) if np.hypot(x, y) <= radius_km]
    names = [q[0] for q in inside]
    out = {}
    for name, lat, lon, x, y in inside:
        if names.count(name) > 1:
            name += f" ({'north' if y > 0 else 'south'}-{'east' if x > 0 else 'west'})"
        out.setdefault(name, [name, round(lat, 5), round(lon, 5)])
    return sorted(out.values())


def far_by_wealth(pop, vuln, dist):
    """Share of people farther than WITHIN_KM from a sensor, for each quarter of people, richest area first."""
    order = np.argsort(vuln, kind="stable")
    mid = (np.cumsum(pop[order]) - pop[order] / 2) / pop.sum()
    out = []
    for q in range(4):
        cells = order[(mid >= q / 4) & (mid < (q + 1) / 4)]
        total = pop[cells].sum()
        out.append(round(100 * float(pop[cells][dist[cells] > WITHIN_KM].sum() / total), 1) if total else 0.0)
    return out


def prepare(key, city):
    """Everything the optimiser needs, as arrays over grid cells inside the city circle."""
    lat0, lon0 = city["lat"], city["lon"]
    km = lambda lat, lon: m.to_km(lat, lon, lat0, lon0)
    with ThreadPoolExecutor() as pool:  # separate servers, so fetch them side by side
        jobs = [pool.submit(src.population, city), pool.submit(src.wealth, city),
                pool.submit(src.osm, key, city), pool.submit(src.sensors, key, city)]
        cells, w, (roads, industry, places), (sensors, networks) = [j.result() for j in jobs]
    xy = km(cells["lat"], cells["lon"])
    keep = (np.hypot(*xy.T) <= city["radius_km"]) & (cells["pop"].to_numpy() >= 1)
    cells, xy = cells[keep].reset_index(drop=True), xy[keep]
    pop = cells["pop"].to_numpy()

    vuln, vuln_source = m.vulnerability(xy, pop, *((km(w[0].lat, w[0].lon), w[0].rwi, w[1]) if w else ()))
    road_d = m.nearest(xy, km(*roads.T))
    ind_d = m.nearest(xy, km(*industry.T))
    sensor_d = m.nearest(xy, km([s["lat"] for s in sensors], [s["lon"] for s in sensors]))
    return dict(cells=cells, xy=xy, pop=pop, vuln=vuln, vuln_source=vuln_source, road_d=road_d,
                ind_d=ind_d, expo=m.exposure(road_d, ind_d), sensors=sensors, networks=networks,
                sensor_d=sensor_d, between=m.distances(xy, xy), places=places, km=km,
                word=w[2] if w else None)


def build(key, city):
    p = prepare(key, city)
    pop, xy, D = p["pop"], p["xy"], p["between"]
    need = m.need(pop, p["vuln"], p["expo"])
    base = m.coverage(p["sensor_d"])
    picks = m.greedy(need, m.coverage(D), base, N_SITES)
    place_xy = p["km"]([q[0] for q in p["places"]], [q[1] for q in p["places"]])

    sites, dist, used = [], p["sensor_d"].copy(), set()
    for rank, (j, gain) in enumerate(picks, 1):
        name = None
        if p["places"]:
            d = m.distances(xy[[j]], place_xy)[0]
            for i in np.argsort(d):
                if d[i] > NEAR_KM:
                    break
                if p["places"][i][2] not in used:
                    name = p["places"][i][2]
                    used.add(name)
                    break
        dist = np.minimum(dist, D[:, j])
        sites.append({
            "rank": rank, "lat": round(p["cells"].lat[j], 5), "lon": round(p["cells"].lon[j], 5),
            "name": name or near_name(p["places"], place_xy, xy[j]),
            "reason": reason(pop[D[:, j] <= NEAR_KM].sum(), p["sensor_d"][j], p["vuln"][j],
                             p["word"], p["road_d"][j], p["ind_d"][j]),
            "gain_pct": round(100 * gain / need.sum(), 2),
            "people_near_sensor_after": int(pop[dist <= WITHIN_KM].sum())})

    return {
        "key": key, **{k: city[k] for k in ("name", "country", "lat", "lon", "radius_km")},
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sensor_networks": p["networks"], "vulnerability_source": p["vuln_source"], "vulnerability_word": p["word"],
        "assumptions": {"reach_km": m.REACH_KM, "within_km": WITHIN_KM,
                        "w_vulnerability": m.W_VULN, "w_exposure": m.W_EXPO},
        "population": int(pop.sum()),
        "people_near_sensor_now": int(pop[p["sensor_d"] <= WITHIN_KM].sum()),
        "far_by_wealth_pct": far_by_wealth(pop, p["vuln"], p["sensor_d"]) if p["word"] else None,
        "need_covered_now_pct": round(100 * float(need @ base) / need.sum(), 2),
        "sensors": p["sensors"], "sites": sites, "places": place_list(p["places"], place_xy, city["radius_km"]),
        "cell_fields": ["lat", "lon", "population", "vulnerability", "exposure", "unmet_need"],
        "cells": [[round(a, 5), round(b, 5), int(c), round(d, 2), round(e, 2), int(f)] for a, b, c, d, e, f in
                  zip(p["cells"].lat, p["cells"].lon, pop, p["vuln"], p["expo"], need * (1 - base))],
    }


def main():
    cities = json.loads((src.ROOT / "cities.json").read_text(encoding="utf-8"))
    out = src.ROOT / "web" / "data"
    out.mkdir(parents=True, exist_ok=True)
    for key in sys.argv[1:] or cities:
        r = build(key, cities[key])
        (out / f"{key}.json").write_text(json.dumps(r, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        print(f"{r['name']}: {r['population']:,} people, {len(r['cells'])} cells, {len(r['sensors'])} sensors "
              f"({', '.join(r['sensor_networks'])}); near a sensor now: {r['people_near_sensor_now']:,}")
        for s in r["sites"]:
            print(f"{s['rank']:>2}. {s['name']} ({s['lat']}, {s['lon']}) +{s['gain_pct']}%: {s['reason']}")
    # The page's city menu lists every city that has been built.
    index = [{"key": k, "name": c["name"]} for k, c in cities.items() if (out / f"{k}.json").exists()]
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
