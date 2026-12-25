"""Original music and effects for the film, made from scratch and timed to cues.json."""
import json, os, wave
import numpy as np
os.makedirs("out", exist_ok=True); SR = 48000; cue = json.load(open("cues.json")); S = cue["scenes"]; END = S[-1]; N = int(END * SR)
rng = np.random.default_rng(3); music = np.zeros((N + SR * 6, 2)); fx = np.zeros_like(music); send = np.zeros_like(music)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def put(bus, at, x, g=1.0, pan=0.0, rev=0.0):
    i = int(at * SR)
    if i < 0: x = x[-i:]; i = 0
    x = x[: len(bus) - i]
    if len(x) == 0: return
    st = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414 if x.ndim == 1 else x * g
    bus[i:i + len(x)] += st; send[i:i + len(x)] += st * rev
def tt(d): return np.arange(int(d * SR)) / SR
def band(x, lo, hi):
    F = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(F / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4), len(x))
def pad(m, d, bright):
    t = tt(d + 1.2); L = np.zeros((len(t), 2))
    for c in (0, 1):
        for det in (-.07, .05, .0):
            f = hz(m + det + (.03 if c else -.03)); ph = rng.random() * 6.28
            for h in range(1, 9): L[:, c] += np.sin(2 * np.pi * f * h * t + ph * h) / h * np.exp(-h * f / bright)
    return L * (np.minimum(t / .7, 1) * np.clip((d + 1.2 - t) / 1.2, 0, 1))[:, None] / 3
def pluck(m, d=1.4, b=3.0):
    t = tt(d); f = hz(m); return np.sin(2 * np.pi * f * t + b * np.exp(-t * 9) * np.sin(4 * np.pi * f * t)) * np.exp(-t * 4.2) * np.minimum(t / .003, 1)
def bell(m, d=2.4):
    t = tt(d); f = hz(m); return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * k) for a, r, k in ((1, 1, 2.2), (.45, 2.01, 3.5), (.22, 3.98, 6), (.1, 6.8, 11))) * np.minimum(t / .002, 1)
def kick(): t = tt(.42); return np.sin(2 * np.pi * (46 * t + 5.2 * (1 - np.exp(-t * 28)))) * np.exp(-t * 9) + .12 * rng.standard_normal(len(t)) * np.exp(-t * 300)
def noise(d, lo, hi): return band(rng.standard_normal(int(d * SR)), lo, hi)
def boom(): t = tt(3.2); return np.sin(2 * np.pi * (34 * t + 9 * (1 - np.exp(-t * 7)))) * np.exp(-t * 1.7) + noise(3.2, 60, 900) * np.exp(-t * 7) * 1.3
def whoosh(d, hi=5000): t = tt(d); k = t / d; return noise(d, 350, hi) * np.sin(np.pi * k ** 1.9) ** 2 * 1.5
def riser(d): t = tt(d); k = t / d; return (noise(d, 900, 9000) * 1.2 + .25 * np.sin(2 * np.pi * (150 * t + 330 * t * k))) * k ** 3
hat = noise(.06, 7000, 15000) * np.exp(-tt(.06) * 75) * 4; clap = noise(.2, 900, 5200) * np.exp(-tt(.2) * 24) * 2.4
BAR = 2.5; BEAT = .625; dark = [(38, [57, 60, 64, 65]), (34, [57, 60, 62, 65]), (31, [55, 58, 62, 65]), (33, [55, 57, 61, 64])]; light = [(29, [57, 60, 64, 67]), (36, [55, 60, 62, 67]), (38, [57, 60, 65, 69]), (34, [58, 60, 65, 69])]
for b in range(int(END // BAR) + 1):
    at = b * BAR; hope = at >= S[4]; root, ch = (light if hope else dark)[b % 4]
    drive = S[5] <= at < S[9]; quiet = S[3] <= at < S[4]
    e = .55 if quiet else .8 if not hope else 1
    for i, m in enumerate(ch): put(music, at, pad(m, BAR, 900 if not hope else 1700), .05 * e, rev=.35)
    t = tt(BAR + .15); put(music, at, (np.sin(2 * np.pi * hz(root + 12) * t) + .35 * np.sin(2 * np.pi * hz(root + 24) * t)) * np.minimum(t / .05, 1) * np.clip((BAR + .15 - t) / .15, 0, 1), .16 * e)
    seq = ch + [ch[1] + 12, ch[2] + 12, ch[3], ch[2]]
    if at >= S[1] and not quiet:
        for k in range(8): put(music, at + k * BEAT / 2, pluck(seq[(k * 3 + b) % 8] + 12, b=2 if not drive else 3.4), (.05 if not drive else .075) * (1.2 if k % 4 == 0 else .8), pan=.55 * (-1) ** k, rev=.5)
    if drive:
        for k in range(4):
            put(music, at + k * BEAT, kick(), .42)
            put(music, at + (k + .5) * BEAT, hat, .075, .2)
            if k % 2 and at >= S[6]: put(music, at + k * BEAT, clap, .11, rev=.3)
            if at >= S[6]: put(music, at + (k + .75) * BEAT, hat, .035, -.3)
    elif not hope and at >= S[1] and not quiet: put(music, at, kick(), .3); put(music, at + .25, kick(), .16)
# Gentle pump under the kick.
t = np.arange(len(music)) / SR; on = (t >= S[5]) & (t < S[9]); music *= (1 - .32 * on * np.exp(-(t % BEAT) * 7))[:, None]
for i, s in enumerate(S[1:-1], 1):
    put(fx, s - .75, whoosh(1.1), .24, rev=.3); put(fx, s, boom(), .62 if i in (4, 6, 10) else .38, rev=.25)
put(fx, S[4] - 2.5, riser(2.5), .2, rev=.3); put(fx, S[5] + 11 - 1.6, riser(1.6), .17, rev=.3); put(fx, S[5] + 11, boom(), .5, rev=.3); put(fx, .1, boom(), .45, rev=.4)
for m, p in ((69, -.3), (76, .3), (81, 0)): put(fx, S[4], bell(m), .11, p, .8); put(fx, S[10] + 4.4, bell(m + 0), .1, p, .8)
def ticks(at, d, n):
    for k in range(n): put(fx, at + d * (1 - (1 - k / n) ** (1 / 3)), pluck(93, .05, 1), .05, (k % 3 - 1) * .4)
ticks(1, 3.4, 30); ticks(S[1] + .5, 3, 26); ticks(S[1] + 6, 2, 24); ticks(S[6] + 7.7, 2.2, 24); ticks(S[8] + 6.7, 2, 16)
for k in range(10): put(fx, S[1] + .4 + k * .2, bell(74 + [0, 3, 7, 10, 12][k % 5]), .03, rng.random() * 1.6 - .8, .8)
scale = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86]
for k, d in enumerate(cue["drops"]): put(fx, S[6] + d - .5, whoosh(.5, 7000), .13); put(fx, S[6] + d, bell(scale[k]), .13, (k % 3 - 1) * .4, .7); put(fx, S[6] + d, kick(), .3)
for i, a in enumerate(cue["layers"]): put(fx, S[5] + a - .1, whoosh(.9), .2, rev=.3); put(fx, S[5] + a + .5, bell([65, 69, 72][i]), .1, 0, .7)
def click(at): put(fx, at, noise(.03, 1500, 6000) * np.exp(-tt(.03) * 180) * 3, .22); put(fx, at, pluck(84, .09, 1), .08)
s8 = S[7]
for a in (2.5, 6.9, 12.1, 15.9): click(s8 + a)
for k in range(10): put(fx, s8 + 2.94 + k * .34, bell(scale[k] + 0, 1.2), .045, 0, .5)
for k in range(5): click(s8 + 16.7 + k * .62); put(fx, s8 + 16.7 + k * .62, bell([72, 74, 77, 79, 81][k], 1.2), .05, 0, .5)
for a in (5.9, 10, 15, 19.7): put(fx, s8 + a, whoosh(.9, 3500), .1)
for m in (72, 76, 79): put(fx, s8 + 20.9, bell(m), .07, 0, .6)
for a in (5.1, 9.8): put(fx, S[2] + a, whoosh(1.2, 3000), .14)
# Reverb: decaying noise.
L = len(send) + 3 * SR; ir = rng.standard_normal((3 * SR, 2)) * np.exp(-np.arange(3 * SR) / SR * 2.4)[:, None]; ir[: int(.02 * SR)] = 0
wet = np.stack([np.fft.irfft(np.fft.rfft(send[:, c], L) * np.fft.rfft(ir[:, c], L), L)[: len(send)] for c in (0, 1)], 1); wet = np.stack([band(wet[:, c], 250, 6000) for c in (0, 1)], 1); wet *= .16 / (np.sqrt((wet ** 2).mean()) + 1e-9) * np.sqrt((send ** 2).mean()) * 4
fade = np.clip((END - t) / 2.2, 0, 1)[:, None] * np.clip(t / .3, 0, 1)[:, None]
def save(name, x):
    x = np.tanh(x[:N] * fade[:N] * 1.5); x *= .84 / np.abs(x).max(); w = wave.open(name, "wb"); w.setparams((2, 2, SR, 0, "NONE", "")); w.writeframes((x * 32767).astype("<i2").tobytes()); print(name, "rms by scene", [round(float(np.sqrt((x[int(a * SR):int(b * SR)] ** 2).mean())), 3) for a, b in zip(S, S[1:])])
save("out/music.wav", music + fx + wet)
