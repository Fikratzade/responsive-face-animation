# Brain

The robot's "brain": it watches the webcam, finds faces with MediaPipe, and tells the face what to do.
Right now it has two reflexes:

* **Gaze follow.** The face looks at you and follows you as you move. When you leave, it goes back to idle wandering.
* **Smile mirror.** When you smile, the face smiles back, about as much as you do.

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

A preview window shows the camera (mirrored like a selfie), the face box, where the robot is looking and your smile score.
Press `q` or `Esc` in it, or Ctrl+C in the terminal, to stop; the face is left neutral with idle gaze.
The brain keeps running if the face isn't up, and connects when it appears.

| Option | Meaning |
| --- | --- |
| `--list-cameras` | Show working camera indices and exit. |
| `--camera N` | Camera index (default 0). |
| `--backend msmf\|dshow\|any` | OpenCV capture backend. Default on Windows: Media Foundation (`msmf`). |
| `--size 640x480` | Capture size. Larger frames are downscaled to this width. |
| `--face-url ws://host:5173/ws` | The face's WebSocket relay (default `ws://localhost:5173/ws`). |
| `--no-face` | Don't connect to any face, only log the commands. |
| `--no-preview` | No window (headless, e.g. on a Pi). |
| `--no-gaze`, `--no-smile` | Turn a reflex off. |
| `--no-mirror` | The camera image is already mirrored; don't flip gaze x. |
| `-v` | Debug logging, including every gaze command. |

Tests (pure logic, no camera needed):

```powershell
.venv\Scripts\python -m unittest discover -s tests -t .
```

### Troubleshooting

* **Black preview at about 1 fps.** That was DirectShow negotiating an uncompressed format the ASUS webcam only delivers very slowly. The brain now uses Media Foundation and asks for MJPG; if another camera shows the same, try `--backend dshow` or `--backend any`. It also logs a warning after 3 s of black frames.
* **`--list-cameras`** prints each camera's brightness, so a black (IR or virtual) camera is easy to spot.

## Design

```
 FrameSource ──frame──▶ FacePerceiver ──Percept──▶ Brain ──Commands──▶ FaceOutput(s)
 (webcam)               (MediaPipe)               behaviors           (canvas face, console, …)
                                                  GazeFollow
                                                  SmileMirror
```

Each arrow crosses a small interface (a `typing.Protocol`), so each box can be replaced alone:

| Layer | Interface | Today | Swap it for |
| --- | --- | --- | --- |
| Input | `sources.FrameSource` | `OpenCVCamera` (any USB/laptop cam) | a Picamera2 source on a Raspberry Pi |
| Perception | `perception.FacePerceiver` | `MediaPipeFacePerceiver` (478 landmarks + 52 blendshapes) | another face model |
| Decisions | `behaviors.Behavior` | `GazeFollow`, `SmileMirror` | more reflexes, or slower "thinking" skills |
| Output | `outputs.FaceOutput` | `WebSocketFaceOutput` (protocol v1) + `ConsoleOutput` | any other renderer |

The middle is deliberately neutral:

* **`types.py`** has `FaceObservation` (face position and size in normalised image coordinates, plus blendshape scores) and `Percept` (a timestamp and the faces). No OpenCV or MediaPipe types leak past the perceiver.
* **`commands.py`** has renderer-agnostic intents: `LookAt`, `ReleaseGaze`, `SetExpression`, `Blink`, `Gesture`, `SetIdle`, `Reset`.
* **Behaviors are pure.** They get time from the percept, do no I/O and never sleep, so they are deterministic and unit-tested with fake percepts. A behavior that raises is logged and skipped; it can't stop the robot.
* **`app.py` is the only place that picks concrete parts** (the composition root). A Pi build changes only that wiring.

### Attaching another face renderer

Write a class with `start()`, `send(commands)` and `close()` (see `outputs/base.py`), translate each `Command` to whatever your renderer understands, and add it to the outputs list in `app.py`.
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

**Smile.** The score is the mean of MediaPipe's `mouthSmileLeft` and `mouthSmileRight` blendshapes, smoothed.
It switches on above 0.45 and off below 0.25 (hysteresis, so no flicker), with at least 0.4 s between switches. While smiling, the face's `happy` intensity follows your score (0.5 to 1), resent only on clear changes.

Tune both in `GazeFollowConfig` and `SmileMirrorConfig` (`behaviors/`).

## Files

| File | Responsibility |
| --- | --- |
| `face_brain/__main__.py` | Command line options. |
| `face_brain/app.py` | Run loop and wiring of the concrete parts. |
| `face_brain/types.py` | `FaceObservation`, `Percept`. |
| `face_brain/commands.py` | What a face can be asked to do. |
| `face_brain/brain.py` | Runs the behaviors, isolates failures. |
| `face_brain/filters.py` | One Euro filter. |
| `face_brain/sources/` | `FrameSource` interface, OpenCV camera, camera listing. |
| `face_brain/perception/` | `FacePerceiver` interface, MediaPipe Face Landmarker. |
| `face_brain/behaviors/` | `Behavior` interface, gaze follow, smile mirror. |
| `face_brain/outputs/` | `FaceOutput` interface, protocol v1 mapping, WebSocket client, console, fan-out. |
| `face_brain/preview.py` | Debug window. |
| `tests/` | Unit tests for behaviors, protocol mapping and the brain. |
| `models/` | MediaPipe model file (downloaded, not committed). |

## Raspberry Pi later

Use Raspberry Pi OS 64-bit and check that MediaPipe ships a Linux aarch64 wheel for the Pi's Python.
A USB webcam works with `OpenCVCamera` as is; for the Pi camera module, add a Picamera2 `FrameSource` and select it in `app.py`.
Run with `--no-preview`, and point `--face-url` at wherever the face runs (it can be Chromium in kiosk mode on the same Pi).
