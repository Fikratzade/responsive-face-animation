# Responsive Face Animation

A cute robot face that lives in your browser and reacts to you through the webcam.
It follows you with its eyes, copies your smile, nods when you nod, and makes little robot sounds.

| Happy | Surprised | Sad |
| --- | --- | --- |
| ![happy](docs/images/face-happy.png) | ![surprised](docs/images/face-surprised.png) | ![sad](docs/images/face-sad.png) |
| **Sleepy** | **Curious** | **Angry** |
| ![sleepy](docs/images/face-sleepy.png) | ![curious](docs/images/face-curious.png) | ![angry](docs/images/face-angry.png) |

## What's in here

The project is three small parts, each in its own folder:

| Folder | What it does | How it runs |
| --- | --- | --- |
| [`face-renderer/`](face-renderer/README.md) | The animated face itself, drawn on a canvas (TypeScript + Vite). Also hosts the little message hub ("relay") everything talks through. | Docker |
| [`voice-renderer/`](voice-renderer/README.md) | The robot's voice: short synthesized beeps and chirps for each emotion and gesture. No audio files, all made with Web Audio. | Docker |
| [`brain/`](brain/README.md) | Python program that watches the webcam (OpenCV + MediaPipe), reads your face, and tells the robot what to do. | Directly on Windows (Docker can't reach the webcam) |

How they connect:

```
 webcam ─▶ brain (Python) ── JSON messages over WebSocket ──▶ relay ─┬─▶ face  (picture)
                                                                     └─▶ voice (sound)
```

You only open one page, http://localhost:5173. The voice loads itself into that page in the background.

## What you need

* **Docker Desktop**, for the face and the voice. You don't need Node.js installed.
* **Python 3.11 or newer** (tested with 3.14), for the brain.
* **A webcam.**
* A browser (Chrome or Edge).

## First-time setup

You only do this once. Open PowerShell in the project folder.

1. Set up the brain's Python environment and download the face-tracking model (about 3.6 MB):

   ```powershell
   cd brain
   py -3.14 -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   Invoke-WebRequest https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task -OutFile models/face_landmarker.task
   cd ..
   ```

   If you have a different Python version, change `-3.14` to yours (for example `-3.12`).

That's it. Docker builds the face and voice by itself the first time you start them.

## Running it

1. **Start the face and voice** (from the project folder):

   ```powershell
   docker compose up --build
   ```

   Leave that window running. Open http://localhost:5173 and you'll see the face.
   Click on the page once to turn the sound on (browsers don't play sound until you click).

2. **Start the brain** in a second PowerShell window:

   ```powershell
   cd brain
   .venv\Scripts\python -m face_brain
   ```

   A small preview window opens with your camera picture. Now look at the face page: it should look at you and react when you smile, nod or look surprised.

3. **To stop:** press `Q` in the brain's preview window, then `Ctrl+C` in the Docker window (or run `docker compose down`).

## Playing with it by hand

You don't need the brain or a webcam to try the face. The page has a test panel on the right (press `H` to show or hide it) with buttons for every expression and gesture, and a pad to move the eyes.

![face with test panel](docs/images/face-test-panel.png)

Keyboard shortcuts on the face page: `1`-`7` expressions, `B` blink, `N` nod, `S` shake, `T` tilt, `J` bounce, `W` wink, `L` look around, `M` follow the mouse.

You can also send commands from a terminal (plain Python, nothing to install):

```powershell
python face-renderer/tools/face_send.py happy
python face-renderer/tools/face_send.py gesture nod
python face-renderer/tools/face_send.py demo
```

http://localhost:5174 is the voice's "sound lab" page, for trying and tuning the sounds on their own. Don't keep it open next to the face page, or you'll hear every sound twice.

## When something goes wrong

* **The camera picture is black.** Press `C` in the brain's preview window to try the next camera, or `B` to try another capture mode. The brain also switches by itself if the picture stays black for 3 seconds, and remembers the camera that worked.
* **The face doesn't react.** Check that the brain's terminal printed "connected to face", and that the face page is open at http://localhost:5173. The brain keeps retrying, so you can start the two in any order.
* **No sound.** Click once on the face page. The little speaker icon in the bottom left shows whether sound is on.
* **Port already in use.** Something else is using 5173 or 5174. Stop it, or change the ports in `docker-compose.yml`.

## Learning more

Each folder has its own README with the details:

* [face-renderer/README.md](face-renderer/README.md): the face, the command format the brain sends (protocol v1), and Raspberry Pi notes.
* [voice-renderer/README.md](voice-renderer/README.md): how the sounds are made and how to tune them.
* [brain/README.md](brain/README.md): all the brain's options, camera keys, and how to plug in a different face.
