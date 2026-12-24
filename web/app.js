"use strict";
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString("en");
const KM = 111.32;
const HALF = 1 / 240; // half a WorldPop cell, in degrees
const PEOPLE = { cuts: [2500, 5000, 10000, 20000, 40000], colors: ["#ece8fc", "#d0c7f7", "#ab9cf0", "#8570e6", "#5f41cf", "#3a2391"] };
const NEED = { cuts: [5000, 10000, 20000, 40000, 70000], colors: ["#fdebdf", "#fbd0b5", "#f7a978", "#ec7a3a", "#c2500f", "#7d2f05"] };
const color = (scale, v) => scale.colors[scale.cuts.filter(c => v >= c).length];

const state = { view: "compare", n: 10, active: null, city: null };
let request = 0;

function makeMap(id) {
  const map = L.map(id, { preferCanvas: true, zoomSnap: 0.25, zoomControl: id === "map-a" });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 17, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  map.cells = L.featureGroup().addTo(map);
  map.marks = L.featureGroup().addTo(map);
  return map;
}
const mapA = makeMap("map-a"), mapB = makeMap("map-b");
let syncing = false;
for (const [from, to] of [[mapA, mapB], [mapB, mapA]]) {
  from.on("move", () => {
    if (syncing || state.view !== "compare") return;
    syncing = true;
    to.setView(from.getCenter(), from.getZoom(), { animate: false });
    syncing = false;
  });
}

// Names come from OpenStreetMap and sensor networks, so everything goes in as text, never HTML.
function el(tag, text, ...children) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  node.append(...children);
  return node;
}
const card = (title, ...lines) => el("div", null, el("b", title), ...lines.map(l => el("div", l)));

function distKm(a, b) {
  return Math.hypot((a.lat - b.lat) * KM, (a.lon - b.lon) * KM * Math.cos(state.city.lat * Math.PI / 180));
}

/** Same coverage rule as pipeline/model.py, so the map can respond to the slider. */
function unmet(sites) {
  const { cells, sensors, assumptions: { reach_km } } = state.city;
  const all = [...sensors, ...sites];
  return cells.map(c => {
    let best = 0;
    for (const s of all) best = Math.max(best, 1 - distKm(c, s) / reach_km);
    return c.need * (1 - best);
  });
}

function drawCells(map, values, scale, describe) {
  map.cells.remove();
  map.cells = L.featureGroup();
  state.city.cells.forEach((c, i) => {
    L.rectangle([[c.lat - HALF, c.lon - HALF], [c.lat + HALF, c.lon + HALF]],
      { stroke: false, fillColor: color(scale, values[i]), fillOpacity: 0.8, index: i }).addTo(map.cells);
  });
  map.cells.bindTooltip(layer => describe(layer.options.index), { sticky: true }).addTo(map).bringToBack();
}

function drawSensors(map, withReach) {
  for (const s of state.city.sensors) {
    if (withReach) L.circle([s.lat, s.lon], { radius: state.city.assumptions.reach_km * 1000, color: "#257de0",
      weight: 1, fillOpacity: 0.16, interactive: false }).addTo(map.marks);
  }
  for (const s of state.city.sensors) {
    L.circleMarker([s.lat, s.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#257de0", fillOpacity: 1 })
      .bindTooltip(() => card(s.name, `Existing PM2.5 sensor, ${s.source}`)).addTo(map.marks);
  }
}

function drawSites(sites) {
  for (const s of [...sites].reverse()) {
    const icon = L.divIcon({ className: "", iconSize: [26, 26], html: `<div class="pin${s.rank === state.active ? " active" : ""}">${Number(s.rank)}</div>` });
    L.marker([s.lat, s.lon], { icon, title: s.name, alt: `Suggested site ${s.rank}`, zIndexOffset: s.rank === state.active ? 1000 : -s.rank })
      .on("click", () => select(s.rank, true)).addTo(mapA.marks);
  }
}

function legend(node, title, scale, keys = []) {
  node.replaceChildren(el("b", title));
  if (scale) {
    const short = v => v >= 1000 ? `${v / 1000}k` : v;
    node.append(Object.assign(el("div", null, ...scale.colors.map((c, i) => {
      const swatch = el("i"); swatch.style.background = c;
      return el("span", null, swatch, i ? `${short(scale.cuts[i - 1])}+` : "0");
    })), { className: "ramp" }));
  }
  for (const [c, label] of keys) {
    const dot = el("i"); dot.style.background = c;
    node.append(Object.assign(el("div", null, dot, label), { className: "key" }));
  }
}

function select(rank, fromMap) {
  state.active = rank;
  render();
  const s = state.city.sites[rank - 1];
  if (fromMap) $("sites").querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  else mapA.panTo([s.lat, s.lon]);
}

function render() {
  const c = state.city, compare = state.view === "compare";
  const sites = compare ? [] : c.sites.slice(0, state.n);
  $("view-compare").setAttribute("aria-pressed", compare);
  $("view-recommend").setAttribute("aria-pressed", !compare);
  $("recommend").hidden = compare;
  $("compare-text").hidden = $("wrap-b").hidden = !compare;
  mapA.invalidateSize({ pan: false });
  mapB.invalidateSize({ pan: false });

  const near = sites.length ? sites.at(-1).people_near_sensor_after : c.people_near_sensor_now;
  $("share").textContent = `${(100 * near / c.population).toFixed(1)}%`;
  $("share-text").textContent = `of people here ${sites.length ? "would " : ""}live within ${c.assumptions.within_km} km of a known PM2.5 sensor: `
    + `${fmt(near)} of ${fmt(c.population)}.` + (sites.length ? ` Today it is ${(100 * c.people_near_sensor_now / c.population).toFixed(1)}%.` : "");

  mapA.marks.clearLayers();
  mapB.marks.clearLayers();
  const people = i => [`${fmt(c.cells[i].population)} people in this cell`];
  if (compare) {
    mapA.cells.clearLayers();
    drawSensors(mapA, true);
    drawCells(mapB, c.cells.map(x => x.population), PEOPLE, i => card(...people(i)));
    legend($("legend-a"), "Where the sensors are", null, [["#257de0", `Sensor, with its ${c.assumptions.reach_km} km reach`]]);
    legend($("legend-b"), "Where the people are (per 1 km cell)", PEOPLE);
  } else {
    const left = unmet(sites);
    drawCells(mapA, left, NEED, i => card(`${fmt(left[i])} unmet need`, ...people(i),
      c.has_wealth ? `Poorer than ${Math.round(100 * c.cells[i].vulnerability)}% of cells` : "No wealth data here"));
    drawSensors(mapA, false);
    drawSites(sites);
    legend($("legend-a"), "Unmet need (weighted people per cell)", NEED, [["#257de0", "Existing sensor"], ["#191919", "Suggested site"]]);
  }

  $("n-label").textContent = `${state.n} sensor${state.n === 1 ? "" : "s"}`;
  $("csv").disabled = !state.n;
  $("sites").replaceChildren(...sites.map(s => {
    const b = el("button", null, Object.assign(el("span", s.rank), { className: "pin" }), el("span", null, el("b", s.name), el("small", s.reason)));
    b.type = "button";
    b.dataset.rank = s.rank;
    if (s.rank === state.active) b.setAttribute("aria-current", "true");
    b.onclick = () => { select(s.rank); $("sites").querySelector(`[data-rank="${s.rank}"]`).focus({ preventScroll: true }); };
    return el("li", null, b);
  }));
}

function downloadCsv() {
  // Quote every cell, and defuse names a spreadsheet would run as a formula.
  const q = v => `"${(typeof v === "string" ? v.replace(/^[=+\-@\t\r]/, "'$&") : String(v)).replaceAll('"', '""')}"`;
  const keys = ["rank", "name", "lat", "lon", "reason"];
  const rows = [keys, ...state.city.sites.slice(0, state.n).map(s => keys.map(k => s[k]))];
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: `${state.city.key}-sensor-sites.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getJson(path) {
  const r = await fetch(path, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

function showNotice(text) { $("notice").textContent = text; $("notice").hidden = !text; }

async function load(key) {
  const mine = ++request;
  const c = await getJson(`data/${key}.json`);
  if (mine !== request) return; // a newer choice won
  const a = c.assumptions;
  c.has_wealth = c.vulnerability_source.includes("Wealth");
  c.cells = c.cells.map(row => {
    const o = Object.fromEntries(c.cell_fields.map((f, i) => [f, row[i]]));
    o.need = o.population * (1 + a.w_vulnerability * o.vulnerability) * (1 + a.w_exposure * o.exposure);
    return o;
  });
  state.city = c;
  state.active = null;
  $("n").max = c.sites.length;
  state.n = Math.min(state.n, c.sites.length);
  $("n").value = state.n;
  showNotice(c.sensor_networks.includes("OpenAQ") ? "" :
    `Incomplete: this only counts ${c.sensor_networks.join(", ")} sensors. Government monitors are missing, so the real gap is smaller.`);
  $("method").textContent = `Each 1 km cell is scored by population, raised by up to ${1 + a.w_vulnerability}x for vulnerability (${c.vulnerability_source}) `
    + `and up to ${1 + a.w_exposure}x for closeness to major roads or industry. A sensor’s usefulness fades to zero at ${a.reach_km} km. `
    + `Sites are then picked one at a time, each covering the most need still unmet. The weights and reach are assumptions, `
    + `and this does not measure pollution. Population is a 2020 estimate from WorldPop. Sensors: ${c.sensor_networks.join(", ")}. `
    + `Data built ${c.generated.slice(0, 10)}.`;
  render();
  fit();
}

function fit() {
  const c = state.city, r = c.radius_km / KM, k = Math.cos(c.lat * Math.PI / 180);
  mapA.fitBounds([[c.lat - r, c.lon - r / k], [c.lat + r, c.lon + r / k]], { animate: false });
  mapB.setView(mapA.getCenter(), mapA.getZoom(), { animate: false });
}

function setView(view) {
  if (view === state.view) return;
  state.view = view;
  if (state.city) { render(); fit(); }
}
const fail = e => { console.error(e); showNotice("Could not load the city data. Run the pipeline, then reload this page."); };

$("view-compare").onclick = () => setView("compare");
$("view-recommend").onclick = () => setView("recommend");
$("n").oninput = e => { state.n = +e.target.value; if (state.active > state.n) state.active = null; render(); };
$("csv").onclick = downloadCsv;
$("city").onchange = e => load(e.target.value).catch(fail);

getJson("data/index.json").then(cities => {
  $("city").replaceChildren(...cities.map(c => new Option(c.name, c.key)));
  return load(cities[0].key);
}).catch(fail);
