from itertools import combinations

import numpy as np
import pandas as pd
import pytest

from pipeline import build as b
from pipeline import model as m
from pipeline import sources as src


def value(weight, cover, base, sites):
    best = np.maximum(base, cover[:, list(sites)].max(1))
    return weight @ (best - base)


def test_greedy_meets_its_bound_and_is_nested():
    rng = np.random.default_rng(0)
    for _ in range(20):
        xy = rng.uniform(0, 20, (14, 2))
        w, base = rng.uniform(0, 100, 14), rng.uniform(0, 0.5, 14)
        cover = m.coverage(m.distances(xy, xy))
        picks = m.greedy(w, cover, base, 3)
        got = value(w, cover, base, [j for j, _ in picks])
        best = max(value(w, cover, base, s) for s in combinations(range(14), 3))
        assert got >= (1 - 1 / np.e) * best - 1e-9
        assert np.isclose(got, sum(g for _, g in picks))
        assert m.greedy(w, cover, base, 2) == picks[:2]


def test_greedy_avoids_covered_cells():
    cover = m.coverage(m.distances(*[np.array([[0.0, 0], [30, 0]])] * 2))
    assert m.greedy(np.array([100.0, 10]), cover, np.array([1.0, 0]), 2) == [(1, 10.0)]


def test_poorer_and_more_exposed_cells_need_more():
    assert m.need(100, 1, 0) > m.need(100, 0, 0)
    assert m.need(100, 0, 1) > m.need(100, 0, 0)


def test_poorest_cell_is_most_vulnerable():
    xy = np.array([[0.0, 0], [10, 0], [20, 0]])
    v, _ = m.vulnerability(xy, np.ones(3), xy, np.array([1.0, -1, 0]))
    assert v.tolist() == [0, 1, 0.5]


def test_vulnerability_falls_back_to_density():
    v, label = m.vulnerability(np.zeros((3, 2)), np.array([5.0, 1, 9]))
    assert v.tolist() == [0.5, 0, 1] and "density" in label


def test_projection_matches_known_distance():
    # Connaught Place to Noida Sector 18 is about 13 km
    a = m.to_km([28.6315, 28.5708], [77.2167, 77.3261], 28.6139, 77.2090)
    assert 12 < np.hypot(*(a[0] - a[1])) < 13.5


def test_openaq_drops_stale_mobile_and_incomplete():
    ok = {"name": "A", "coordinates": {"latitude": 1, "longitude": 2}, "isMobile": False,
          "datetimeLast": {"utc": "2026-12-01T00:00:00Z"}}
    rows = [ok, ok | {"datetimeLast": {"utc": "2020-01-01T00:00:00Z"}}, ok | {"isMobile": True},
            ok | {"datetimeLast": None}, ok | {"coordinates": None}]
    assert len(src.parse_openaq(rows, now=pd.Timestamp("2026-12-24", tz="UTC"))) == 1


def test_sensor_community_dedupes_and_skips_indoor():
    def r(i, indoor, kind):
        return {"location": {"id": i, "indoor": indoor, "latitude": "1", "longitude": "2"},
                "sensordatavalues": [{"value_type": kind}]}
    assert len(src.parse_sensor_community([r(1, 0, "P2"), r(1, 0, "P2"), r(2, 1, "P2"), r(3, 0, "temperature")])) == 1


def test_request_retries_busy_server_then_gives_up(monkeypatch):
    calls = []

    def fake(codes):
        def request(*a, **k):
            r = src.requests.Response()
            r.status_code = codes[len(calls)]
            calls.append(r.status_code)
            return r
        return request
    monkeypatch.setattr(src.time, "sleep", lambda s: None)
    monkeypatch.setattr(src.requests, "request", fake([502, 200]))
    assert src._request("GET", "http://x.test").status_code == 200 and calls == [502, 200]
    calls.clear()
    monkeypatch.setattr(src.requests, "request", fake([502, 502, 502]))
    with pytest.raises(src.requests.HTTPError):
        src._request("GET", "http://x.test")
    assert len(calls) == 3
    calls.clear()
    monkeypatch.setattr(src.requests, "request", fake([401]))
    with pytest.raises(src.requests.HTTPError):
        src._request("GET", "http://x.test")
    assert len(calls) == 1


def test_far_by_wealth_splits_people_richest_first():
    vuln = np.array([1.0, 0.0, 0.66, 0.33])
    dist = np.array([9.0, 1.0, 9.0, 1.0])
    assert b.far_by_wealth(np.full(4, 100.0), vuln, dist) == [0.0, 0.0, 100.0, 100.0]


def test_deprivation_flips_sign_finds_centre_and_skips_missing():
    square = [[-79.4, 43.7], [-79.4, 43.8], [-79.3, 43.8], [-79.3, 43.7], [-79.4, 43.7]]
    f = lambda score, rings: {"attributes": {"Situational_vulnerability_S": score}, "geometry": {"rings": rings}}
    d = src.parse_deprivation({"features": [f(1.5, [square]), f(None, [square]), f(1, None)]})
    assert len(d) == 1 and d.rwi[0] == -1.5
    assert np.allclose([d.lat[0], d.lon[0]], [43.75, -79.35])


def test_place_list_keeps_nearby_names_and_tells_repeats_apart():
    places = [(1, 1, "A"), (2, 2, "B"), (3, 3, "A"), (4, 4, "Far")]
    xy = np.array([[1.0, 1], [2, 2], [-3, -3], [99, 0]])
    assert [p[0] for p in b.place_list(places, xy, 25)] == ["A (north-east)", "A (south-west)", "B"]
    assert b.near_name(places, xy, np.array([2.1, 2.0])) == "Near B"


def test_page_asks_for_the_current_css_and_js():
    # Browsers keep old copies, so index.html names each file with a hash of its contents.
    import hashlib
    import pathlib
    web = pathlib.Path(__file__).parent.parent / "web"
    page = (web / "index.html").read_text(encoding="utf8")
    for name in ("style.css", "app.js"):
        digest = hashlib.md5((web / name).read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:8]
        assert f"{name}?v={digest}" in page, f"use {name}?v={digest} in web/index.html"
