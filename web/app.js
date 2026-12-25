"use strict";
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString("en");
const KM = 111.32;
const HALF = 1 / 240; // half a WorldPop cell, in degrees
const PEOPLE = { cuts: [2500, 5000, 10000, 20000, 40000], colors: ["#ece8fc", "#d0c7f7", "#ab9cf0", "#8570e6", "#5f41cf", "#3a2391"] };
const NEED = { cuts: [5000, 10000, 20000, 40000, 70000], colors: ["#fdebdf", "#fbd0b5", "#f7a978", "#ec7a3a", "#c2500f", "#7d2f05"] };
const color = (scale, v) => scale.colors[scale.cuts.filter(c => v >= c).length];

const state = { view: "recommend", n: 10, active: null, city: null, mine: [], you: null };
const TRIES = 5;
let request = 0;

function makeMap(id) {
  const map = L.map(id, { preferCanvas: true, scrollWheelZoom: false, zoomSnap: 0.25, zoomControl: id === "map-a" });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 17, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  map.cells = L.featureGroup().addTo(map);
  map.marks = L.featureGroup().addTo(map);
  // The map sits in a scrolling page, so the wheel zooms only after a click on it.
  map.on("click", () => map.scrollWheelZoom.enable());
  map.on("mouseout", () => map.scrollWheelZoom.disable());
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

/** What a set of sites adds: need newly covered, and people newly within 3 km. */
function impact(sites) {
  const { cells, sensors, assumptions: { reach_km, within_km } } = state.city;
  let need = 0, people = 0, total = 0;
  for (const c of cells) {
    let old = Infinity, now = Infinity;
    for (const s of sensors) old = Math.min(old, distKm(c, s));
    for (const s of sites) now = Math.min(now, distKm(c, s));
    const covered = d => Math.max(0, 1 - d / reach_km);
    need += c.need * Math.max(0, covered(now) - covered(old));
    total += c.need * (1 - covered(old));
    if (old > within_km && now <= within_km) people += c.population;
  }
  return { need: need / total, people };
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
    if (withReach) L.circle([s.lat, s.lon], { radius: state.city.assumptions.reach_km * 1000, color: "#1f6fd0",
      weight: 1, fillOpacity: 0.16, interactive: false }).addTo(map.marks);
  }
  for (const s of state.city.sensors) {
    L.circleMarker([s.lat, s.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#1f6fd0", fillOpacity: 1 })
      .bindTooltip(() => card(s.name, `Existing PM2.5 sensor, ${s.source}`)).addTo(map.marks);
  }
}

function drawMine() {
  state.mine.forEach((s, i) => {
    const icon = L.divIcon({ className: "", iconSize: [26, 26], html: `<div class="pin mine">${i + 1}</div>` });
    L.marker([s.lat, s.lon], { icon, interactive: false, alt: `Your sensor ${i + 1}`, zIndexOffset: 2000 }).addTo(mapA.marks);
  });
}

function place(point) {
  if (state.view !== "play" || !state.city || state.mine.length >= TRIES) return;
  // Snap to the grid the tool chooses from, so both sides play by the same rules.
  const spot = { lat: point.lat, lon: point.lng };
  const cell = state.city.cells.reduce((a, b) => distKm(a, spot) <= distKm(b, spot) ? a : b);
  if (distKm(cell, spot) > 1) return void ($("play-text").textContent = "That spot is outside the area. Click somewhere on the coloured squares.");
  if (state.mine.includes(cell)) return void ($("play-text").textContent = "You already have a sensor there. Try another spot.");
  state.mine.push(cell);
  render();
}

function renderChallenge() {
  const left = TRIES - state.mine.length, done = !left;
  $("undo").disabled = $("again").disabled = !state.mine.length;
  $("undo").hidden = done;
  $("score").hidden = !done;
  if (!done) {
    $("play-title").textContent = state.mine.length ? `${left} sensor${left > 1 ? "s" : ""} left` : `Can you place ${TRIES} sensors better than the tool?`;
    $("play-text").textContent = "Click the map to place a sensor. Darker squares have more unmet need, and each sensor helps up to "
      + `${state.city.assumptions.reach_km} km around it.`;
    return;
  }
  const you = impact(state.mine), tool = impact(state.city.sites.slice(0, TRIES)), pct = v => `${(100 * v).toFixed(1)}%`;
  const ratio = you.need / tool.need;
  $("play-title").textContent = ratio > 1.0005 ? "You beat the tool!" : ratio > .9995 ? "It’s a draw!" : `You covered ${Math.floor(100 * ratio)}% as much need as the tool`;
  $("play-text").textContent = ratio > 1.0005 ? "It can happen. The tool picks one site at a time, which is quick but not always perfect."
    : "Your sensors are green and the tool’s are black. The winner is whoever covers more unmet need.";
  $("need-you").textContent = pct(you.need);
  $("need-tool").textContent = pct(tool.need);
  $("people-you").textContent = fmt(you.people);
  $("people-tool").textContent = fmt(tool.people);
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

/** "A; b; c" from the pipeline, as a headline and a supporting line. */
function reasons(site) {
  const [first, ...rest] = site.reason.split("; ");
  const line = rest.join(", ");
  return [first, line[0].toUpperCase() + line.slice(1)];
}

function select(rank, fromMap) {
  state.active = rank;
  render();
  const s = state.city.sites[rank - 1];
  if (fromMap) $("sites").querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  else mapA.panInside([s.lat, s.lon], { paddingTopLeft: [150, 170], paddingBottomRight: [150, 40] });
  mapA.openPopup(card(`${s.rank}. ${s.name}`, ...reasons(s)), [s.lat, s.lon], { offset: [0, -8], autoPan: fromMap === true, maxWidth: 240 });
}

function render() {
  const c = state.city, compare = state.view === "compare", playing = state.view === "play";
  const finished = playing && state.mine.length === TRIES;
  const sites = compare ? [] : playing ? state.mine : c.sites.slice(0, state.n);
  $("view-compare").setAttribute("aria-pressed", compare);
  $("view-play").setAttribute("aria-pressed", playing);
  $("view-recommend").setAttribute("aria-pressed", !compare && !playing);
  $("recommend").hidden = compare || playing;
  $("challenge").hidden = !playing;
  $("map").classList.toggle("placing", playing && !finished);
  $("compare-text").hidden = $("wrap-b").hidden = !compare;
  mapA.invalidateSize({ pan: false });
  mapB.invalidateSize({ pan: false });

  const near = !sites.length ? c.people_near_sensor_now
    : playing ? c.people_near_sensor_now + impact(sites).people : sites.at(-1).people_near_sensor_after;
  $("share").textContent = `${(100 * near / c.population).toFixed(1)}%`;
  $("bar-now").style.width = `${100 * c.people_near_sensor_now / c.population}%`;
  $("bar-after").style.width = `${100 * near / c.population}%`;
  $("share-text").textContent = `of people here ${sites.length ? "would " : ""}live within ${c.assumptions.within_km} km of a known PM2.5 sensor: `
    + `${(near / 1e6).toFixed(1)} of ${(c.population / 1e6).toFixed(1)} million.` + (sites.length ? ` Today it is ${(100 * c.people_near_sensor_now / c.population).toFixed(1)}%.` : "");

  mapA.marks.clearLayers();
  mapB.marks.clearLayers();
  if (state.you) L.marker([state.you.lat, state.you.lon], { icon: L.divIcon({ className: "", iconSize: [20, 20], iconAnchor: [10, 24], html: '<div class="you"></div>' }), alt: state.you.name, title: state.you.name, zIndexOffset: 3000 }).addTo(mapA.marks);
  const people = i => [`${fmt(c.cells[i].population)} people in this cell`];
  if (compare) {
    mapA.cells.clearLayers();
    drawSensors(mapA, true);
    drawCells(mapB, c.cells.map(x => x.population), PEOPLE, i => card(...people(i)));
    legend($("legend-a"), "Where the sensors are", null, [["#1f6fd0", `Sensor, with its ${c.assumptions.reach_km} km reach`]]);
    legend($("legend-b"), "Where the people are (per 1 km cell)", PEOPLE);
  } else {
    const left = unmet(finished ? [] : sites); // the final comparison starts from today's map
    drawCells(mapA, left, NEED, i => card(`${fmt(left[i])} unmet need`, ...people(i),
      c.vulnerability_word ? `${c.vulnerability_word[0].toUpperCase()}${c.vulnerability_word.slice(1)} than ${Math.round(100 * c.cells[i].vulnerability)}% of cells` : "No wealth data here"));
    drawSensors(mapA, false);
    if (!playing) drawSites(sites);
    if (finished) drawSites(c.sites.slice(0, TRIES));
    if (playing) drawMine();
    legend($("legend-a"), "Unmet need: people, weighted by risk", NEED, [["#1f6fd0", "Existing sensor"], ...(!playing || finished ? [["#1d1a16", playing ? "The tool’s site" : "Suggested site"]] : []), ...(playing ? [["#087a55", "Your sensor"]] : [])]);
  }
  if (playing) return renderChallenge();

  $("n-label").textContent = `${state.n} sensor${state.n === 1 ? "" : "s"}`;
  $("csv").disabled = !state.n;
  $("sites").replaceChildren(...sites.map(s => {
    const b = el("button", null, Object.assign(el("span", s.rank), { className: "pin" }), el("span", null, el("b", s.name), el("em", reasons(s)[0]), el("small", reasons(s)[1])));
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

const cities = {};
function getCity(key) {
  return cities[key] ??= getJson(`data/${key}.json`).then(prepare).catch(e => { delete cities[key]; throw e; });
}

function prepare(c) {
  const a = c.assumptions;
  c.places = c.places.map(([name, lat, lon]) => ({ name, lat, lon }));
  c.cells = c.cells.map(row => {
    const o = Object.fromEntries(c.cell_fields.map((f, i) => [f, row[i]]));
    o.need = o.population * (1 + a.w_vulnerability * o.vulnerability) * (1 + a.w_exposure * o.exposure);
    return o;
  });
  return c;
}

async function load(key) {
  const mine = ++request;
  const c = await getCity(key);
  if (mine !== request) return; // a newer choice won
  const a = c.assumptions;
  stop();
  mapA.closePopup();
  state.city = c;
  state.mine = [];
  clearArea();
  $("area").value = "";
  $("areas").replaceChildren(...c.places.map(p => new Option("", p.name)));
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
  for (const b of document.querySelectorAll(".switch button")) b.setAttribute("aria-pressed", b.value === key);
  tellStory(c);
  fit(); // the map needs a view before drawing, or Leaflet stacks the cells over the sensors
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
  stop();
  mapA.closePopup();
  state.view = view;
  if (state.city) { render(); fit(); }
}
const fail = e => { console.error(e); showNotice("Could not load the city data. Run the pipeline, then reload this page."); };

$("view-compare").onclick = () => setView("compare");
$("view-play").onclick = () => setView("play");
$("undo").onclick = () => { state.mine.pop(); render(); };
$("again").onclick = () => { state.mine = []; render(); };
mapA.on("click", e => place(e.latlng));
$("view-recommend").onclick = () => setView("recommend");

function setCount(n) {
  state.n = n;
  $("n").value = n;
  if (state.active) { state.active = null; mapA.closePopup(); }
  render();
}

let timer = null;
function stop() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "Add one by one";
}
function play() {
  if (timer) return stop();
  if (state.n >= state.city.sites.length) setCount(0);
  $("play").textContent = "Pause";
  timer = setInterval(() => {
    setCount(state.n + 1);
    if (state.n >= state.city.sites.length) stop();
  }, 700);
}
$("play").onclick = () => state.city && play();
$("n").oninput = e => { stop(); setCount(+e.target.value); };
$("csv").onclick = downloadCsv;

/**
 * The story, for whichever city is chosen. Each dot is a fixed number of people and keeps its identity throughout:
 * the dots sit on the map, line up by wealth to show the cause, then return and turn blue as ten new sensors land.
 */
const SCENES = {
  start: { reach: 1, dim: 0, line: 0, add: 0, near: [255, 246, 230], label: f => `Map of ${f.city} made of dots, one for every ${f.dot} people. ${f.farPct} are dark, meaning those people live more than 3 km from a known sensor.` },
  problem: { reach: 1, dim: 1, line: 0, add: 0, near: [255, 246, 230], label: f => `The same map of ${f.city}, with people near a sensor faded so that the ${f.farPct} living far from one stand out.` },
  cause: { reach: 1, dim: 0, line: 1, add: 0, near: [207, 168, 119], label: f => `The same dots in four columns, from the ${f.low} quarter of people to the ${f.high}. The dark share, people far from a sensor, is ${f.rich} in the first column and ${f.poor} in the last.` },
  solution: { reach: 1, dim: 0, line: 0, add: 10, near: [70, 140, 214], label: f => `The map again with ten new sensors. The number of people far from a sensor falls from ${f.far} to ${f.left}.` },
};
const WEALTH = { measure: "wealthy", low: "richest", high: "poorest" }, DEPRIVED = { measure: "deprived", low: "least deprived", high: "most deprived" };

/** The numbers and words the story uses for a city. */
function facts(c) {
  const million = n => `${(n / 1e6).toFixed(1)} million`, pct = v => `${Math.round(v)}%`;
  const far = c.population - c.people_near_sensor_now, left = c.population - c.sites[9].people_near_sensor_after;
  const quarters = c.far_by_wealth_pct.map(pct), perDot = c.population > 1e7 ? 10000 : 2000; // about 2,000 dots either way
  return { city: c.name, far: million(far), left: million(left), gain: million(far - left), farPct: pct(100 * far / c.population),
    sensors: c.sensors.length, quarters, rich: quarters[0], poor: quarters[3], perDot, dot: fmt(perDot),
    ...(c.vulnerability_word === "poorer" ? WEALTH : DEPRIVED) };
}
function fill(values) {
  for (const node of document.querySelectorAll("[data-fill]")) if (node.dataset.fill in values) node.textContent = values[node.dataset.fill];
}
function tellStory(c) {
  const f = facts(c), otherKey = Object.keys(names).find(k => k !== c.key);
  fill(f);
  picture.setCity(c, f);
  if (otherKey) getCity(otherKey).then(other => {
    if (state.city !== c) return;
    const o = facts(other);
    fill({ other: o.city, otherFar: o.far, otherGain: o.gain, otherRich: o.rich, otherPoor: o.poor, otherLow: o.low, otherHigh: o.high });
  }).catch(console.error); // the written version already covers Delhi with Toronto alongside
}

/** Place a city's dots: on the map, and in the four columns. */
function layDots(c, f) {
  const within = c.assumptions.within_km, k = Math.cos(c.lat * Math.PI / 180);
  const toXY = p => [(p.lon - c.lon) * KM * k / c.radius_km, (c.lat - p.lat) * KM / c.radius_km]; // -1..1
  const km = (a, b) => Math.hypot((a.lat - b.lat) * KM, (a.lon - b.lon) * KM * k);
  const newSites = c.sites.slice(0, 10);
  let seed = 7, carry = 0;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const dots = [];
  for (const cell of c.cells) {
    const d = Math.min(...c.sensors.map(s => km(cell, s))) / within;
    const helpedBy = newSites.findIndex(s => km(cell, s) <= within);
    for (carry += cell.population; carry >= f.perDot; carry -= f.perDot) {
      const [x, y] = toXY({ lat: cell.lat + (random() - .5) * 2 * HALF, lon: cell.lon + (random() - .5) * 2 * HALF });
      dots.push({ x, y, d, helped: helpedBy < 0 ? Infinity : helpedBy + 1, poor: cell.vulnerability });
    }
  }
  // Columns: a quarter of the people in each, those far from a sensor at the bottom so the dark parts compare.
  const PER_ROW = 14, GAP = .0285, sorted = [...dots].sort((a, b) => a.poor - b.poor);
  for (let q = 0; q < 4; q++) {
    sorted.slice(q * dots.length / 4, (q + 1) * dots.length / 4).sort((a, b) => (b.d > 1) - (a.d > 1)).forEach((dot, i) => {
      dot.cx = -.72 + .48 * q + (i % PER_ROW - (PER_ROW - 1) / 2) * GAP;
      dot.cy = .72 - Math.floor(i / PER_ROW) * GAP;
    });
  }
  const inside = p => Math.hypot(...p) <= 1.02;
  return { dots, sensors: c.sensors.map(toXY).filter(inside), added: newSites.map(toXY), f };
}

const picture = (() => {
  const canvas = $("dots"), ctx = canvas.getContext("2d"), story = document.querySelector(".story");
  const now = { reach: 0, dim: 0, line: 0, add: 0, near: [...SCENES.start.near] };
  let goal = SCENES.start, frame = 0, last = 0, scene = null;

  function draw() {
    const size = canvas.clientWidth, dpr = window.devicePixelRatio || 1;
    if (!size || !scene) return;
    const { dots, sensors, added, f } = scene;
    if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const at = v => size / 2 + v * size * .485, line = now.line * now.line * (3 - 2 * now.line), r = Math.max(1.3, size / 265);
    const nearPath = new Path2D(), farPath = new Path2D();
    for (const p of dots) {
      const x = at(p.x + (p.cx - p.x) * line), y = at(p.y + (p.cy - p.y) * line);
      const path = p.d <= now.reach || p.helped <= now.add ? nearPath : farPath;
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, 7);
    }
    ctx.globalAlpha = 1 - .7 * now.dim;
    ctx.fillStyle = `rgb(${now.near.map(Math.round)})`;
    ctx.fill(nearPath);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#7a2e0a";
    ctx.fill(farPath);
    const disc = ([x, y], radius, colour) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(at(x), at(y), radius, 0, 7); ctx.fill(); };
    ctx.globalAlpha = Math.max(0, 1 - 2 * line);
    for (const p of sensors) { disc(p, r * 1.9, "#fff"); disc(p, r * 1.35, "#1f6fd0"); }
    added.forEach((p, i) => {
      const grow = Math.min(1, Math.max(0, now.add - i));
      if (grow) { disc(p, r * 4 * grow, "#fff"); disc(p, r * 3.2 * grow, "#1d1a16"); }
    });
    ctx.globalAlpha = Math.max(0, 2 * line - 1);
    if (ctx.globalAlpha) {
      ctx.fillStyle = "#1d1a16";
      ctx.textAlign = "center";
      const text = (value, q, y, px, weight) => { ctx.font = `${weight} ${px}px Archivo, system-ui, sans-serif`; ctx.fillText(value, at(-.72 + .48 * q), at(y)); };
      [f.low, "second", "third", f.high].forEach((name, q) => {
        text(f.quarters[q], q, .84, Math.max(17, size / 23), 720);
        text(name[0].toUpperCase() + name.slice(1), q, .93, Math.max(12, size / 42), 500);
      });
    }
    ctx.globalAlpha = 1;
  }

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const RATE = { reach: .6, add: 3.2, dim: 2, line: .85 }; // units per second
  function step(time) {
    const dt = Math.min(.25, (time - last) / 1000);
    last = time;
    let moving = false;
    for (const key in RATE) {
      const gap = goal[key] - now[key], move = RATE[key] * (key === "add" && gap < 0 ? 5 : 1) * dt;
      now[key] = Math.abs(gap) <= move ? goal[key] : now[key] + Math.sign(gap) * move;
      moving ||= now[key] !== goal[key];
    }
    now.near = now.near.map((v, i) => { const gap = goal.near[i] - v; if (Math.abs(gap) > .6) { moving = true; return v + gap * Math.min(1, dt * 3.5); } return goal.near[i]; });
    draw();
    frame = moving ? requestAnimationFrame(step) : 0;
  }
  function show(name) {
    goal = SCENES[name];
    story.dataset.step = name;
    if (!scene) return;
    canvas.setAttribute("aria-label", goal.label(scene.f));
    if (still) { Object.assign(now, goal); return draw(); }
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  }
  new ResizeObserver(draw).observe(canvas);
  document.fonts?.ready.then(draw);
  const steps = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) show(e.target.dataset.step);
  }, { rootMargin: "-58% 0px -42% 0px" });
  document.querySelectorAll(".step").forEach(s => steps.observe(s));
  return { setCity(c, f) {
    scene = layDots(c, f);
    now.reach = now.add = 0; // let the sensors' reach spread again for the new city
    show(story.dataset.step);
  } };
})();

// Show where you are in the page menu.
const links = new Map([...document.querySelectorAll(".top nav a")].map(a => [a.hash.slice(1), a]));
const here = new IntersectionObserver(entries => {
  for (const e of entries) links.get(e.target.id)?.toggleAttribute("aria-current", e.isIntersecting);
}, { rootMargin: "-58% 0px -42% 0px" });
for (const id of links.keys()) here.observe($(id));

// "Find your area": the names come with the city's data, so nothing typed here leaves the page.
function clearArea() {
  $("area-result").textContent = "";
  state.you = null;
}
$("find").onsubmit = e => {
  e.preventDefault();
  if (!state.city) return;
  const typed = $("area").value.trim().toLowerCase(), all = state.city.places;
  if (!typed) return $("area").focus();
  const hit = all.find(p => p.name.toLowerCase() === typed) || all.find(p => p.name.toLowerCase().startsWith(typed)) || all.find(p => p.name.toLowerCase().includes(typed));
  if (!hit) { clearArea(); render(); $("area-result").textContent = `We couldn’t find that in ${state.city.name}. Try a nearby neighbourhood.`; return; }
  const closest = list => list.reduce((a, b) => distKm(a, hit) <= distKm(b, hit) ? a : b);
  const sensor = distKm(closest(state.city.sensors), hit), site = closest(state.city.sites), siteKm = distKm(site, hit);
  $("area").value = hit.name;
  state.you = hit;
  if (state.view === "compare") setView("recommend");
  state.you = hit;
  render();
  $("area-result").replaceChildren(el("b", `${hit.name} is about ${sensor.toFixed(1)} km from the nearest known sensor. `),
    sensor <= state.city.assumptions.within_km ? "That’s within our 3 km mark." : `That’s farther than our 3 km mark. The closest site we suggest is number ${site.rank}, ${siteKm.toFixed(1)} km away.`);
  const back = Object.assign(el("button", `Show all of ${state.city.name}`), { type: "button", className: "back" });
  back.onclick = () => { clearArea(); $("area").value = ""; render(); fit(); $("area").focus({ preventScroll: true }); };
  $("area-result").append(back);
  mapA.closePopup();
  mapA.setView([hit.lat, hit.lon], 13, { animate: false });
};

const names = {};
getJson("data/index.json").then(list => {
  for (const c of list) names[c.key] = c.name;
  for (const group of document.querySelectorAll(".switch")) group.replaceChildren(...list.map(c => {
    const b = Object.assign(el("button", c.name), { type: "button", value: c.key });
    b.setAttribute("aria-pressed", "false");
    b.onclick = () => { if (state.city?.key !== c.key) load(c.key).catch(fail); };
    return b;
  }));
  return load(list[0].key);
}).catch(fail);
