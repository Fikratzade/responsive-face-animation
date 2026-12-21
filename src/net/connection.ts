import { parseCommand, type Command } from '../protocol.ts';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

/**
 * WebSocket client that receives commands from the relay. Reconnects forever
 * with backoff, so the brain and the face can start in any order.
 */
export class CommandConnection {
  private ws: WebSocket | null = null;
  private retryMs = 500;

  constructor(
    private url: string,
    private onCommand: (cmd: Command, raw: string) => void,
    private onStatus: (s: ConnectionStatus) => void = () => {},
    private onReject: (error: string, raw: string) => void = () => {},
  ) {
    this.connect();
  }

  private connect(): void {
    this.onStatus('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retryMs = 500;
      this.onStatus('open');
    };
    ws.onmessage = (ev) => {
      const raw = typeof ev.data === 'string' ? ev.data : '';
      const res = parseCommand(raw);
      if (res.ok) this.onCommand(res.command, raw);
      else this.onReject(res.error, raw);
    };
    ws.onclose = () => {
      this.onStatus('closed');
      setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 5000);
    };
    ws.onerror = () => ws.close();
  }
}

/** Default: the relay that the Vite dev/preview server hosts on the same origin. Override with ?ws=... */
export function defaultRelayUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('ws');
  if (fromQuery) return fromQuery;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}
