/**
 * WebSocket relay: every JSON message a client sends is forwarded to every
 * OTHER connected client. The face is just one client; the brain (or
 * tools/face_send.py) is another. A browser page cannot host a WebSocket
 * server itself, which is why this small hub exists.
 *
 * Two ways to run it:
 *  - automatically inside `npm run dev` / `npm run preview` (see vite.config.ts), at /ws
 *  - standalone: `npm run relay` (default port 8765, path /ws), e.g. on a Raspberry Pi
 *    next to a static build. Then open the face with ?ws=ws://localhost:8765/ws
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';

/** Attach the relay to an existing Node HTTP server, handling upgrades on `path`. */
export function attachRelay(httpServer, { path = '/ws', log = console.log } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname !== path) return; // leave other upgrades (e.g. Vite HMR) alone
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws, req) => {
    const who = req.socket.remoteAddress;
    log(`[relay] client connected (${who}), ${wss.clients.size} total`);
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const text = data.toString();
      try {
        JSON.parse(text); // only forward JSON; the face validates the details
      } catch {
        log(`[relay] dropped non-JSON message: ${text.slice(0, 60)}`);
        return;
      }
      for (const client of wss.clients) {
        if (client !== ws && client.readyState === client.OPEN) client.send(text);
      }
    });
    ws.on('close', () => log(`[relay] client left, ${wss.clients.size} total`));
  });

  return wss;
}

// Standalone mode: `node server/relay.mjs [port]`
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2] ?? process.env.RELAY_PORT ?? 8765);
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('Face command relay. Connect a WebSocket to /ws\n');
  });
  attachRelay(server);
  server.listen(port, () => console.log(`[relay] listening on ws://0.0.0.0:${port}/ws`));
}
