"""python -m pipeline.robustness delhi  ->  do the top 10 sites survive different assumptions?"""
import json
import sys

import numpy as np

from . import build as b, model as m, sources as src


def main():
    key = sys.argv[1]
    city = json.loads((src.ROOT / "cities.json").read_text(encoding="utf-8"))[key]
    p = b.prepare(key, city)
    D, cover, base = p["between"], m.coverage(p["between"]), m.coverage(p["sensor_d"])
    need = m.need(p["pop"], p["vuln"], p["expo"])
    pick = lambda w, c, start: [j for j, _ in m.greedy(w, c, start, 10)]
    value = lambda s: need @ (np.maximum(base, cover[:, s].max(1)) - base) / need.sum()
    ref = pick(need, cover, base)
    near = lambda s: int((D[np.ix_(ref, s)].min(0) <= 2).sum())

    rng = np.random.default_rng(0)
    rand = [value(rng.choice(len(need), 10, replace=False)) for _ in range(200)]
    print(f"need newly covered by 10 sites: greedy {value(ref):.1%}, "
          f"random mean {np.mean(rand):.1%}, best of 200 random {np.max(rand):.1%}")
    for wv, we in [(0, 0), (0, 1), (1, 0), (2, 1), (1, 2)]:
        s = pick(m.need(p["pop"], p["vuln"], p["expo"], wv, we), cover, base)
        print(f"vulnerability x{wv}, exposure x{we}: {near(s)}/10 sites within 2 km of a default site")
    for r in (3, 4, 7):
        s = pick(need, m.coverage(D, r), m.coverage(p["sensor_d"], r))
        print(f"sensor reach {r} km: {near(s)}/10 sites within 2 km of a default site")


if __name__ == "__main__":
    main()
