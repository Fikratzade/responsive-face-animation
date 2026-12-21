export type ConnectionStatus = 'connecting' | 'open' | 'closed';

/**
 * WebSocket client for the command relay. Listen-only, reconnects forever
 * with backoff, so the brain, the face and the voice can start in any order.
 */
export class RelayConnection {
  private retryMs = 500;

  constructor(
    private url: string,
    private onMessage: (raw: string) => void,
    private onStatus: (s: ConnectionStatus) => void = () => {},
  ) {
    this.connect();
  }

  private connect(): void {
    this.onStatus('connecting');
    const ws = new WebSocket(this.url);
    ws.onopen = () => {
      this.retryMs = 500;
      this.onStatus('open');
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') this.onMessage(ev.data);
    };
    ws.onclose = () => {
      this.onStatus('closed');
      setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 5000);
    };
    ws.onerror = () => ws.close();
  }
}

/**
 * The relay lives in the face's server (port 5173, path /ws) on the same machine
 * that serves this page. Override with ?ws=ws://host:port/ws.
 */
export function defaultRelayUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('ws');
  if (fromQuery) return fromQuery;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.hostname}:5173/ws`;
}
