import process from 'node:process';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain JS module, no type declarations needed here
import { attachRelay } from './server/relay.mjs';

/** Runs the command relay inside the Vite dev and preview servers, at ws://<host>:<port>/ws */
function commandRelay(): Plugin {
  return {
    name: 'face-command-relay',
    configureServer(server) {
      if (server.httpServer) attachRelay(server.httpServer);
    },
    configurePreviewServer(server) {
      if (server.httpServer) attachRelay(server.httpServer);
    },
  };
}

export default defineConfig({
  plugins: [commandRelay()],
  server: {
    port: 5173,
    // Inside Docker on Windows, file change events don't cross the bind mount: poll instead.
    watch: process.env.VITE_POLLING ? { usePolling: true, interval: 300 } : undefined,
  },
  preview: { port: 4173 },
});
