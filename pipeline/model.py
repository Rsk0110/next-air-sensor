"""Score need per grid cell, then choose sensor sites by greedy maximum coverage.

need(cell)     = population * (1 + W_VULN * vulnerability) * (1 + W_EXPO * exposure)
coverage(d)    = max(0, 1 - d / REACH_KM)
objective(S)   = sum over cells of need * best coverage from any sensor in S

The objective is monotone and submodular (facility location), so greedy selection adds
at least (1 - 1/e), about 63%, of the improvement the best possible set of N sites could add.
"""
import numpy as np

REACH_KM = 5.0    # a sensor says nothing about air further away than this
W_VULN = 1.0      # the poorest cell counts up to twice as much as the richest
W_EXPO = 1.0      # a cell on a major road or industrial site counts up to twice as much
EXPO_SCALE_KM = 1.0
KM_PER_DEG = 111.32


def to_km(lat, lon, lat0, lon0):
    """Local flat projection; error is negligible at city scale."""
    return np.column_stack([
        (np.asarray(lon, float) - lon0) * KM_PER_DEG * np.cos(np.radians(lat0)),
        (np.asarray(lat, float) - lat0) * KM_PER_DEG])


def distances(a, b):
    return np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).sum(-1))


def nearest(a, b, chunk=200):
    """Distance from each point in a to its nearest point in b (inf if b is empty)."""
    if len(b) == 0:
        return np.full(len(a), np.inf)
    return np.concatenate([distances(a[i:i + chunk], b).min(1) for i in range(0, len(a), chunk)])


def rank01(x):
    """Percentile rank in 0..1, ties averaged."""
    x = np.asarray(x, float)
    if len(x) < 2:
        return np.zeros(len(x))
    s = np.sort(x)
    return (np.searchsorted(s, x, "left") + np.searchsorted(s, x, "right") - 1) / 2 / (len(x) - 1)


def vulnerability(cells_km, pop, wealth_km=None, rwi=None):
    """0 = richest cell, 1 = poorest. Falls back to population density without wealth data."""
    if wealth_km is None or len(wealth_km) == 0:
        return rank01(pop), "population density, as no wealth data is loaded for this city"
    d = distances(cells_km, wealth_km)
    k = min(4, len(wealth_km))
    idx = np.argpartition(d, k - 1, axis=1)[:, :k]
    w = 1 / (np.take_along_axis(d, idx, 1) + 0.1) ** 2
    est = (w * np.asarray(rwi)[idx]).sum(1) / w.sum(1)
    return 1 - rank01(est), "Meta Relative Wealth Index"


def exposure(road_km, industry_km):
    """1 at a major road or industrial site, fading with distance."""
    return np.exp(-np.minimum(road_km, industry_km) / EXPO_SCALE_KM)


def need(pop, vuln, expo, w_vuln=W_VULN, w_expo=W_EXPO):
    return pop * (1 + w_vuln * vuln) * (1 + w_expo * expo)


def coverage(d, reach=REACH_KM):
    return np.clip(1 - d / reach, 0, None)


def greedy(weight, cover, base, n):
    """Pick up to n columns of cover (cells x candidate sites), given coverage already in place.

    Returns [(site, gain), ...] in pick order. The first k picks are the answer for n = k.
    """
    cur, picks = base.copy(), []
    for _ in range(n):
        gain = weight @ np.maximum(cover - cur[:, None], 0)
        j = int(gain.argmax())
        if gain[j] <= 0:
            break
        picks.append((j, float(gain[j])))
        cur = np.maximum(cur, cover[:, j])
    return picks
