// A frame must look the same whether the film is played through or jumped to, since the parts are rendered separately.
import { serve, chrome } from "./lib.mjs"; import fs from "node:fs";
const s = await serve(), b = await chrome(), end = JSON.parse(fs.readFileSync("cues.json")).scenes.at(-1);
const open = async () => { const p = await b.newPage(); await p.goto(`${s.url}/video/film.html`); await p.waitForFunction("window.ready", { timeout: 60000 }); return p; };
const p = await open(), played = await p.evaluate(end => { const o = {}; for (let i = 0; i < end * 30; i++) { const v = quick(i / 30); if (i % 30 === 15) o[i] = v; } return o; }, end);
const starts = [1001, 2003, 3004]; let bad = 0;
for (const a of starts) { const q = await open(), jumped = await q.evaluate((a, z) => { const o = {}; for (let i = a; i < z && i < 4005; i++) { const v = quick(i / 30); if (i % 30 === 15) o[i] = v; } return o; }, a, a + 1003); for (const k in jumped) if (jumped[k] !== played[k]) { if (!bad++) console.log(k / 30, "\n", played[k], "\n", jumped[k]); } await q.close(); }
console.log("different:", bad); for (const t of [27, 32, 52, 70, 108]) console.log(t, played[t * 30 + 15]?.slice(0, 130)); await b.close(); s.close();
