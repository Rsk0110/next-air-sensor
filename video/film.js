// The whole film is a function of time: window.seek(t) draws the frame at t seconds, so it can be rendered frame by frame.
import * as THREE from "three"; import gsap from "gsap";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js"; import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js"; import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js"; import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
const S = await (await fetch("cues.json")).json(), pos = await (await fetch("shots/pos.json")).json();
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k), out = k => 1 - (1 - k) ** 3;
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

// ---------- 3D ----------
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
R.setSize(1920, 1080); R.toneMapping = THREE.ACESFilmicToneMapping; document.getElementById("gl").append(R.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 16 / 9, .1, 600);
const target = new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType, samples: 4 });
const comp = new EffectComposer(R, target); comp.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(960, 540), .6, .65, .55); comp.addPass(bloom); comp.addPass(new OutputPass());
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}",
  fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t*7.1)*43758.5453);}
  void main(){vec2 d=u-.5;float r=dot(d,d);vec3 c=vec3(texture2D(tDiffuse,u+d*r*.006).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-d*r*.006).b);
  c*=1.-r*1.05;c+=(h(floor(u*vec2(1920.,1080.)))-.5)*.022;gl_FragColor=vec4(c,1.);}` }); comp.addPass(grade);

const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
function blocks(n) {
  const g = new THREE.InstancedBufferGeometry(); g.index = box.index; g.attributes.position = box.attributes.position; g.attributes.normal = box.attributes.normal; g.instanceCount = n;
  const at = (name, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const P = at("aPos", 3), Z = at("aSize", 3), C = at("aCol", 3);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { base: { value: .1 }, flat_: { value: 0 } },
    vertexShader: `attribute vec3 aPos,aSize,aCol;varying vec3 c,n;varying float y,d;void main(){c=aCol;n=normal;y=position.y;vec4 v=modelViewMatrix*vec4(position*aSize+aPos,1.);d=-v.z;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform float base,flat_;varying vec3 c,n;varying float y,d;void main(){float l=n.y>.5?1.:(.5+.28*abs(n.x))*mix(base,.85,y*y);l=mix(l,n.z>.5?1.:.12,flat_);gl_FragColor=vec4(c*l*mix(1.,.35,smoothstep(45.,130.,d)),1.);}` }));
  m.frustumCulled = false; scene.add(m); return { m, P, Z, C, n, touch() { P.needsUpdate = Z.needsUpdate = C.needsUpdate = true; } };
}
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, "#fff"); q.addColorStop(.18, "rgba(255,255,255,.75)"); q.addColorStop(.5, "rgba(255,255,255,.14)"); q.addColorStop(1, "transparent"); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
function beam(color) {
  const g = new THREE.Group(), C = new THREE.Color(color), col = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, 1, 8, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({ ...add, side: 2, uniforms: { c: { value: C }, o: { value: 1 } }, vertexShader: "varying float y;void main(){y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying float y;uniform vec3 c;uniform float o;void main(){gl_FragColor=vec4(c*2.2*o*(1.-y)*(1.-y),1.);}" }));
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ ...add, map: glowTex, color: C, depthTest: false })), ring = new THREE.Mesh(new THREE.RingGeometry(.965, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...add, color: C, side: 2, depthTest: false }));
  ring.position.y = .06; g.add(col, dot, ring); scene.add(g); return { g, col, dot, ring };
}
class City {
  constructor(d) {
    const k = Math.cos(d.lat * Math.PI / 180), xy = p => [(p.lon - d.lon) * 111.32 * k, -(p.lat - d.lat) * 111.32];
    this.d = d; const maxP = Math.max(...d.cells.map(c => c[2])), maxN = Math.max(...d.cells.map(c => c[5]));
    this.sens = d.sensors.map(xy).filter(p => Math.hypot(...p) < 26); this.sites = d.sites.slice(0, 10).map(xy);
    const all = d.sensors.map(xy);
    this.cells = d.cells.map(([lat, lon, p, v, e, u]) => { const [x, z] = xy({ lat, lon }), D = Math.min(...all.map(s => Math.hypot(x - s[0], z - s[1])));
      const need = p * (1 + v) * (1 + e), base = clamp(1 - D / 5); return { x, z, r: Math.hypot(x, z), p: Math.sqrt(p / maxP) * .35 + p / maxP * .65, v, e, need: need / maxN, base, D, S: this.sites.map(s => Math.hypot(x - s[0], z - s[1])), j: rnd() }; });
    this.w = [111.32 * k / 120 * .86, 111.32 / 120 * .86]; this.b = blocks(this.cells.length);
    this.beams = this.sens.map(() => beam("#4aa8ff")); this.picks = this.sites.map(() => beam("#c9ecff")); this.order = this.sens.map(() => rnd());
    this.P = { on: 0, rise: 0, sep: 0, need: 0, add: 0, dim: 1, wave: -10, sens: 0, reach: 0, tall: 9, blue: 0 };
  }
  draw(t) {
    const { P, b } = this, vis = P.on > .5; b.m.visible = vis; [...this.beams, ...this.picks].forEach(x => x.g.visible = vis); if (!vis) return;
    this.cells.forEach((c, i) => {
      const up = out(clamp(P.rise * 1.9 - c.r / 28 * .75 - c.j * .15)), far = c.D > 3 ? 1 : 0;
      const add = this.sites.reduce((m, _, q) => Math.max(m, clamp(P.add - q) * clamp(1 - c.S[q] / 5)), 0), got = this.sites.some((_, q) => P.add > q + .5 && c.S[q] <= 3) && far ? 1 : 0;
      const unmet = c.need * (1 - Math.max(c.base, add)), hN = Math.pow(Math.max(unmet, 0), .8), wave = Math.exp(-(((c.r - P.wave) / 2.2) ** 2));
      const h = lerp(c.p * lerp(1, far ? 1.1 : .5, P.sep), hN * 1.1 + .012, P.need) * up * P.tall + wave * 1.6 * up + .04;
      b.P.setXYZ(i, c.x, 0, c.z); b.Z.setXYZ(i, this.w[0], h, this.w[1]);
      const q = .16 + c.p * 1.25; let r = q * 1.0, g = q * .72, l = q * .44;
      const s = P.sep, f = far ? [q * 2.1 + .12, q * .6 + .03, q * .1] : [q * .1, q * .24, q * .46]; r = lerp(r, f[0], s); g = lerp(g, f[1], s); l = lerp(l, f[2], s);
      const n = .06 + hN * 1.9, cov = clamp(add * 1.6 + got * .2), N = [lerp(n * 1.7, .10 + c.p * .30, cov), lerp(n * .52, .30 + c.p * .85, cov), lerp(n * .12, .62 + c.p * 1.5, cov)];
      r = lerp(r, N[0], P.need); g = lerp(g, N[1], P.need); l = lerp(l, N[2], P.need);
      r = lerp(r, q * .28, P.blue); g = lerp(g, q * .8, P.blue); l = lerp(l, q * 1.7, P.blue);
      b.C.setXYZ(i, (r + wave * .5) * P.dim * up, (g + wave * .9) * P.dim * up, (l + wave * 1.5) * P.dim * up);
    }); b.touch();
    this.beams.forEach((m, i) => this.setBeam(m, this.sens[i], clamp(P.sens * 1.5 - this.order[i] * .5) , P.reach, P.dim, 7, t + i, 1));
    this.picks.forEach((m, i) => this.setBeam(m, this.sites[i], clamp(P.add - i), 1, clamp(P.dim * 1.3, .05), 17, t + i, 1.9));
  }
  setBeam(m, [x, z], k, reach, dim, tall, t, big) {
    m.g.visible = k > .001; m.g.position.set(x, 0, z); const fall = out(k); m.col.position.y = (1 - fall) * 34; m.col.scale.set(big, tall * (1 + (1 - fall) * 2), big); m.col.material.uniforms.o.value = dim * clamp(k * 3) * (.85 + .15 * Math.sin(t * 2.4));
    const hit = clamp((k - .45) / .55); m.dot.position.y = .5; m.dot.scale.setScalar((1.5 + .15 * Math.sin(t * 3)) * big * hit + .001); m.dot.material.opacity = dim * hit; const rr = 3 * out(hit); m.ring.scale.set(rr + .001, 1, rr + .001); m.ring.material.opacity = (reach * .42 + (1 - hit) * .8) * dim * (hit > 0 ? 1 : 0) * (big > 1 ? 1.4 : 1);
  }
}
const [delhi, toronto] = await Promise.all(["delhi", "toronto"].map(async k => new City(await (await fetch(`../web/data/${k}.json`)).json())));
// Three separate layers that merge into "need".
const LAY = [["p", [.95, .62, 1.9]], ["v", [2.0, .42, .72]], ["e", [1.25, .66, .10]]].map(([f, c], i) => ({ f, c, b: blocks(delhi.cells.length), P: { o: 0, y: 0, h: 1 } }));
function drawLayers() { for (const L of LAY) { L.b.m.visible = L.P.o > .002; if (!L.b.m.visible) continue; delhi.cells.forEach((c, i) => { const v = L.f === "p" ? c.p : L.f === "v" ? c.v ** 1.6 * .8 : c.e * .85, up = out(clamp(L.P.o * 1.8 - (c.x + 26) / 52 * .8)); L.b.P.setXYZ(i, c.x, L.P.y, c.z); L.b.Z.setXYZ(i, delhi.w[0] * up, .06 + v * 2.4 * L.P.h * up, delhi.w[1] * up); const q = (.07 + v * 1.0) * up; L.b.C.setXYZ(i, L.c[0] * q, L.c[1] * q, L.c[2] * q); }); L.b.touch(); } }
// 100 blocks for each quarter of the people; the lit ones live far from a sensor.
const WALLS = [...delhi.d.far_by_wealth_pct.map((v, i) => ({ v: Math.round(v), x: -20 + i * 13, i })), ...toronto.d.far_by_wealth_pct.map((v, i) => ({ v: Math.round(v), x: 60 + i * 13, i }))];
const wall = blocks(800); wall.m.material.uniforms.flat_.value = 1; const W = { on: 0, dim: 1, up: [0, 0], lit: [0, 0] };
function drawWalls(t) { wall.m.visible = W.on > .5; if (!wall.m.visible) return; WALLS.forEach((w, a) => { const g = a > 3 ? 1 : 0; for (let i = 0; i < 100; i++) { const n = a * 100 + i, cx = i % 10, cy = Math.floor(i / 10), up = out(clamp(W.up[g] * 2.2 - w.i * .22 - cy * .07)), lit = clamp(W.lit[g] * 160 - w.i * 14 - i) * (i < w.v ? 1 : 0); wall.P.setXYZ(n, w.x + (cx - 4.5) * 1.02, cy * 1.02 + (1 - up) * 14, 0); wall.Z.setXYZ(n, .8 * up, .8 * up, .16); wall.C.setXYZ(n, lerp(.028, 1.15, lit) * up * W.dim, lerp(.026, .33, lit) * up * W.dim, lerp(.03, .045, lit) * up * W.dim); } }); wall.touch(); }
// Ground lines and drifting dust.
const grid = new THREE.Group(); for (const r of [9, 17, 25, 34, 46]) { const m = new THREE.Mesh(new THREE.RingGeometry(r - .035, r + .035, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...add, color: "#6b5d49", opacity: .5 })); m.position.y = -.05; grid.add(m); } scene.add(grid);
const DN = 1500, dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ ...add, map: glowTex, size: .42, color: "#ffb469", opacity: .5 })), D0 = Array.from({ length: DN }, () => [rnd() * 130 - 50, rnd() * 26, rnd() * 100 - 50, rnd() * 9]);
dust.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DN * 3), 3)); dust.frustumCulled = false; scene.add(dust);
const C = { az: .6, el: .3, d: 60, x: 0, y: 2, z: 0, sx: 0, sy: 0, air: 0, dust: .5, grid: 1, roll: 0 }, smog = new THREE.Color("#ffb469"), clear = new THREE.Color("#7fc2ff");

// ---------- Words ----------
const ui = document.getElementById("ui"), tl = gsap.timeline({ paused: true }), counters = [];
const node = (cls, html, css = {}) => { const e = document.createElement("div"); e.className = cls; e.innerHTML = html; Object.assign(e.style, css); ui.append(e); return e; };
function split(e) { const w = []; (function walk(n) { for (const c of [...n.childNodes]) { if (c.nodeType === 3) { const f = document.createDocumentFragment(); for (const s of c.data.split(/(\s+)/)) { if (!s) continue; if (/^\s+$/.test(s)) { f.append(" "); continue; } const q = document.createElement("span"); q.className = "w"; q.textContent = s; f.append(q); w.push(q); } c.replaceWith(f); } else if (!c.classList.contains("keep")) walk(c); else { c.classList.add("w"); w.push(c); } } })(e); return w; }
function say(at, end, html, css, { cls = "", gap = .075, from = 70 } = {}) {
  const e = node(`t ${cls}`, html, css), w = split(e); tl.set(e, { opacity: 1 }, at);
  tl.fromTo(w, { y: from, opacity: 0, filter: "blur(16px)", rotateX: -40 }, { y: 0, opacity: 1, filter: "blur(0px)", rotateX: 0, duration: .75, stagger: gap, ease: "power3.out" }, at);
  if (end) tl.to(e, { opacity: 0, y: -46, filter: "blur(14px)", duration: .42, ease: "power2.in" }, end - .42); return e;
}
const count = (e, at, dur, a, b, f) => counters.push({ e: e.querySelector(".n"), at, dur, a, b, f });
const go = (o, at, dur, to, e = "power2.inOut") => tl.to(o, { ...to, duration: dur, ease: e }, at), put = (o, at, to) => tl.set(o, to, at);
const cut = (at, to) => { put(C, at, to); };

const [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, END] = S.scenes;
// 1. The city
gsap.set("#black", { opacity: 1 }); tl.to("#black", { opacity: 0, duration: 1.4 }, 0);
gsap.set(delhi.P, { on: 1 }); Object.assign(C, { az: 1.15, el: .10, d: 34, y: 3, sy: -110 });
go(delhi.P, .2, 4.6, { rise: 1 }, "power1.out"); go(C, 0, s2 + .1, { az: .55, el: .34, d: 58, y: 1 }, "sine.inOut");
const a1 = say(.9, s2 - .1, `<span class="n num keep">0</span> <i>people</i>`, { top: "70px", fontSize: "168px" }, { cls: "c" }); count(a1, 1, 3.4, 0, 25.2, v => v.toFixed(1) + " million");
say(3.1, s2 - .1, `live in and around Delhi.`, { top: "258px", fontSize: "66px", color: "#fff" }, { cls: "c small" });
// 2. Sensors, then who they miss
go(C, s2 + .1, s3 - s2 - .15, { az: -.35, el: .72, sx: -430, sy: 0, y: 0 }, "sine.inOut"); go(delhi.P, s2 + .1, 2.2, { sens: 1, dim: .75 }, "none"); go(delhi.P, s2 + 2, 1.6, { reach: 1 });
const a2 = say(s2 + .3, s2 + 5.7, `<span class="n num keep sky">0</span><br>air sensors<br><i>we could find.</i>`, { left: "110px", top: "320px", fontSize: "116px" }); count(a2, s2 + .5, 3, 0, 79, v => Math.round(v));
go(delhi.P, s2 + 5.7, 1.8, { sep: 1, dim: 1 }); go(C, s2 + .1, 4.8, { d: 72 }, "sine.inOut"); go(C, s2 + 5.7, 1.6, { d: 66 });
const a3 = say(s2 + 5.9, s3 - .1, `<span class="n num keep ember">0</span><br>live more than<br>3 km <i>from one.</i>`, { left: "110px", top: "320px", fontSize: "116px" }); count(a3, s2 + 6, 2, 0, 7.8, v => v.toFixed(1) + " million");
// 3. Who gets left out
tl.to("#black", { opacity: 1, duration: .3 }, s3 - .3); tl.to("#black", { opacity: 0, duration: .5 }, s3 + .05);
put(delhi.P, s3, { on: 0 }); put(W, s3, { on: 1 }); cut(s3, { az: .3, el: .05, d: 52, x: -.5, y: 6, sx: 0, grid: 0, dust: .22 });
say(s3 + .15, s3 + 2.3, `So who gets <i class="ember">left out?</i>`, { top: "440px", fontSize: "150px" }, { cls: "c" });
say(s3 + 2.3, s3 + 5.2, `One city in <i class="ember">India.</i><br>One in <i class="sky">Canada.</i>`, { top: "370px", fontSize: "150px" }, { cls: "c", gap: .16 });
go(W.up, s3 + 5, 1.8, { 0: 1 }, "none"); go(W.lit, s3 + 7.1, 2.1, { 0: 1 }, "none"); go(C, s3 + 4.8, 4.8, { az: 0, el: .02, d: 46, y: 5.6 }, "sine.inOut");
say(s3 + 5.3, s3 + 10, `Delhi`, { left: "150px", top: "78px", fontSize: "92px" }); say(s3 + 5.7, s3 + 10, `Lit blocks: people far from a sensor, out of every 100`, { left: "152px", top: "186px", fontSize: "36px" }, { cls: "small", gap: .03, from: 25 });
go(W.up, s3 + 9.8, 1.4, { 1: 1 }, "none"); go(W.lit, s3 + 10.8, 1.9, { 1: 1 }, "none"); go(C, s3 + 9.7, 1.3, { x: 79.5 }, "power3.inOut");
say(s3 + 10.3, s3 + 13.8, `Toronto`, { left: "150px", top: "78px", fontSize: "92px" }); say(s3 + 10.6, s3 + 13.8, `Lit blocks: people far from a sensor, out of every 100`, { left: "152px", top: "186px", fontSize: "36px" }, { cls: "small", gap: .03, from: 25 });
const names = [["Richest quarter", "Second", "Third", "Poorest quarter"], ["Least deprived", "Second", "Third", "Most deprived"]];
const labs = WALLS.map((w, a) => { const g = a > 3 ? 1 : 0, e = node("lab", `<b class="${w.i === 3 ? "ember" : ""}">${w.v}%</b><span>${names[g][w.i]}</span>`), at = s3 + (g ? 11 : 7.8) + w.i * .3; tl.to(e, { opacity: 1, duration: .5 }, at); tl.to(e, { opacity: 0, duration: .35 }, s3 + (g ? 13.4 : 9.6)); return { e, w }; });
go(C, s3 + 13.5, s4 - s3 - 13.5, { az: .5, d: 26, x: 98, y: 4 }, "power2.in"); go(W, s3 + 13.4, .5, { dim: .07 }); say(s3 + 13.7, s4 - .1, `Different cities.`, { top: "350px", fontSize: "140px" }, { cls: "c" }); say(s3 + 14.9, s4 - .1, `<i class="ember">Same pattern.</i>`, { top: "510px", fontSize: "150px" }, { cls: "c" });
// 4. The question
tl.to("#black", { opacity: 1, duration: .25 }, s4 - .25); tl.to("#black", { opacity: 0, duration: .9 }, s4 + .1); put(W, s4, { on: 0 }); put(delhi.P, s4, { on: 1, sep: 0, need: 0, dim: .13, sens: 0, reach: 0, wave: -10, blue: 0 });
cut(s4, { az: .9, el: .5, d: 52, x: 0, y: 0, grid: .5, dust: .5 }); go(C, s4, s5 - s4, { az: .55, d: 40 }, "none");
say(s4 + .2, s4 + 2.05, `So here’s the <i class="sky">question.</i>`, { top: "440px", fontSize: "140px" }, { cls: "c" });
say(s4 + 2, s5 - .15, `If you could add<br><i class="sky">just one</i> more sensor,`, { top: "270px", fontSize: "134px" }, { cls: "c" }); say(s4 + 4.9, s5 - .15, `where would you put it?`, { top: "610px", fontSize: "134px" }, { cls: "c", gap: .16 });
// 5. The name
tl.fromTo("#flash", { opacity: 0 }, { opacity: .9, duration: .07 }, s5 - .07); tl.to("#flash", { opacity: 0, duration: 1.1, ease: "power2.out" }, s5);
put(delhi.P, s5, { dim: .8, blue: 1, sens: 1 }); cut(s5, { az: -.5, el: .95, d: 48, air: 1, dust: .4, grid: 1 }); go(C, s5, s6 - s5, { az: -.05, el: .75, d: 62 }, "power2.out"); tl.fromTo(delhi.P, { wave: 0 }, { wave: 42, duration: 3.6, ease: "power1.out", immediateRender: false }, s5);
say(s5 + .1, s6 - .1, `Next Air Sensor`, { top: "370px", fontSize: "212px" }, { cls: "c", gap: .13, from: 120 }); say(s5 + 1.3, s6 - .1, `finds where the next air sensors should go.`, { top: "625px", fontSize: "62px", color: "#fff" }, { cls: "c small", gap: .05 });
// 6. How it decides
put(delhi.P, s6 + .5, { on: 0, wave: -10 }); tl.to("#black", { opacity: 1, duration: .3 }, s6 - .1).to("#black", { opacity: 0, duration: .4 }, s6 + .5);
cut(s6 + .5, { az: -.7, el: .42, d: 100, sx: -470, sy: 40, y: 10.5, dust: .3, grid: 0 }); go(C, s6 + .5, 9.6, { az: .1, el: .46 }, "sine.inOut");
say(s6 + .5, s6 + 10.2, `It checks every<br>square kilometre.`, { left: "110px", top: "128px", fontSize: "86px" });
[["How many people", "violet", S.layers[0], 0], ["How vulnerable they are", "rose", S.layers[1], 12], ["How close to traffic<br>and industry", "gold", S.layers[2], 24]].forEach(([w, c, at, y], i) => { put(LAY[i].P, s6, { y: y + 5 }); go(LAY[i].P, s6 + at, 1.5, { o: 1 }, "none"); go(LAY[i].P, s6 + at, 1.2, { y }, "power3.out"); say(s6 + at + .1, s6 + 10.2, `<span class="${c}">${w}</span>`, { left: "110px", top: `${420 + i * 120}px`, fontSize: "66px" }); });
LAY.forEach((L, i) => { go(L.P, s6 + 9.9, 1.1, { y: 0 }, "power3.in"); put(L.P, s6 + 11, { o: 0 }); });
put(delhi.P, s6 + 11, { on: 1, blue: 0, dim: 1, need: 1, sens: 1, reach: 0, add: 0, tall: 15 }); tl.fromTo(delhi.P, { wave: 0 }, { wave: 42, duration: 2, ease: "power1.out", immediateRender: false }, s6 + 11); tl.fromTo("#flash", { opacity: 0 }, { opacity: .5, duration: .06, immediateRender: false }, s6 + 10.95).to("#flash", { opacity: 0, duration: .7 }, s6 + 11.02);
go(C, s6 + 10.2, 1.4, { y: 1, d: 70, el: .5, sx: -410, sy: 0, grid: 1 }, "power2.inOut"); say(s6 + 11.1, s7 - .1, `That’s where<br>the <i class="ember">need</i> is.`, { left: "110px", top: "370px", fontSize: "138px" });
// 7. Ten sensors
go(C, s7 - .3, 2, { az: .35, el: .62, d: 66, sx: -420 }); go(C, s7 + 1.7, s8 - s7 - 1.7, { az: 1.25, el: .7, d: 70 }, "sine.inOut");
const T = S.drops.map(v => s7 + v); T.forEach((at, i) => tl.to(delhi.P, { add: i + 1, duration: i ? Math.min(.75, (T[i + 1] ?? at + 1) - at) : 1.1, ease: "none" }, at - .4));
const a7 = say(s7 + .1, s7 + 7.4, `Best spot first.<br><i class="sky">Then the next.</i>`, { left: "110px", top: "210px", fontSize: "100px" });
const ad = say(s7 + 1.6, s8 - .1, `<span class="n num keep">0</span>`, { left: "110px", top: "520px", fontSize: "190px" }); counters.push({ e: ad.querySelector(".n"), f: t => { const n = T.filter(x => t >= x).length; return `+${n}`; }, raw: 1 });
const al = say(s7 + 1.8, s8 - .1, `<span class="n keep">new sensor</span>`, { left: "116px", top: "716px", fontSize: "56px" }, { cls: "small" });
const am = say(s7 + 7.6, s8 - .1, `<span class="n num keep sky">0</span><br>more people <i>within 3 km</i>`, { left: "110px", top: "240px", fontSize: "84px" }); am.querySelector(".n").style.fontSize = "132px"; count(am, s7 + 7.7, 2.2, 0, 3.8, v => v.toFixed(1) + " million");
counters.push({ e: al.querySelector(".n"), raw: 1, f: t => t >= T[1] ? "new sensors" : "new sensor" });
// 8. The real tool
const stage = node("", `<div id="win"><div id="bar"><u></u><u></u><u></u><span>rsk0110.github.io/next-air-sensor</span><u style="opacity:0"></u></div><div id="view"><div id="cam"></div></div></div>`); stage.id = "stage";
const world = document.getElementById("cam"), shots = {}; for (const n of ["n0", "n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n9", "n10", "site1", "typed", "found", "b0", "b1", "b2", "b3", "b4", "b5", "toronto"]) { const i = new Image(); i.src = `shots/${n}.jpg`; world.append(i); shots[n] = i; }
const rip = document.createElement("div"); rip.id = "rip"; const cur = document.createElement("div"); cur.id = "cur"; cur.innerHTML = `<svg viewBox="0 0 24 24" width="34"><path d="M4 2l15 11.5-7 1 4 7-3 1.6-3.9-7.1L4 21z" fill="#111" stroke="#fff" stroke-width="1.6"/></svg>`; world.append(rip, cur); await Promise.all(Object.values(shots).map(i => i.decode()));
const show = (n, at, f = .12) => { world.append(rip, cur); tl.set(shots[n], { zIndex: Math.round(at * 100), opacity: 0 }, at - .001); tl.to(shots[n], { opacity: 1, duration: f, ease: "none" }, at); }; rip.style.zIndex = cur.style.zIndex = 99999;
// Point the window's view at (x, y) in the page, magnified.
const look = (at, dur, x, y, z) => { const s = z * 1500 / 1600; tl.to(world, { x: clamp(750 - x * s, 1500 - 1600 * s, 0), y: clamp(422 - y * s, 844 - 900 * s, 0), scale: s, duration: dur, ease: "power3.inOut" }, at); };
const move = (at, dur, [x, y]) => tl.to(cur, { x: x - 5, y: y - 3, duration: dur, ease: "power2.inOut" }, at), click = (at, [x, y]) => { tl.set(rip, { left: x, top: y }, at - .01); tl.fromTo(rip, { scale: .2, opacity: 1 }, { scale: 1.3, opacity: 0, duration: .5, immediateRender: false }, at); tl.to(cur, { scale: .8, duration: .08 }, at - .08).to(cur, { scale: 1, duration: .15 }, at); };
const chip = (at, end, h) => { const e = node("chip", `<span>${h}</span>`); tl.fromTo(e, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: .5, ease: "back.out(1.6)" }, at); tl.to(e, { opacity: 0, y: 30, duration: .25 }, end - .25); };
gsap.set(world, { scale: 1500 / 1600 }); gsap.set(cur, { x: 900, y: 700 });
tl.set(stage, { opacity: 1 }, s8 - .35); tl.fromTo("#win", { rotateX: 52, rotateZ: -7, y: 950, scale: .7 }, { rotateX: 0, rotateZ: 0, y: 0, scale: 1, duration: 1.3, ease: "power3.out" }, s8 - .35);
go(C, s8 - .3, 1.2, { sx: 0 }); go(delhi.P, s8 - .3, 1, { dim: .3 }); show("n0", s8 - .35, .01);
chip(s8 + .9, s8 + 3.1, `The real tool. <i class="serif sky">Live now.</i>`);
move(s8 + 1.4, 1, pos.play); click(s8 + 2.5, pos.play); look(s8 + 2.6, 1.3, 620, 520, 1.12);
for (let n = 1; n <= 10; n++) show(`n${n}`, s8 + 2.6 + n * .34); chip(s8 + 3.3, s8 + 6.8, `Add sensors, and the need fades`);
move(s8 + 5.9, .9, pos.pin1); look(s8 + 5.9, 1.2, 830, 400, 2.05); click(s8 + 6.9, pos.pin1); show("site1", s8 + 7); chip(s8 + 7.2, s8 + 10.2, `Every site comes with a <i class="serif sky">reason</i>`);
look(s8 + 10, 1.2, 350, 330, 1.9); move(s8 + 10, 1, pos.area); show("typed", s8 + 11.3); move(s8 + 11.5, .5, pos.check); click(s8 + 12.1, pos.check); show("found", s8 + 12.2); chip(s8 + 11, s8 + 15.2, `Check your own neighbourhood`);
look(s8 + 15, 1.1, 800, 450, 1); move(s8 + 15, .8, pos.viewplay); click(s8 + 15.9, pos.viewplay); show("b0", s8 + 16);
pos.picks.forEach((p, i) => { const at = s8 + 16.7 + i * .62; move(at - .4, .38, p); click(at, p); show(`b${i + 1}`, at + .05); }); look(s8 + 16.2, .9, 900, 480, 1.2); chip(s8 + 16.1, s8 + 19.6, `Or try to <i class="serif sky">beat the tool</i>`);
look(s8 + 19.7, 1.1, 300, 640, 1.85); move(s8 + 19.7, .8, [420, 590]); chip(s8 + 20.2, s9 - .35, `Five guesses covered <span style="all:unset;color:#ffb347">80%</span> as much need`);
tl.to("#win", { rotateX: -38, y: -1050, scale: .75, duration: .75, ease: "power3.in" }, s9 - .6); tl.set(stage, { opacity: 0 }, s9 + .2);
// 9. Toronto
put(delhi.P, s9 + .1, { on: 0 }); put(toronto.P, s9 + .1, { on: 1, need: 1, tall: 7.5, sens: 0, dim: .72 }); go(toronto.P, s9 + .1, 2.2, { rise: 1 }, "power1.out"); go(toronto.P, s9 + 1, 1.2, { sens: 1 }, "none"); go(toronto.P, s9 + 5.4, 2.8, { add: 10 }, "none");
cut(s9 + .1, { az: -.9, el: .35, d: 54, sx: -440, y: 0 }); go(C, s9 + .1, s10 - s9 - .45, { az: -.1, el: .62, d: 66 }, "sine.out");
say(s9 + 1.7, s10 - .1, `Same code.<br><i class="sky">Toronto.</i>`, { left: "110px", top: "240px", fontSize: "140px" });
const at = say(s9 + 6.6, s10 - .1, `<span class="n num keep sky">0</span><br><span class="small" style="font-size:.5em">more people within 3 km</span>`, { left: "110px", top: "610px", fontSize: "112px" }); count(at, s9 + 6.7, 2, 0, 1.0, v => `+${v.toFixed(1)} million`);
// 10. Open data and honest limits
go(toronto.P, s10 - .2, .9, { dim: .1 }); go(C, s10 - .3, s11 - s10 + .3, { sx: 0, az: .3, el: .9, d: 70 }, "sine.inOut");
say(s10 + .1, s10 + 3.9, `Built on <i class="sky">open data</i>`, { top: "250px", fontSize: "128px" }, { cls: "c" });
["OpenAQ", "Sensor.Community", "WorldPop", "Meta Relative Wealth Index", "Statistics Canada", "© OpenStreetMap contributors"].forEach((n, i) => { const e = node("src", n); const row = i < 3 ? 0 : 1, k = i % 3; e.style.top = `${500 + row * 118}px`; e.dataset.row = row; tl.fromTo(e, { y: 50, opacity: 0, scale: .9 }, { y: 0, opacity: 1, scale: 1, duration: .5, ease: "back.out(1.7)" }, s10 + .6 + i * .13); tl.to(e, { opacity: 0, y: -30, duration: .3 }, s10 + 3.6); });
say(s10 + 4, s11 - .1, `It doesn’t measure pollution.`, { top: "350px", fontSize: "92px" }, { cls: "c small" }); say(s10 + 5.7, s11 - .1, `It shows where measuring<br><i class="sky">matters most.</i>`, { top: "490px", fontSize: "116px" }, { cls: "c" });
// 11. Close
tl.to("#black", { opacity: 1, duration: .3 }, s11 - .3); tl.to("#black", { opacity: 0, duration: 1 }, s11 + .1); put(toronto.P, s11, { on: 0 }); put(delhi.P, s11, { on: 1, need: 0, sep: 0, blue: 1, add: 10, dim: .5, sens: 1, reach: 0, tall: 9, wave: -10 });
cut(s11, { az: 1.2, el: .12, d: 36, y: 3, dust: .6, sy: 0 }); go(C, s11, END - s11, { az: .5, el: .36, d: 66, y: 2, sy: -270 }, "sine.out"); tl.fromTo(delhi.P, { wave: 0 }, { wave: 60, duration: 5, ease: "none", immediateRender: false }, s11 + 4.3); go(delhi.P, s11 + 4.2, 1, { dim: .85 });
say(s11 + .3, s11 + 4.2, `We can’t fix the air<br><i class="ember">we don’t measure.</i>`, { top: "360px", fontSize: "150px" }, { cls: "c" });
say(s11 + 4.4, 0, `Next Air Sensor`, { top: "170px", fontSize: "176px" }, { cls: "c", from: 110 }); say(s11 + 5, 0, `shows where to start.`, { top: "380px", fontSize: "70px" }, { cls: "c small" }); say(s11 + 5.9, 0, `<span class="keep" style="padding:14px 38px 17px;border-radius:16px;background:#fff;color:#0a1420;font-weight:680;text-shadow:none">rsk0110.github.io/next-air-sensor</span>`, { top: "498px", fontSize: "50px" }, { cls: "c small", from: 30 });
tl.to("#black", { opacity: 1, duration: 1 }, END - 1.05); tl.set({}, {}, END);

await document.fonts.ready; await Promise.all(["760 100px 'Archivo Variable'", "560 40px 'Archivo Variable'", "italic 100px 'Instrument Serif'"].map(f => document.fonts.load(f)));
for (const row of [0, 1]) { const es = [...document.querySelectorAll(`.src[data-row="${row}"]`)], w = es.map(e => e.offsetWidth); let x = 960 - (w.reduce((a, b) => a + b) + 28 * (es.length - 1)) / 2; es.forEach((e, i) => { e.style.left = `${x}px`; x += w[i] + 28; }); }
const V = new THREE.Vector3();
window.seek = t => {
  tl.seek(t, false);
  for (const c of counters) c.e.textContent = c.raw ? c.f(t) : c.f(lerp(c.a, c.b, 1 - (1 - clamp((t - c.at) / c.dur)) ** 3));
  delhi.draw(t); toronto.draw(t); drawLayers(); drawWalls(t);
  const p = dust.geometry.attributes.position; D0.forEach(([x, y, z, k], i) => p.setXYZ(i, x + Math.sin(t * .13 + k) * 3 + t * .12, (y + t * .16 + k) % 26, z + Math.cos(t * .11 + k) * 3)); p.needsUpdate = true;
  dust.material.color.copy(smog).lerp(clear, C.air); dust.material.opacity = C.dust; grid.visible = C.grid > .01; grid.children.forEach(m => { m.material.opacity = C.grid * .45; m.material.color.set(C.air > .5 ? "#3f6b93" : "#6b5d49"); });
  const hx = Math.sin(t * .7) * .12, hy = Math.cos(t * .55) * .1, sp = Math.sin(C.az) * Math.cos(C.el) * C.d, sq = Math.cos(C.az) * Math.cos(C.el) * C.d;
  cam.position.set(C.x + sp + hx, C.y + Math.sin(C.el) * C.d + hy, C.z + sq); cam.lookAt(C.x, C.y, C.z); cam.setViewOffset(1920, 1080, C.sx, C.sy, 1920, 1080); cam.updateMatrixWorld();
  scene.background = new THREE.Color("#0a0603").lerp(new THREE.Color("#030a14"), C.air);
  for (const { e, w } of labs) { V.set(w.x, -1.1, 0).project(cam); e.style.left = `${(V.x + 1) * 960}px`; e.style.top = `${(1 - V.y) * 540}px`; e.style.transform = "translateX(-50%)"; }
  grade.uniforms.t.value = t % 10; comp.render();
};
window.state = () => JSON.stringify([C, delhi.P, toronto.P, W, ...LAY.map(l => l.P)], (k, v) => typeof v === "number" ? +v.toFixed(3) : k === "_gsap" ? undefined : v);
window.quick = t => { tl.seek(t, false); return state(); };
seek(0); window.ready = END;
