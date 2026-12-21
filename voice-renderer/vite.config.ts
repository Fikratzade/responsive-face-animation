import process from 'node:process';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Serves the voice for embedding in other pages at a stable /embed.js, in dev
 * (forwarding to the TypeScript source) and in the production build (a real file).
 */
function embedEntry(): Plugin {
  return {
    name: 'voice-embed-entry',
    configureServer(server) {
      server.middlewares.use('/embed.js', (_req, res) => {
        res.setHeader('content-type', 'text/javascript');
        res.setHeader('access-control-allow-origin', '*');
        res.end("import '/src/embed.ts';\n");
      });
    },
  };
}

export default defineConfig({
  plugins: [embedEntry()],
  server: {
    port: 5174,
    strictPort: true,
    // The face page (another origin, e.g. :5173 or the Pi's address) loads /embed.js from here.
    cors: true,
    // Inside Docker on Windows, file change events don't cross the bind mount: poll instead.
    watch: process.env.VITE_POLLING ? { usePolling: true, interval: 300 } : undefined,
  },
  preview: { port: 4174, strictPort: true, cors: true },
  build: {
    rollupOptions: {
      input: { main: 'index.html', embed: 'src/embed.ts' },
      output: { entryFileNames: (chunk) => (chunk.name === 'embed' ? 'embed.js' : 'assets/[name]-[hash].js') },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
