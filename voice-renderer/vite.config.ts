import process from 'node:process';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    // Inside Docker on Windows, file change events don't cross the bind mount: poll instead.
    watch: process.env.VITE_POLLING ? { usePolling: true, interval: 300 } : undefined,
  },
  preview: { port: 4174, strictPort: true },
  test: { include: ['tests/**/*.test.ts'] },
});
