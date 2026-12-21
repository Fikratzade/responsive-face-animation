# Responsive Face Animation

A robot face project, organised as one folder per part:

| Folder | What it is | Runs |
| --- | --- | --- |
| [`face-renderer/`](face-renderer/README.md) | The animated face (TypeScript + Vite, canvas) and its WebSocket command protocol. | Docker |
| [`brain/`](brain/README.md) | Python webcam brain (OpenCV + MediaPipe): follows you with its eyes, reads your expressions and head gestures, and answers like a friendly robot. | Natively (needs the webcam) |

```
 webcam ─▶ brain (Python, native) ─ JSON over WebSocket ─▶ relay ─▶ face (browser canvas)
```

## Quick start

1. Start the face (no Node install needed on the host):

   ```powershell
   docker compose up --build
   ```

   Open http://localhost:5173.

2. Start the brain. The one-time setup (venv, packages, model file) is in [brain/README.md](brain/README.md). Then:

   ```powershell
   cd brain
   .venv\Scripts\python -m face_brain
   ```

The brain is renderer-agnostic: it emits neutral commands, and a small output adapter translates them for a renderer.
Another face renderer can be attached by adding one adapter; see [brain/README.md](brain/README.md#attaching-another-face-renderer).
