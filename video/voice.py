"""Cleans the recordings, puts each phrase at its moment in the film, and mixes it over the music."""
import json, subprocess
import numpy as np
SR = 48000; S = json.load(open("cues.json"))["scenes"]; N = int(S[-1] * SR)
# recording: (start in the recording, end, moment in its scene, caption)
P = {1: [(.44, 4.02, 1.0, "More than 25 million people live in and around Delhi.")],
 2: [(.74, 3.22, .3, "These are the air quality sensors we could find."), (3.92, 5.30, 3.48, "79 of them."), (5.70, 5.98, 5.6, "But"), (6.96, 12.74, 6.4, "7.8 million people still live more than 3 kilometres from one.")],
 3: [(.40, 1.82, .25, "So who gets left out?"), (2.38, 5.04, 2.23, "I'm Indian, and I study in Canada,"), (5.54, 7.08, 5.35, "so I checked a city in each."), (7.68, 10.12, 7.45, "In Delhi, it's the poorest areas."), (10.58, 13.28, 10.4, "In Toronto, it's the most deprived ones."), (13.96, 16.0, 13.8, "Different cities, same pattern.")],
 4: [(.48, 2.02, .3, "So here a question comes, right?"), (2.36, 5.16, 2.15, "If you could add just one more sensor,"), (5.86, 6.86, 5.3, "where would you put it?")],
 5: [(.54, 4.46, .15, "And that's why I have built Next Air Sensor.")],
 6: [(.64, 2.76, .5, "It looks at every square kilometre."), (3.20, 4.50, 2.95, "How many people live there,"), (4.98, 6.44, 4.9, "how vulnerable they are,"), (6.74, 9.14, 6.85, "and how close they are to traffic and industry."), (9.84, 10.54, 10.0, "Put together,"), (11.0, 12.52, 11.15, "that shows where the need is.")],
 7: [(.50, 2.92, .4, "Then it picks the spot that helps the most."), (3.62, 4.36, 3.45, "Then the next."), (4.86, 5.58, 4.75, "And the next."), (6.28, 12.08, 6.7, "Ten new sensors would bring 3.8 million more people within 3 kilometres of one.")],
 8: [(.44, 3.42, .5, "This is the real tool, and it's live right now."), (3.92, 7.28, 3.75, "Add sensors one by one, and watch the need fade."), (7.68, 9.32, 7.45, "Every site comes with a reason."), (9.74, 11.30, 11.0, "You can check your own neighbourhood,"), (11.70, 12.98, 16.0, "or try to beat the tool."), (13.56, 17.40, 19.8, "These five guesses covered 80% as much need.")],
 9: [(.46, 3.46, .3, "And guess what, it isn't only Delhi."), (3.94, 6.02, 3.75, "The same code runs on Toronto,"), (6.76, 9.76, 6.5, "where ten sensors would reach 1 million more people.")],
 10: [(.34, 3.34, .3, "And this is all built on open data."), (3.86, 5.24, 4.05, "It doesn't measure pollution."), (5.64, 7.84, 5.8, "It shows where measuring matters the most.")],
 11: [(.74, 4.24, .3, "So, we can't fix the air we don't measure, right?"), (4.96, 7.64, 4.6, "Next Air Sensor shows where to start.")]}
CLEAN = ("highpass=f=85,afftdn=nr=8:nf=-60,equalizer=f=260:t=q:w=1.1:g=-2,equalizer=f=3800:t=q:w=1:g=2.2,equalizer=f=9500:t=q:w=.8:g=1.5,"
         "deesser=i=.25,acompressor=threshold=-24dB:ratio=3:attack=6:release=120:makeup=2")
smooth = lambda x, w: (lambda c: (c[np.minimum(np.arange(len(x)) + w // 2, len(x))] - c[np.maximum(np.arange(len(x)) - w // 2, 0)]) / w)(np.concatenate([[0], np.cumsum(x)]))  # moving average
db = lambda v: 10 ** (v / 20); voice = np.zeros(N); caps = []
for i, parts in P.items():
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f"voice/{i}.m4a", "-af", CLEAN, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout, "f4").astype(float)
    e = np.sqrt(np.maximum(smooth(x ** 2, 4800), 0)); x = x * db(-19) / np.sqrt((x[e > e.max() * .12] ** 2).mean())  # every recording equally loud
    for k, (a, b, at, text) in enumerate(parts):
        lo = max(a - .14, 0 if k == 0 else (parts[k - 1][1] + a) / 2); hi = min(b + .24, len(x) / SR if k == len(parts) - 1 else (b + parts[k + 1][0]) / 2)
        c = x[int(lo * SR):int(hi * SR)].copy(); f = min(int(.05 * SR), len(c) // 3); c[:f] *= np.linspace(0, 1, f); c[-f:] *= np.linspace(1, 0, f)
        t = S[i - 1] + at; j = int((t - (a - lo)) * SR); voice[j:j + len(c)] += c; caps.append((t, t + b - a, text)); assert t + b - a < S[i] - .05, (i, k)
for (a, b, x), (c, *_ ) in zip(caps, caps[1:]): assert b < c, x
m = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", "out/music.wav", "-f", "f32le", "-"], capture_output=True).stdout, "f4").reshape(-1, 2)[:N].astype(float)
on = np.zeros(N)
for a, b, _ in caps: on[int(max(a - .25, 0) * SR):int((b + .35) * SR)] = 1
duck = smooth(smooth(on, 8000), 8000)
m = np.pad(m, ((0, N - len(m)), (0, 0))); M = np.fft.rfft(m, axis=0); f = np.fft.rfftfreq(N, 1 / SR); low = np.fft.irfft(M * (1 - .5 * np.exp(-np.log2(np.maximum(f, 1) / 2200) ** 2 / 1.6))[:, None], N, axis=0)  # leave room where speech is clearest
bed = m * db(-9.5) * (1 - duck)[:, None] + low * db(-19) * duck[:, None]
mix = bed + voice[:, None]; mix.astype("<f4").tofile("out/mix.f32")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "out/mix.f32", "-af", "volume=4dB,alimiter=limit=.84:attack=3:release=60:level=0", "-ar", str(SR), "-c:a", "pcm_s24le", "out/mix.wav"], check=True)
sp = voice != 0; r = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
print("voice over music while speaking: %.1f dB" % (r(voice[duck > .99]) - r(bed[duck > .99].mean(1))))
q = next(i for i, c in enumerate(caps) if c[2] == "But"); caps[q:q + 2] = [(caps[q][0], caps[q + 1][1], "But " + caps[q + 1][2])]
end = [min(b + .4, n[0] - .04) for (_, b, _), n in zip(caps, caps[1:] + [(N / SR,)])]
ts = lambda t: "%02d:%02d:%02d,%03d" % (t // 3600, t // 60 % 60, t % 60, t * 1000 % 1000)
open("captions.srt", "w", encoding="utf8").write("\n".join(f"{n}\n{ts(a)} --> {ts(end[n - 1])}\n{x}\n" for n, (a, b, x) in enumerate(caps, 1)))
