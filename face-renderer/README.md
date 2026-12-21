# Responsive Face Animation

A cute robot face drawn on an HTML canvas, driven by small JSON commands over a WebSocket.
Every change (expression, gaze, gestures) is eased by springs, so nothing ever snaps.
It feels alive on its own: idle blinks, double blinks, tiny eye jitters, wandering gaze, breathing and sway.

This is part one of a robot face project. The Python brain in [`../brain/`](../brain/README.md) (camera + OpenCV/MediaPipe,
later possibly on a Raspberry Pi running Chromium in kiosk mode) sends the same commands.

## Quick start

With Docker (recommended, nothing to install on the host). From the **repository root**:

```powershell
docker compose up --build
```

The container runs the Vite dev server with the command relay. Source files are mounted into it,
so edits reload live. Stop it with `docker compose down`.

Without Docker it needs Node.js 20+: `npm install`, then `npm run dev` inside `face-renderer/`.

Open http://localhost:5173. Press keys or use the panel on the right:

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| 1-7 | neutral, happy, sad, surprised, angry, sleepy, curious | B | blink |
| N | nod | S | shake |
| T | head tilt | J | bounce (jump) |
| W | wink | L | look around |
| M | eyes follow the mouse | I | idle life on/off |
| R | reset | H | hide/show panel |
| F | fullscreen | | |

Send commands from another terminal, exactly as the brain will (Python 3.8+, standard library only, run inside `face-renderer/`):

```powershell
python tools/face_send.py happy
python tools/face_send.py gesture nod
python tools/face_send.py gaze 0.6 -0.2
python tools/face_send.py demo
```

URL options: `?panel=0` hides the panel at start (kiosk), `?ws=ws://host:port/ws` points at another relay,
`?voice=0` turns the voice off, `?voice=<url>` loads it from elsewhere.

### The voice in the same page

`src/voice.ts` loads the robot's voice ([`../voice-renderer/`](../voice-renderer/README.md), its own project and container) into this page from
`http://<host>:5174/embed.js`, so face and sounds need only one URL. The voice listens to the relay by itself; the face knows nothing else about it.
The first click or key press on the page turns the sound on (it answers with a happy giggle), and a small "click for sound" hint shows until then.
The test panel and keyboard make sounds too: they don't go through the relay, so `main.ts` announces them as `face-command` window events, which the voice listens to.
If the voice container isn't running, the panel logs that and the face works as before.

## Architecture

```
 brain (Python)         ─┐
 tools/face_send.py     ─┼─ JSON over WebSocket ─▶  relay  ─▶  browser: CommandConnection
 anything else          ─┘                       (server/relay.mjs)          │
                                                                              ▼
 test panel / keyboard / mouse ──────────── Command ──────────────▶  protocol.parseCommand
                                                                              │
                                                                              ▼
                                                    FaceController.apply()  sets TARGETS
                                                                              │
                              requestAnimationFrame ─▶ FaceController.update(dt)
                                                       springs + idle life + blinks + gestures
                                                                              │ FaceFrame (plain numbers)
                                                                              ▼
                                                              FaceRenderer.draw(frame)  → canvas
```

The rule that keeps it smooth: **commands never draw anything and never set what you see.
They only move targets.** The controller moves the visible values toward the targets a bit every frame.

| File | Responsibility |
| --- | --- |
| `src/protocol.ts` | The command contract: types and validation. The only thing a brain needs to know. |
| `src/face/spring.ts` | Damped spring (frame-rate independent) plus easing helpers. |
| `src/face/params.ts` | The face as numbers (`ShapeParams`), expression presets, and spring tuning per value. |
| `src/face/controller.ts` | Applies commands, runs the idle "alive" layer, blinks and gestures, outputs a `FaceFrame`. |
| `src/face/renderer.ts` | Stateless canvas drawing of a `FaceFrame`: eyes, eyeballs, lids, brows, mouth, blush. |
| `src/net/connection.ts` | WebSocket client with auto-reconnect. |
| `src/voice.ts` | Loads the optional voice into this page. |
| `src/ui/testPanel.ts` | Test panel, keyboard shortcuts, follow-mouse. Emits the same `Command`s as the network. |
| `server/relay.mjs` | Tiny WebSocket hub: forwards each JSON message to all other clients. |
| `vite.config.ts` | Runs the relay inside `npm run dev` / `npm run preview` at `/ws`. |
| `Dockerfile` | Node dev image; `../docker-compose.yml` runs it. |
| `tools/face_send.py` | Stdlib-only Python sender and a reference for the brain. |

### How the smoothness works

* **Springs.** Every value (each eyelid, mouth curve, eye size, blush, gaze, head position)
  is a damped spring with its own speed (`SPRING_TUNING` in `params.ts`). Eyes are fast like real
  saccades; blush and head are slow and heavy. A few values (eye size, mouth width, head tilt) are
  slightly under-damped, which gives a gentle squishy settle instead of a mechanical stop.
* **Expressions are numbers, not drawings.** `happy` is "lower lids up with a curve, big smile,
  blush". Switching expressions just retargets ~15 numbers and they all blend together.
  `intensity` scales any expression from neutral.
* **Eyes lead, head follows.** Gaze moves the eyeballs quickly and the whole face a little, slowly.
* **Blinks and gestures are time curves** that start and end at zero (`smoothstep`, `sin` bells),
  layered on top of the springs, so they can never cause a jump.
* **Idle life:** random blinks (15% double), a blink sometimes during big eye jumps or expression
  changes, micro-saccades, gaze wandering, breathing and slow sway from overlapping sine waves.

To tune the feel, change `SPRING_TUNING` and the presets in `src/face/params.ts`. To restyle, change `THEME` in `src/face/renderer.ts`.

## Command protocol (v1)

One JSON object per WebSocket text message. Connect to the relay at `ws://<host>:5173/ws`
(dev), `ws://<host>:4173/ws` (preview), or `ws://<host>:8765/ws` (standalone relay).
The relay forwards every JSON message to all other clients. The face ignores invalid messages
and shows them as "rejected" in the panel log.

| Message | Meaning |
| --- | --- |
| `{"type":"expression","name":"happy"}` | Blend to an expression. Names: `neutral`, `happy`, `sad`, `surprised`, `angry`, `sleepy`, `curious`. |
| `{"type":"expression","name":"sad","intensity":0.5}` | Optional `intensity` 0..1 (default 1). |
| `{"type":"gaze","x":0.4,"y":-0.2}` | Look at a point. `x` -1 (screen left) .. 1 (right), `y` -1 (up) .. 1 (down). Held for `holdMs` (default 3000), then idle wandering resumes. Stream it at 10-30 Hz to track someone. |
| `{"type":"gaze_release"}` | Give gaze back to idle wandering now. |
| `{"type":"blink"}` | One blink. |
| `{"type":"gesture","name":"nod"}` | One-shot gesture: `nod`, `shake`, `tilt`, `bounce`, `wink`, `look_around`. |
| `{"type":"idle","enabled":false}` | Turn idle life (auto blinks, wandering, breathing) off or on. |
| `{"type":"reset"}` | Neutral expression, idle gaze, cancel gestures. |

Gaze is in the face's screen space. Mapping "where the person is in the camera image" to
"where the face should look" (mirroring, offsets) is the brain's job.

A brain in Python only needs this (or the `FaceClient` class in `tools/face_send.py`):

```python
import json, websockets, asyncio   # or the stdlib FaceClient

async def main():
    async with websockets.connect("ws://localhost:5173/ws") as ws:
        await ws.send(json.dumps({"type": "expression", "name": "happy"}))

asyncio.run(main())
```

## Raspberry Pi / kiosk notes

```powershell
docker compose run --rm -p 4173:4173 face sh -c "npm run build && npm run preview"
```

That builds static files into `dist/` and serves them, plus the relay, on port 4173.

Then point Chromium at `http://localhost:4173/?panel=0` in kiosk mode. For the voice, also run the voice preview on port 4174
(see [voice-renderer/README.md](../voice-renderer/README.md#raspberry-pi--kiosk-notes)); the face page loads it from there,
and `--autoplay-policy=no-user-gesture-required` lets it play without a click. Or serve `dist/` with any
static server and run `npm run relay` (port 8765), opening the face with `?ws=ws://localhost:8765/ws`.

## Tech stack

* TypeScript + Vite, no UI framework, no animation library: the motion code is all in `src/face/`.
* Canvas 2D for drawing.
* [`ws`](https://github.com/websockets/ws) for the Node relay.
* Python standard library for the sender.
