"""Download (once) and read the raw data for a city. Everything is cached in data/raw."""
import json
import os
import time
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
import requests
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
HEADERS = {"User-Agent": "sensor-gap/0.1"}
KM_PER_DEG = 111.32
MAJOR_ROADS = {"motorway", "trunk", "primary"}


def bbox(city, pad_km=0.0):
    """(south, west, north, east) around the city's circle."""
    r = city["radius_km"] + pad_km
    dlat = r / KM_PER_DEG
    dlon = r / (KM_PER_DEG * np.cos(np.radians(city["lat"])))
    return city["lat"] - dlat, city["lon"] - dlon, city["lat"] + dlat, city["lon"] + dlon


def _cached(path, fetch):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        content = fetch()
        tmp = path.with_suffix(path.suffix + ".part")
        tmp.write_bytes(content)
        tmp.replace(path)
    return path


def _request(method, url, tries=3, headers=None, **kw):
    """Request with a short wait and retry when the server is busy or briefly down."""
    for attempt in range(1, tries + 1):
        r = requests.request(method, url, headers=HEADERS | (headers or {}), timeout=60, **kw)
        if r.status_code not in (429, 502, 503, 504) or attempt == tries:
            r.raise_for_status()
            return r
        time.sleep(5 * attempt)


def _get(url, **kw):
    return _request("GET", url, **kw)


def population(city):
    """WorldPop 2020 ~1 km cells: DataFrame of lat, lon, pop."""
    iso = city["iso3"]
    name = f"{iso.lower()}_ppp_2020_1km_Aggregated.tif"
    url = f"https://data.worldpop.org/GIS/Population/Global_2000_2020_1km/2020/{iso}/{name}"
    path = _cached(RAW / "worldpop" / name, lambda: _get(url).content)
    s, w, n, e = bbox(city)
    with rasterio.open(path) as src:
        win = from_bounds(w, s, e, n, src.transform).round_offsets().round_lengths()
        a = src.read(1, window=win, masked=True).filled(0)
        rows, cols = np.indices(a.shape)
        lon, lat = rasterio.transform.xy(src.window_transform(win), rows.ravel(), cols.ravel())
    return pd.DataFrame({"lat": np.asarray(lat), "lon": np.asarray(lon), "pop": a.ravel().astype(float)})


def wealth(city):
    """Points with a wealth value (higher = better off), or None. Returns (points, source, comparison word)."""
    if city.get("deprivation") == "canada":
        return canadian_deprivation(city), "Canadian Index of Multiple Deprivation 2021", "more deprived"
    name = city.get("wealth_file")
    if not name:
        return None
    path = RAW / "rwi" / name
    if not path.exists():
        raise FileNotFoundError(f"{path} is missing: download it from "
                                "https://data.humdata.org/dataset/relative-wealth-index")
    s, w, n, e = bbox(city, pad_km=5)
    df = pd.read_csv(path)
    df = df[df.latitude.between(s, n) & df.longitude.between(w, e)]
    df = df.rename(columns={"latitude": "lat", "longitude": "lon"})[["lat", "lon", "rwi"]]
    return df, "Meta Relative Wealth Index", "poorer"


def canadian_deprivation(city):
    """Statistics Canada's situational vulnerability score for each neighbourhood (dissemination area)."""
    s, w, n, e = bbox(city, pad_km=5)
    url = ("https://maps-cartes.services.geo.ca/server2_serveur2/rest/services/StatCan/"
           "multiple_deprivation_2021/MapServer/3/query")

    def fetch():
        r = _get(url, params={
            "where": "1=1", "geometry": f"{w:.4f},{s:.4f},{e:.4f},{n:.4f}", "geometryType": "esriGeometryEnvelope",
            "inSR": 4326, "outSR": 4326, "outFields": "DAUID,Situational_vulnerability_S",
            "maxAllowableOffset": 0.0005, "geometryPrecision": 5, "f": "json"})
        d = r.json()  # the service reports errors inside a 200 response
        if "features" not in d or d.get("exceededTransferLimit"):
            raise RuntimeError(f"Incomplete deprivation data: {d.get('error', 'too many areas')}")
        return r.content

    name = f"{city['lat']}_{city['lon']}_{city['radius_km']}.json"
    return parse_deprivation(json.loads(_cached(RAW / "cimd" / name, fetch).read_text(encoding="utf-8")))


def parse_deprivation(data):
    rows = []
    for f in data["features"]:
        score, rings = f["attributes"]["Situational_vulnerability_S"], (f.get("geometry") or {}).get("rings")
        if score is None or not rings:
            continue
        lon, lat = _centroid(max(rings, key=len))
        rows.append((lat, lon, -score))  # a higher score means more deprived
    return pd.DataFrame(rows, columns=["lat", "lon", "rwi"])


def _centroid(ring):
    p = np.asarray(ring, float)
    o = p[0]
    x, y = (p - o).T
    cross = x[:-1] * y[1:] - x[1:] * y[:-1]
    if abs(cross.sum()) < 1e-12:
        return p.mean(0)
    return o + np.array([((x[:-1] + x[1:]) * cross).sum(), ((y[:-1] + y[1:]) * cross).sum()]) / (3 * cross.sum())


def osm(key, city):
    """(major road vertices, industrial vertices, named places) from OpenStreetMap."""
    b = ",".join(f"{v:.4f}" for v in bbox(city, pad_km=3))
    query = (f'[out:json][timeout:50];(way[highway~"^(motorway|trunk|primary)$"]({b});'
             f'way[landuse=industrial]({b});'
             f'node[place~"^(suburb|neighbourhood|quarter|town|village)$"]({b}););out geom;')

    def fetch():
        r = _request("POST", "https://overpass-api.de/api/interpreter", data={"data": query})
        if "remark" in r.json():  # Overpass reports timeouts inside a 200 response
            raise RuntimeError(r.json()["remark"])
        return r.content

    path = _cached(RAW / "osm" / f"{key}.json", fetch)
    roads, industry, places = [], [], []
    for el in json.loads(path.read_text(encoding="utf-8"))["elements"]:
        tags = el.get("tags", {})
        if el["type"] == "node":
            name = tags.get("name:en") or tags.get("name")
            if name:
                places.append((el["lat"], el["lon"], name))
        elif tags.get("highway") in MAJOR_ROADS:
            roads += _densify(el["geometry"])
        else:
            industry += _densify(el["geometry"])
    return np.array(roads).reshape(-1, 2), np.array(industry).reshape(-1, 2), places


def _densify(geom, step_deg=0.002):
    """Add points along long segments so distance-to-vertex approximates distance-to-line."""
    pts = [(p["lat"], p["lon"]) for p in geom]
    out = pts[:1]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(np.ceil(max(abs(b[0] - a[0]), abs(b[1] - a[1])) / step_deg)))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    return out


def openaq_key():
    if os.environ.get("OPENAQ_API_KEY"):
        return os.environ["OPENAQ_API_KEY"]
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8-sig").splitlines():
            k, _, v = line.partition("=")
            if k.strip() == "OPENAQ_API_KEY":
                return v.strip().strip("\"'") or None
    return None


def parse_openaq(results, max_age_days=30, now=None):
    """Keep fixed PM2.5 locations that have reported within max_age_days."""
    now = now or pd.Timestamp.now(tz="UTC")
    out = []
    for r in results:
        last = (r.get("datetimeLast") or {}).get("utc")
        c = r.get("coordinates") or {}
        if r.get("isMobile") or not last or c.get("latitude") is None or c.get("longitude") is None:
            continue
        if now - pd.Timestamp(last) > pd.Timedelta(days=max_age_days):
            continue
        out.append({"lat": c["latitude"], "lon": c["longitude"],
                    "name": r.get("name") or "Unnamed", "source": "OpenAQ"})
    return out


def parse_sensor_community(readings):
    """Outdoor PM2.5 locations, one per site."""
    sites = {}
    for r in readings:
        loc = r["location"]
        if loc.get("indoor") or not any(v["value_type"] == "P2" for v in r["sensordatavalues"]):
            continue
        sites[loc["id"]] = {"lat": float(loc["latitude"]), "lon": float(loc["longitude"]),
                            "name": f"Sensor.Community {loc['id']}", "source": "Sensor.Community"}
    return list(sites.values())


def sensors(key, city):
    """Existing PM2.5 sensors. Returns (list, names of the networks queried)."""
    s, w, n, e = bbox(city, pad_km=5)
    r = city["radius_km"] + 5
    path = _cached(RAW / "sensors" / f"{key}_sensor_community.json", lambda: _get(
        f"https://data.sensor.community/airrohr/v1/filter/area={city['lat']},{city['lon']},{r}").content)
    found = parse_sensor_community(json.loads(path.read_text(encoding="utf-8")))
    networks = ["Sensor.Community"]

    api_key = openaq_key()
    if api_key:
        def fetch():
            results, page = [], 1
            while True:
                batch = _get("https://api.openaq.org/v3/locations", headers={"X-API-Key": api_key},
                             params={"bbox": f"{w:.4f},{s:.4f},{e:.4f},{n:.4f}", "parameters_id": 2,
                                     "limit": 1000, "page": page}).json()["results"]
                results += batch
                if len(batch) < 1000:
                    return json.dumps(results).encode()
                page += 1
        path = _cached(RAW / "sensors" / f"{key}_openaq.json", fetch)
        found += parse_openaq(json.loads(path.read_text(encoding="utf-8")))
        networks.append("OpenAQ")
    return found, networks
