# Where should the next air sensor go?

Pick a city, see where its PM2.5 sensors are and where its people are, and get a ranked list of
where the next sensors should go, each with a reason.

**[Open the live map](https://rsk0110.github.io/next-air-sensor/)** | **[Watch the 2-minute video](https://youtu.be/6yatJCWrFN4)**

GenHacks 2026, Healthcare & Environmental track. The pipeline and map run for Delhi and Toronto.

## The problem

- Health damage from PM2.5 cost an estimated $8.1 trillion in 2019, equal to 6.1% of world GDP, adjusted for
  purchasing power ([World Bank](https://openknowledge.worldbank.org/handle/10986/36501)).
- A third of countries, home to nearly a billion people, show no evidence of government air quality monitoring
  ([OpenAQ 2026](https://www.ccacoalition.org/resources/open-air-quality-data-global-landscape-2026)).
- Asia and Africa account for 92.7% of life-years lost to air pollution, but only 6.8% and 3.7% of their governments
  gave citizens fully open air quality data
  ([AQLI 2023](https://epic.uchicago.edu/news/air-pollution-and-its-threat-to-health-are-unequally-spread-throughout-the-world-and-so-are-the-opportunities-to-combat-it/)).
- In California, low-cost sensors were scarcer in census tracts with lower socioeconomic status, more minority residents
  and higher PM2.5 ([Sun et al. 2022](https://doi.org/10.2105/AJPH.2021.306603)).

Our own result for Delhi, on data fetched on 24 December 2026: 79 known sensors in and around the city, yet about
7.8 million of 25.2 million people live more than 3 km from one. By our estimate that is 41% of people in the poorest
quarter by area wealth, against 26% in the richest. Toronto shows a similar pattern: 58% in the most deprived quarter
of areas against 42% in the least deprived.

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
   wealth or deprivation rank within the city (population density where neither is loaded). Exposure is closeness to major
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
- Delhi and Toronto use different wealth measures, so their vulnerability scores can't be compared with each other.
- Population is a modelled 2020 estimate. Wealth values are modelled too.
- Sites are grid cells about 1 km wide, not addresses; power, access and security need local checks.

## Prior work

We did not invent this idea. Sensor placement, including equitable placement, is an established research topic:

- [Kelp et al. 2023](https://doi.org/10.1029/2023GH000834), *GeoHealth*: optimal and equitable PM2.5 sensor
  placement in St. Louis, Houston, Boston and Buffalo.
- [Robinson, Franklin and Roberts 2022](https://ideas.repec.org/a/taf/raagxx/v112y2022i8p2152-2173.html), *Annals of
  the AAG*: spatial optimisation and equity trade-offs for sensors in Newcastle upon Tyne, UK.
- [Verghese 2023](https://ir.iitd.ac.in/bitstreams/bbf7dded-476b-493f-adc8-e144e5016f63/download), IIT Delhi PhD
  thesis: optimal expansion of an air quality monitoring network, with Delhi as the setting.
- [IIT Kanpur study, 2024](https://amt.copernicus.org/articles/17/1651/2024/), *Atmospheric Measurement
  Techniques*: placing hybrid networks of reference monitors and low-cost sensors.
- [Lin et al. 2025](https://doi.org/10.1016/j.apgeog.2025.103606), *Applied Geography*: "Optimizing air pollution
  sensing for social and environmental justice".

Existing tools:

- [AQ-NEST](https://urbanemissions.info/tools/aqnest-network-evaluation-siting-tool/) (UrbanEmissions): evaluates
  networks in India and worldwide. You place the sites yourself; it does not choose them for you.
- [SensorGap](https://devpost.com/software/sensorgap): a New York City map that picks where new sensors help.
- [FairAir](https://www.ischool.berkeley.edu/projects/2019/fairair-filling-gaps-air-pollution-monitoring)
  (UC Berkeley): predicts pollution where sensors are sparse and recommends sites.
- [Where should the air monitors go?](https://chicagoaqi.com/) (Neighbors for Environmental Justice): collects
  residents' suggested monitor locations in Chicago.
- [Chama](https://pypi.org/project/chama/) (Sandia): a general Python library for sensor placement optimisation.

What this project adds is a simple public map that chooses and ranks the sites itself, gives a plain reason for each,
and runs the same open pipeline on cities in different countries.

## Data and tools

- Sensors: OpenAQ, Sensor.Community
- Population: WorldPop 2020 (CC BY 4.0)
- Wealth, Delhi: Meta Relative Wealth Index (CC BY-NC 4.0, non-commercial)
- Deprivation, Toronto: [Canadian Index of Multiple Deprivation 2021](https://open.canada.ca/data/en/dataset/2320cabe-7fd8-43c8-9323-f8e6ff46fc87),
  situational vulnerability score, Statistics Canada (Open Government Licence - Canada)
- Roads, industry, place names: © OpenStreetMap contributors (ODbL)
- Map: Leaflet, OpenStreetMap tiles
- Python, NumPy, pandas, Rasterio, Requests, pytest
- Built with Claude Code
