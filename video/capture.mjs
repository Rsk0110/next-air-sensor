// Photographs the real web page in each state the video shows, and records where things are on screen.
import fs from "node:fs"; import { serve, chrome } from "./lib.mjs";
fs.mkdirSync("shots", { recursive: true });
const s = await serve(), b = await chrome(), p = await b.newPage(), pos = {};
await p.setViewport({ width: 1600, height: 900, deviceScaleFactor: 2 });
await p.goto(`${s.url}/web/index.html`, { waitUntil: "networkidle0" });
await p.addStyleTag({ content: "html{scroll-behavior:auto!important}*{transition:none!important}.leaflet-fade-anim .leaflet-popup{transition:none!important}" });
const wait = ms => new Promise(r => setTimeout(r, ms));
const box = async (name, sel) => { pos[name] = await p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height]; }, sel); };
const snap = async n => { await p.screenshot({ path: `shots/${n}.jpg`, type: "jpeg", quality: 92 }); };
await snap("top");
await p.evaluate(() => { document.querySelector("#map").scrollIntoView(); setCount(0); }); await wait(2500);
await box("play", "#play"); await box("viewplay", "#view-play"); await box("area", "#area"); await box("check", "#find button"); await box("map", "#map-a");
await box("sw", ".panel .switch button:nth-child(2)");
for (let n = 0; n <= 10; n++) { await p.evaluate(n => setCount(n), n); await wait(120); await snap(`n${n}`); }
await box("pin1", '#map-a [alt="Suggested site 1"], #map-a [title="Vikaspuri"]');
await p.evaluate(() => document.querySelector('#map-a [title="Vikaspuri"]').click()); await wait(900); await snap("site1");
await box("popup", ".leaflet-popup");
await p.evaluate(() => { mapA.closePopup(); state.active = null; render(); }); 
await p.type("#area", "Najafgarh"); await wait(200); await snap("typed"); await p.click("#find button"); await wait(1500); await snap("found");
pos.areaText = await p.$eval("#area-result", e => e.innerText);
await p.evaluate(() => { clearArea(); $("area").value = ""; $("view-play").click(); }); await wait(1800);
await box("mapPlay", "#map-a"); await snap("b0");
// Five sensible guesses: spread over the dark squares.
const picks = [[28.700, 77.275], [28.630, 77.065], [28.500, 77.300], [28.705, 77.06], [28.655, 77.415]];
pos.picks = [];
for (let i = 0; i < 5; i++) {
  const xy = await p.evaluate(([a, o]) => { const q = mapA.latLngToContainerPoint([a, o]), r = document.querySelector("#map-a").getBoundingClientRect(); return [q.x + r.x, q.y + r.y]; }, picks[i]);
  pos.picks.push(xy); await p.mouse.click(...xy); await wait(500); await snap(`b${i + 1}`);
}
pos.score = await p.$eval("#challenge", e => e.innerText);
await box("scoreBox", "#challenge");
await p.evaluate(() => { document.querySelector("#view-recommend").click(); setCount(10); }); await wait(300);
await p.evaluate(() => document.querySelector(".panel .switch button:nth-child(2)").click()); await wait(3500); await snap("toronto");
fs.writeFileSync("shots/pos.json", JSON.stringify(pos, null, 1)); console.log(JSON.stringify(pos)); await b.close(); s.close();
