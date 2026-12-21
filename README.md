# Responsive Face Animation

A robot face project, organised as one folder per part:

| Folder | What it is | Runs |
| --- | --- | --- |
| [`face-renderer/`](face-renderer/README.md) | The animated face (TypeScript + Vite, canvas) and its WebSocket command protocol. | Docker |
| [`voice-renderer/`](voice-renderer/README.md) | The robot's voice: short, cute gesture sounds for each emotion and head gesture, synthesized with Web Audio. Room to grow into speech. | Docker |
| [`brain/`](brain/README.md) | Python webcam brain (OpenCV + MediaPipe): follows you with its eyes, reads your expressions and head gestures, and answers like a friendly robot. | Natively (needs the webcam) |

```
 webcam ─▶ brain (Python, native) ─ JSON over WebSocket ─▶ relay ─┬─▶ face  (browser canvas, :5173)
                                                                  └─▶ voice (browser Web Audio, :5174)
```

The relay sends every command to every listener, so each renderer attaches on its own and the brain doesn't need to know how many there are.

## Quick start

1. Start the face and the voice (no Node install needed on the host):

   ```powershell
   docker compose up --build
   ```

   Open http://localhost:5173 for the face and http://localhost:5174 for the voice (click once there to turn the sound on).

2. Start the brain. The one-time setup (venv, packages, model file) is in [brain/README.md](brain/README.md). Then:

   ```powershell
   cd brain
   .venv\Scripts\python -m face_brain
   ```

The brain is renderer-agnostic: it emits neutral commands, and a small output adapter translates them for a renderer.
A renderer that speaks protocol v1, like the voice, just connects to the relay. A renderer with its own format needs one adapter in the brain; see [brain/README.md](brain/README.md#attaching-another-face-renderer).
