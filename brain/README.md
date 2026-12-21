# Brain

The robot's "brain": it watches the webcam, finds faces with MediaPipe, and tells the face what to do.
It behaves like a cute, friendly robot. Its reflexes:

* **Gaze follow.** The face looks at you and follows you as you move. When you leave, it goes back to idle wandering.
* **Emotion response.** It reads six expressions from your face: happy, surprised, sad, angry, sleepy (yawning or heavy eyes) and curious (one eyebrow raised).
  With the default `playful` personality it mostly mirrors you, and sometimes answers in a fun way: a bounce or a wink when you smile, a sympathetic tilt when you look sad.
  It never gets angry back; it looks a bit worried instead. `--personality mirror` copies you exactly.
* **Head gestures.** It nods when you nod, shakes when you shake your head, tilts when you hold your head tilted, and winks back when you wink.

It runs natively (not in Docker), because containers on Windows can't reach the webcam.

## Setup (Windows, once)

Python 3.11+ (tested with 3.14.7). From `brain/`:

```powershell
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Invoke-WebRequest https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task -OutFile models/face_landmarker.task
```

`requirements.txt` pins exact tested versions; `pyproject.toml` lists the direct dependencies (`mediapipe`, `websockets`).
Don't add `opencv-python`: MediaPipe already brings `opencv-contrib-python`, and both provide `cv2`.

## Run

Start the face first (`docker compose up` in the repository root, then open http://localhost:5173), then from `brain/`:

```powershell
.venv\Scripts\python -m face_brain
```

A preview window shows the camera (mirrored like a selfie), the face box, where the robot is looking, a bar per emotion score (the tick is where it reacts) and what it is answering with.
Keys in the preview window:

| Key | Action |
| --- | --- |
| `C` | Next camera |
| `B` | Next capture backend (Media Foundation / DirectShow on Windows) |
| `0`-`3` | Pick a camera by index |
| `A` | Automatic camera switching on/off |
| `Q`, `Esc` | Quit |

The current camera, backend and state ("ok", "black image", "no frames") are shown at the top.
If the picture stays black or frozen for 3 seconds (lid closed, monitor plugged in, another app took the camera), the brain switches to the next camera/backend by itself and keeps trying until one works.
The last camera that delivered a real picture is remembered in `settings.local.json` (not committed) and used next time.

Press `q` or `Esc` in it, or Ctrl+C in the terminal, to stop; the face is left neutral with idle gaze.
The brain keeps running if the face isn't up, and connects when it appears.

| Option | Meaning |
| --- | --- |
| `--list-cameras` | Show every camera on every backend with its brightness, and exit. |
| `--camera N` | Camera index (default: the last one that worked, else 0). |
| `--backend msmf\|dshow\|any` | OpenCV capture backend (default: the last one that worked, else `msmf` on Windows). |
| `--no-auto-camera` | Don't switch cameras by itself. |
| `--size 640x480` | Capture size. Larger frames are downscaled to this width. |
| `--face-url ws://host:5173/ws` | The face's WebSocket relay (default `ws://localhost:5173/ws`). |
| `--no-face` | Don't connect to any face, only log the commands. |
| `--no-preview` | No window (headless, e.g. on a Pi). |
| `--personality playful\|mirror` | How it answers your expressions (default `playful`). |
| `--no-gaze`, `--no-emotions`, `--no-gestures` | Turn a reflex off. |
| `--no-mirror` | The camera image is already mirrored; don't flip gaze x. |
| `-v` | Debug logging, including every gaze command. |

Tests (pure logic, no camera needed):

```powershell
.venv\Scripts\python -m unittest discover -s tests -t .
```

### Troubleshooting

* **Black preview at about 1 fps.** That was DirectShow negotiating an uncompressed format the ASUS webcam only delivers very slowly. The brain asks every camera for MJPG, which fixes it on both backends.
* **Black after plugging in a monitor or closing the lid.** With the lid closed the built-in webcam sees nothing, and docking can reorder devices. Wait 3 s for the automatic switch, or press `C`/`B` in the preview. An external or phone camera (e.g. Camo) shows up as another index.
* **`--list-cameras`** prints each camera's brightness on each backend, so a black (IR or covered) camera is easy to spot.

## Design

```
 FrameSource ──frame──▶ FacePerceiver ──Percept──▶ Brain ──Commands──▶ FaceOutput(s)
 (webcam)               (MediaPipe)               behaviors           (canvas face, console, …)
                                                  GazeFollow
                                                  EmotionResponse
                                                  HeadGestures
```

Each arrow crosses a small interface (a `typing.Protocol`), so each box can be replaced alone:

| Layer | Interface | Today | Swap it for |
| --- | --- | --- | --- |
| Input | `sources.FrameSource` | `OpenCVCamera` (any USB/laptop cam) | a Picamera2 source on a Raspberry Pi |
| Perception | `perception.FacePerceiver` | `MediaPipeFacePerceiver` (478 landmarks + 52 blendshapes) | another face model |
| Decisions | `behaviors.Behavior` | `GazeFollow`, `EmotionResponse`, `HeadGestures` | more reflexes, or slower "thinking" skills |
| Output | `outputs.FaceOutput` | `WebSocketFaceOutput` (protocol v1) + `ConsoleOutput` | any other renderer |

The middle is deliberately neutral:

* **`types.py`** has `FaceObservation` (face position and size in normalised image coordinates, plus blendshape scores) and `Percept` (a timestamp and the faces). No OpenCV or MediaPipe types leak past the perceiver.
* **`commands.py`** has renderer-agnostic intents: `LookAt`, `ReleaseGaze`, `SetExpression`, `Blink`, `Gesture`, `SetIdle`, `Reset`.
* **Behaviors are pure.** They get time from the percept, do no I/O and never sleep, so they are deterministic and unit-tested with fake percepts. A behavior that raises is logged and skipped; it can't stop the robot.
* **`app.py` is the only place that picks concrete parts** (the composition root). A Pi build changes only that wiring.

### Attaching another face renderer

A renderer that understands protocol v1 needs nothing here: it connects to the same relay and hears every command, like [`voice-renderer/`](../voice-renderer/README.md) does.
For a renderer with its own format, write a class with `start()`, `send(commands)` and `close()` (see `outputs/base.py`), translate each `Command` to whatever your renderer understands, and add it to the outputs list in `app.py`.
`send` is called from the camera loop, so do network I/O on a background thread like `outputs/websocket_face.py` does.
`MultiOutput` can drive several faces at once. The canvas face's wire format lives only in `outputs/face_protocol_v1.py`.

### Adding smarter skills later (for example a cloud AI)

The plan is hybrid: fast reflexes stay local and run every frame, and a slower skill can call a cloud model now and then (who is this, what are they doing, what should the robot say or feel).
Such a skill is just another `Behavior`: in `update` it decides whether it is time to ask, starts the request on a background thread, and on a later frame returns the commands once the answer is in.
The camera loop never waits on it. If two behaviors want to set the expression, put an arbiter in `Brain` (for example by priority); it isn't needed yet with one expression behavior.

### How the reflexes work

**Gaze.** The face centre in the image (0..1) becomes gaze (-1..1). X is mirrored, because a camera facing you sees you flipped: when you step to your right you move to the image's left, but the robot must look to its viewer's right.
A gain above 1 lets the eyes reach the edge before you leave the picture. The position goes through a One Euro filter (steady when you're still, little lag when you move), then `LookAt` is sent at most 15 times a second and only when it moved more than a small dead zone.
It is refreshed before the face's `holdMs` runs out. After 0.8 s without a face, `ReleaseGaze` hands the eyes back to idle wandering. With several faces, it follows the largest (usually the closest).

**Emotions.** MediaPipe gives 52 blendshapes per face (ARKit names, 0..1), such as how much each lip corner smiles or each brow is lowered.
`emotions.py` turns them into six scores with small, readable formulas based on the Facial Action Coding System. For example, sad is lip corners down plus inner brows up, and angry is brows lowered plus a wrinkled nose or pressed lips.
These are heuristics, not a trained classifier, so they are easy to read and tune.
Before scoring, it subtracts your own resting face: for the first 2 seconds it learns it quickly, and after that slowly and only while you look calm, so a naturally low brow isn't read as anger.
It forgets after 10 s without a face, in case someone new shows up.
The scores are smoothed, and an emotion must stay above its "on" threshold for a short hold time (long for sleepy, so talking isn't a yawn).
The robot keeps responding until the score drops below "off" (hysteresis), or until another emotion is clearly stronger.
Each emotion maps to a list of weighted `Reaction`s (expression, intensity gain, optional gesture), so the same smile doesn't always get the same answer. Edit `PLAYFUL` or add a personality in `behaviors/emotion_response.py`.

**Head gestures.** Head pitch, yaw and roll come from MediaPipe's face transformation matrix.
A nod is at least two up/down swings of 7 degrees or more within 1.2 s, while the head doesn't turn much (a shake is the same on yaw).
A tilt is a roll of 14 degrees or more held for 0.6 s. A wink is one eye closed and the other open for 0.12 to 0.8 s.
After answering a gesture it waits 2 s.

Tune everything in `GazeFollowConfig`, `EmotionConfig` and `HeadGestureConfig` (`behaviors/`).

## Files

| File | Responsibility |
| --- | --- |
| `face_brain/__main__.py` | Command line options. |
| `face_brain/app.py` | Run loop and wiring of the concrete parts. |
| `face_brain/types.py` | `FaceObservation`, `Percept`. |
| `face_brain/commands.py` | What a face can be asked to do. |
| `face_brain/brain.py` | Runs the behaviors, isolates failures. |
| `face_brain/filters.py` | One Euro filter. |
| `face_brain/sources/` | `FrameSource` interface, OpenCV camera, `SelectableCamera` (runtime switching, auto-fallback), camera listing. |
| `face_brain/settings.py` | Remembers local choices (last working camera) in `settings.local.json`. |
| `face_brain/perception/` | `FacePerceiver` interface, MediaPipe Face Landmarker. |
| `face_brain/emotions.py` | Emotion scores from blendshapes, and the resting-face baseline. |
| `face_brain/behaviors/` | `Behavior` interface, gaze follow, emotion response (with personalities), head gestures. |
| `face_brain/outputs/` | `FaceOutput` interface, protocol v1 mapping, WebSocket client, console, fan-out. |
| `face_brain/preview.py` | Debug window. |
| `tests/` | Unit tests for behaviors, protocol mapping and the brain. |
| `models/` | MediaPipe model file (downloaded, not committed). |

## Raspberry Pi later

Use Raspberry Pi OS 64-bit and check that MediaPipe ships a Linux aarch64 wheel for the Pi's Python.
A USB webcam works with `OpenCVCamera` as is; for the Pi camera module, add a Picamera2 `FrameSource` and select it in `app.py`.
Run with `--no-preview`, and point `--face-url` at wherever the face runs (it can be Chromium in kiosk mode on the same Pi).
