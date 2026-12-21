/**
 * Optional: run the robot's voice (../voice-renderer, its own project and container)
 * inside this page, so face and sounds need only one URL. The voice connects to the
 * same relay and reacts to the same commands; the face knows nothing else about it.
 *
 *   default          http://<this host>:5174/embed.js (4174 when this page is the 4173 preview)
 *   ?voice=<url>     load it from somewhere else
 *   ?voice=0         no voice
 *
 * If the voice isn't running, the face works exactly as before.
 * Commands from the test panel and keyboard reach it as 'face-command' window events (main.ts).
 */
export function loadVoice(log: (text: string) => void): void {
  const param = new URLSearchParams(location.search).get('voice');
  if (param === '0') return;
  const port = location.port === '4173' ? 4174 : 5174;
  const url = param ?? `${location.protocol}//${location.hostname}:${port}/embed.js`;
  import(/* @vite-ignore */ url).then(
    () => log(`voice loaded (${url}); click or press a key for sound`),
    () => log(`no voice at ${url} (start it with docker compose up)`),
  );
}
