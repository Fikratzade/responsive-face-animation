import './style.css';
import { FaceController } from './face/controller.ts';
import { FaceRenderer } from './face/renderer.ts';
import { CommandConnection, defaultRelayUrl } from './net/connection.ts';
import type { Command } from './protocol.ts';
import { TestPanel } from './ui/testPanel.ts';
import { loadVoice } from './voice.ts';

/**
 * Wiring only. Data flows one way:
 *   WebSocket / test panel / keyboard  ->  Command  ->  FaceController (targets)
 *   requestAnimationFrame  ->  controller.update(dt)  ->  FaceFrame  ->  FaceRenderer.draw
 */
const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#face')!;
const controller = new FaceController();
const renderer = new FaceRenderer(canvas);

// ?panel=0 hides the test panel on start (e.g. Raspberry Pi kiosk); H toggles it.
const panel = new TestPanel(dispatch, params.get('panel') !== '0');

function dispatch(cmd: Command, source: string): void {
  controller.apply(cmd);
  if (source !== 'mouse') panel.log(`${source}: ${JSON.stringify(cmd)}`);
  // Commands from the panel and keyboard never go through the relay; announce them
  // in the page so add-ons such as the voice can react too.
  if (source !== 'ws') window.dispatchEvent(new CustomEvent('face-command', { detail: cmd }));
}

const url = defaultRelayUrl();
new CommandConnection(
  url,
  (cmd) => dispatch(cmd, 'ws'),
  (status) => panel.setStatus(status, url),
  (error, raw) => panel.log(`rejected (${error}): ${raw.slice(0, 80)}`),
);

// The robot's voice (../voice-renderer) plays along in this same page.
loadVoice((text) => panel.log(text));

let last = performance.now();
function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;
  renderer.draw(controller.update(dt));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
