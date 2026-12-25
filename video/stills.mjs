// node stills.mjs name t1 t2 ... : one contact sheet, for checking.
import { serve, chrome } from "./lib.mjs"; import fs from "node:fs"; import { execFileSync } from "node:child_process";
const [name, ...ts] = process.argv.slice(2), s = await serve(), b = await chrome(), p = await b.newPage();
p.on("console", m => console.log("page:", m.text())); p.on("pageerror", e => console.log("ERR", e.message)); p.on("response", r => r.status() > 399 && console.log(r.status(), r.url()));
await p.setViewport({ width: 1920, height: 1080 }); await p.goto(`${s.url}/video/film.html`); await p.waitForFunction("window.ready", { timeout: 40000 });
fs.mkdirSync("out/s", { recursive: true }); let ms = 0; const files = [];
for (const [i, t] of ts.entries()) { const a = performance.now(); await p.evaluate(t => seek(t), +t); const f = `out/s/${name}-${i}.jpg`; await p.screenshot({ path: f, type: "jpeg", quality: 90, optimizeForSpeed: true }); ms += performance.now() - a; files.push(f); }
console.log("ms/frame", Math.round(ms / ts.length), await p.evaluate(() => { const g = document.querySelector("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
execFileSync("ffmpeg", ["-v", "error", "-y", ...files.flatMap(f => ["-i", f]), "-filter_complex", files.map((_, i) => `[${i}]scale=800:-1[a${i}];`).join("") + files.map((_, i) => `[a${i}]`).join("") + `xstack=inputs=${files.length}:fill=black:layout=${files.map((_, i) => `${i % 2 * 800}_${Math.floor(i / 2) * 450}`).join("|")}`, "-frames:v", "1", `out/${name}.jpg`]);
await b.close(); s.close();
