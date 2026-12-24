# Where should the next air sensor go?

Pick a city, see where its PM2.5 sensors are and where its people are, and get a ranked list of
where the next sensors should go, each with a reason.

GenHacks 2026, Healthcare & Environmental track. **Status: in progress.** The pipeline and map run for Delhi and Toronto.

## Run it

    python -m venv .venv
    .venv\Scripts\activate
    pip install -r requirements.txt
    python -m pipeline.build              # every city in cities.json, into web/data
    python -m pipeline.robustness delhi   # do the picks survive other assumptions?
    python -m pytest
    python -m http.server 8123 --directory web   # then open http://localhost:8123

Put a free [OpenAQ](https://explore.openaq.org/register) key in `.env` as `OPENAQ_API_KEY=...`. Without it, only
Sensor.Community sensors are counted and most cities look far emptier than they are.
Download the wealth file named in `cities.json` from
[HDX](https://data.humdata.org/dataset/relative-wealth-index) into `data/raw/rwi/`. Other data downloads itself.

## Method

1. Split the city into WorldPop's grid cells of roughly 1 km.
2. Score each cell: `need = population x (1 + vulnerability) x (1 + exposure)`. Vulnerability is the cell's
   wealth rank within the city (population density where no wealth data exists). Exposure is closeness to major
   roads or industrial land.
3. Coverage fades in a straight line from full at a sensor to zero at 5 km.
4. Repeatedly add the site that covers the most unmet need. This is greedy facility location: it achieves at
   least 1 - 1/e (about 63%) of the best possible improvement.

## Limitations

- The 5 km reach and both weights are our assumptions, not measured values.
- Only fixed sensors that reported in the 30 days before the data was fetched count as existing. Low-cost and
  reference-grade sensors are treated alike.
- Exposure is a proxy. We do not measure or predict pollution at unmonitored places.
- "No known sensor" means none in the networks we query, not that none exists.
- Population is a modelled 2020 estimate. Wealth values are modelled too.
- Sites are grid cells about 1 km wide, not addresses; power, access and security need local checks.

## Prior work

The idea comes from published research on optimal and equitable sensor placement. This project aims to make it
usable for cities that research did not cover. *TODO: full citations, and sources for every statistic we quote.*

## Data and tools

- Sensors: OpenAQ, Sensor.Community
- Population: WorldPop 2020 (CC BY 4.0)
- Wealth: Meta Relative Wealth Index (CC BY-NC 4.0, non-commercial)
- Roads, industry, place names: © OpenStreetMap contributors (ODbL)
- Map: Leaflet, OpenStreetMap tiles
- Python, NumPy, pandas, Rasterio, Requests, pytest
- Built with Claude Code
