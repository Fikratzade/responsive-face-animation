# Responsive Face Animation

A robot face project, organised as one folder per part:

| Folder | What it is |
| --- | --- |
| [`face-renderer/`](face-renderer/README.md) | The animated face (TypeScript + Vite, canvas) and its WebSocket command protocol. |
| *(later)* `brain/` | Python camera brain (OpenCV/MediaPipe) that sends commands to the face. |

Run everything with Docker (no Node install needed on the host):

```powershell
docker compose up --build
```

Then open http://localhost:5173. See [face-renderer/README.md](face-renderer/README.md) for controls, architecture and the command protocol.
