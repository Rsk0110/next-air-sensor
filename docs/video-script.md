# Demo video

2 minutes 16 seconds. The words below are what the video says; `video/captions.srt` has them as captions.

| Time | Words |
|---|---|
| 0:01 | More than 25 million people live in and around Delhi. |
| 0:07 | These are the air quality sensors we could find. |
| 0:10 | 79 of them. |
| 0:13 | But 7.8 million people still live more than 3 kilometres from one. |
| 0:20 | So who gets left out? |
| 0:22 | I'm Indian, and I study in Canada, |
| 0:25 | so I checked a city in each. |
| 0:27 | In Delhi, it's the poorest areas. |
| 0:30 | In Toronto, it's the most deprived ones. |
| 0:33 | Different cities, same pattern. |
| 0:37 | So here a question comes, right? |
| 0:39 | If you could add just one more sensor, |
| 0:42 | where would you put it? |
| 0:45 | And that's why I have built Next Air Sensor. |
| 0:50 | It looks at every square kilometre. |
| 0:52 | How many people live there, |
| 0:54 | how vulnerable they are, |
| 0:56 | and how close they are to traffic and industry. |
| 1:00 | Put together, |
| 1:01 | that shows where the need is. |
| 1:05 | Then it picks the spot that helps the most. |
| 1:08 | Then the next. |
| 1:09 | And the next. |
| 1:11 | Ten new sensors would bring 3.8 million more people within 3 kilometres of one. |
| 1:20 | This is the real tool, and it's live right now. |
| 1:23 | Add sensors one by one, and watch the need fade. |
| 1:27 | Every site comes with a reason. |
| 1:31 | You can check your own neighbourhood, |
| 1:36 | or try to beat the tool. |
| 1:39 | These five guesses covered 80% as much need. |
| 1:45 | And guess what, it isn't only Delhi. |
| 1:48 | The same code runs on Toronto, |
| 1:51 | where ten sensors would reach 1 million more people. |
| 1:55 | And this is all built on open data. |
| 1:59 | It doesn't measure pollution. |
| 2:00 | It shows where measuring matters the most. |
| 2:05 | So, we can't fix the air we don't measure, right? |
| 2:09 | Next Air Sensor shows where to start. |

## How it is made

The video is drawn by code from the same data as the map. The tool scenes use screenshots of the real page with an
animated cursor. The music and effects are generated from scratch. The voice recordings are not in this repository.

    cd video
    npm install
    node capture.mjs     # photograph the real page
    python sound.py      # music and effects
    python voice.py      # clean the recordings in video/voice, mix them in, write the captions
    node render.mjs      # draw every frame, into out/silent.mp4
    ffmpeg -i out/silent.mp4 -i out/mix.wav -c:v copy -c:a aac -b:a 256k next-air-sensor-demo.mp4

It needs Chrome, Node.js, FFmpeg, and Python with NumPy. `node same.mjs` tests that every frame looks the same
whether the film is played through or jumped to.
