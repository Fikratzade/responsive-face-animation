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
  server: { port: 5173 },
  preview: { port: 4173 },
});
