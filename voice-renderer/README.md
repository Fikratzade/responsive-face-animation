# Voice Renderer

The robot's voice. For now it babbles short, cute robot phrases that go with each emotion and head gesture:
a happy giggle that climbs into a trill, a surprised "whoa!", a sad "oh-nooo" sigh, a grumpy buzzy grumble, a long sleepy yawn,
a curious "bee-boo-bee?", "boop-beep" for a nod, "no-no-no" for a shake, a boing for a bounce, a "ti-ti-ting" for a wink and scanning beeps
when it looks around. Each lasts from about half a second to a second and a half.
It is called a voice, not a sound player, because it is where speech will live later.

It listens to the same JSON commands as the face (protocol v1, see [face-renderer/README.md](../face-renderer/README.md#command-protocol-v1)),
so the brain drives it without any change. It is a separate project with its own Dockerfile and no code shared with the face.
Normally it runs inside the face page (see [Two ways to run it](#two-ways-to-run-it)), so you only open the face.

## Quick start

From the **repository root** (this starts the face, which hosts the command relay, and the voice):

```powershell
docker compose up --build
```

Open http://localhost:5173 (the face) and click or press a key once to turn the sound on (browsers only play sound after a click).
Then start the brain as usual, or send commands by hand (inside `face-renderer/`):

```powershell
python tools/face_send.py happy
python tools/face_send.py gesture bounce
python tools/face_send.py demo
```

To try and tune sounds, open the voice's own page, the "sound lab", at http://localhost:5174 instead of the face. It shows whether it is connected to the relay,
a live waveform of what it is saying, a button per sound, volume, voice pitch, mute (all remembered in the browser), and a log of what it heard and said.
Don't keep both open, or every sound plays twice.

URL options: `?ws=ws://host:port/ws` points at another relay. By default it uses port 5173 on the host that serves the page.

Checks, all in Docker:

```powershell
docker compose run --rm voice npm test
docker compose run --rm voice npm run typecheck
```

## How it attaches

```
 brain ──JSON──▶ relay (in the face's server, ws://localhost:5173/ws) ──┬──▶ face page   (port 5173)
                                                                        └──▶ voice page  (port 5174)
```

The relay sends every message to every other client, so the voice is just one more listener.
Any number of renderers can listen at once. The voice ignores messages it has no sound for, so the face can grow
new commands without breaking it.

### Two ways to run it

* **Inside another page (normal use).** The voice server also serves `/embed.js`. Any page can `import('http://<host>:5174/embed.js')`
  and the whole voice runs there, with no UI except a small "click for sound" hint until the first click or key press turns the sound on.
  The moment sound comes on it says hello with the happy giggle, so you know it works before the brain sends anything.
  It connects to that page's own `/ws` (where the face serves the relay), or to `?ws=...` from the page URL.
  The host page can also hand it commands that skip the relay (its own buttons or keyboard) with
  `window.dispatchEvent(new CustomEvent('face-command', { detail: cmd }))`.
  The face page does this by default (`face-renderer/src/voice.ts`). CORS is enabled on the voice server so another origin can load it.
* **On its own page** at http://localhost:5174, the sound lab with the test panel.

Both use the same `Voice` class (`src/voice/voice.ts`): relay connection, controller and synth wired together.

## Design

```
 relay ─▶ RelayConnection ─raw─▶ parseVoiceCommand ─▶ VoiceController ─SoundId─▶ Synth ─▶ speakers
                                                     (what and when)            (Web Audio)   └▶ scope
 test buttons ─────────────────────────────────────────────┘
```

| File | Responsibility |
| --- | --- |
| `src/protocol.ts` | The part of protocol v1 the voice reacts to: `expression`, `gesture`, `blink`, `reset`. Everything else is ignored. |
| `src/audio/recipe.ts` | A sound as data: a few `Tone`s on a timeline (wave, pitch path, volume, vibrato, filter). |
| `src/audio/sounds.ts` | **The sound vocabulary.** One recipe per emotion and gesture, and which command plays which sound. Tune here. |
| `src/audio/synth.ts` | Plays a recipe with the Web Audio API, slightly different every time. |
| `src/voice/voice.ts` | A complete running voice: relay connection, controller and synth wired together. |
| `src/embed.ts` | Runs the voice inside another page (served as `/embed.js`), with a "click for sound" hint. |
| `src/main.ts` | The sound lab page. |
| `src/voice/controller.ts` | Decides what to say and when. Pure logic, unit-tested. |
| `src/net/connection.ts` | Listen-only WebSocket client with auto-reconnect. |
| `src/ui/panel.ts`, `src/ui/scope.ts` | Test page and the live waveform. |
| `tests/` | Vitest unit tests for the controller and the parser. |

### How the sounds are made

There are no audio files. Every sound is synthesized when it plays, from a few lines of numbers in `sounds.ts`:

* A sound is a short **phrase**: a few quick beeps whose melody tells the emotion, usually ending in one longer, expressive note.
  Rising melodies sound happy or questioning, falling ones sad or "no".
* Each **tone** is an oscillator (`sine` is soft, `triangle` a bit woody, `square` buzzy) whose pitch **glides** through a
  list of frequencies.
* **FM** (a second oscillator wobbling the pitch very fast) gives the electronic, slightly metallic robot tone.
  Whole-number ratios sound warm, odd ones like 1.41 sound more robotic.
* **Vibrato**: a slow wobble for sad or sleepy, a fast one for a grumpy growl, and a square-shaped one that jumps between two
  pitches for a "dee-dee-dee" trill.
* A **volume envelope** fades in over a few milliseconds, holds, and releases, so notes are full but never click.
  A **low-pass filter** keeps buzzy waves soft.
* Every time a sound plays, its pitch varies by up to ±5% and its tempo by up to ±8%, so it never sounds like a recording.
  The brain's `intensity` changes the volume, so a slight smile gets a softer chirp.
* All tones go through a master volume and a compressor (so overlapping tones don't clip) to the speakers.

The `phrase()` helper in `recipe.ts` writes a run of beeps in one line. To make a new sound, add a recipe to `SOUNDS` and its button appears on the page. To change which sound answers an emotion, edit
`EXPRESSION_SOUND` or `GESTURE_SOUND`. `neutral` is quiet by default.

### When it speaks

The brain sends a lot: gaze 15 times a second, and the same expression again whenever its intensity changes.
A robot that beeps at all of that is annoying, so the controller has a few rules:

* An expression makes a sound only when it **changes**. Intensity updates are silent.
* Gaze, idle and blink are silent. Gestures always ask for their sound.
* One sound at a time. If an expression and a gesture arrive together (the brain does that), they play one after the other with a short gap.
* At most 2 sounds wait. A sound that waited more than 2 s is dropped, because it would answer something long gone.
* The same sound isn't repeated within 2.5 s.
* While the sound is off (before the first click, or muted), nothing piles up for later.

Tune these in `DEFAULT_VOICE_CONFIG` in `src/voice/controller.ts`.

### Growing into speech later

Speech would be another output next to the `Synth`, for example a text-to-speech engine, with a new protocol message such as
`{"type":"say","text":"hi!"}` in `protocol.ts`. The controller already makes sure only one thing is said at a time,
so it is the place to choose between a gesture sound and a spoken line. The brain would get a matching `Say` command.

## Raspberry Pi / kiosk notes

Build static files (including `embed.js`) and serve them on port 4174, next to the face preview on 4173, which loads the voice from there:

```powershell
docker compose run --rm -p 4174:4174 voice sh -c "npm run build && npm run preview"
```

In a kiosk with no one to click, start Chromium with `--autoplay-policy=no-user-gesture-required` and the sound turns on by itself.
Open only the face in the kiosk.

## Tech stack

* TypeScript + Vite, no UI framework and no audio library: the Web Audio API is built into every browser.
* Vitest for unit tests.
* Docker for everything; nothing is installed on the host.
