# Devpost page

Copy each part into the matching box on Devpost.

**Project name:** Next Air Sensor

**Elevator pitch:** A map that shows who lives far from an air quality sensor, and picks where the next ones should go, with a reason for each.

**Track:** Healthcare & Environmental

**Try it out:** https://rsk0110.github.io/next-air-sensor/ and https://github.com/Rsk0110/next-air-sensor

**Video:** https://youtu.be/6yatJCWrFN4

**Built with:** python, numpy, pandas, rasterio, requests, pytest, javascript, html, css, leaflet, openaq, sensor.community, worldpop, openstreetmap, github-pages, three.js, gsap, puppeteer, ffmpeg, claude-code

## Inspiration

Dirty air harms health, but a city can only act on air it measures. I'm Indian and I study in Canada, so I looked at one city in each country and asked a simple question: who lives far from an air quality sensor?

Around Delhi I found 79 working sensors, yet about 7.8 million of 25.2 million people live more than 3 km from one. In the poorest areas it's an estimated 41% of people. In the richest, it's 26%. Toronto shows a similar pattern: 58% in the most deprived areas and 42% in the least deprived.

## What it does

Next Air Sensor helps cities, community groups and researchers decide where to put their next sensors.

- **Best sites:** ranks the best places for new sensors and gives a plain reason for each one.
- **Add one by one:** shows the unmet need fading as each sensor is added.
- **Check your area:** type a neighbourhood to see how far it is from a sensor.
- **Beat the tool:** place five sensors yourself and compare your score with the tool's.
- **Compare:** see where the sensors are next to where the people are.
- **Download:** save the list of sites as a CSV file.

Ten well-placed sensors would bring about 3.8 million more people in and around Delhi within 3 km of one. In Toronto, ten would reach about 1 million more.

## How I built it

A Python pipeline splits each city into squares about 1 km wide. Each square gets a need score:

`need = people × (1 + vulnerability) × (1 + closeness to traffic or industry)`

A sensor's coverage fades to zero at 5 km. The tool adds the site that covers the most unmet need, then repeats. This is called greedy facility location, and it always gets at least 63% of the best possible improvement.

The map is plain HTML, CSS and JavaScript with Leaflet, and it runs on GitHub Pages with no server. The same code runs on both cities.

The data comes from OpenAQ, Sensor.Community, WorldPop, Meta's Relative Wealth Index, Statistics Canada and OpenStreetMap.

I built the project with Claude Code, an AI coding tool, which I used for the code, the page, and the video's animation and music. The city shapes, numbers and screenshots in the video come from the real tool and its data.

## Challenges

- **Missing sensors make a city look worse than it is.** Counting only one sensor network left out government monitors. Adding OpenAQ gave a much fairer picture.
- **Each country measures poverty differently.** Delhi uses modelled wealth and Toronto uses a government deprivation index, so the scores can't be compared between the two cities. The page says so.
- **Some choices are mine.** The 5 km range and the weights are assumptions. I tested other values, and at least 7 of the top 10 sites stayed close to the same places.

## Accomplishments

- It's live, free and works for two cities in different countries.
- Every suggestion comes with a reason, so people can check it and question it.
- The page is open about what the tool can't do.

## What I learned

Even a city with dozens of sensors can leave millions of people far from one. I also learned that researchers have studied sensor placement for years, including in Delhi. What this project adds is a simple public map that chooses the sites, explains each one, and runs the same open code in different countries. The earlier work is credited in the README.

## What's next

- Add more cities, especially where there's little monitoring.
- Ask local groups which suggested sites are practical, since power, access and permission need checking on the ground.
- Let people change the weights to match what their community cares about.

## What it can't tell you

It doesn't measure or predict pollution. It only counts sensors on OpenAQ and Sensor.Community, so others may exist. Population and wealth figures are estimates.
