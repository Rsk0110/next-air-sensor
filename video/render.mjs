// node render.mjs [workers] : draws every frame and joins it with the sound.
import { serve, chrome } from "./lib.mjs"; import fs from "node:fs"; import { spawn, execFileSync } from "node:child_process"; import { once } from "node:events";
const FPS = 30, W = +process.argv[2] || 4, s = await serve(), t0 = Date.now(), cues = JSON.parse(fs.readFileSync("cues.json")), total = Math.round(cues.scenes.at(-1) * FPS); let done = 0;
const tick = setInterval(() => console.log(`${done}/${total} ${Math.round((Date.now() - t0) / 1000)}s`), 60000);
const parts = W * 3; let next = 0;
async function part(w) {
  const a = Math.round(total * w / parts), z = Math.round(total * (w + 1) / parts), b = await chrome(), p = await b.newPage(); p.on("pageerror", e => { console.log("ERR", e.message); process.exit(1); });
  await p.setViewport({ width: 1920, height: 1080 }); await p.goto(`${s.url}/video/film.html`); await p.waitForFunction("window.ready", { timeout: 60000 });
  const f = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", FPS, "-c:v", "mjpeg", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-threads", "3", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", `out/part${w}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = a; i < z; i++) { await p.evaluate(t => seek(t), i / FPS); const j = await p.screenshot({ type: "jpeg", quality: 96, optimizeForSpeed: true }); if (!f.stdin.write(j)) await once(f.stdin, "drain"); done++; }
  f.stdin.end(); await once(f, "close"); await b.close();
}
await Promise.all(Array.from({ length: W }, async () => { while (next < parts) await part(next++); }));
clearInterval(tick); s.close(); fs.writeFileSync("out/parts.txt", Array.from({ length: parts }, (_, w) => `file part${w}.mp4`).join("\n"));
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", "out/parts.txt", "-c", "copy", "out/silent.mp4"], { stdio: "inherit" });
console.log("done", Math.round((Date.now() - t0) / 1000), "s");
