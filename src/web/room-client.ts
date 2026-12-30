export function buildWsUrl(path: string, token: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = new URL(`${protocol}//${window.location.host}${path}`);
  url.searchParams.set("token", token);
  return url.toString();
}

export interface ManagedSocket {
  send: (payload: unknown) => void;
  close: () => void;
}

export function openReconnectingSocket(options: {
  url: string;
  onOpen?: () => void;
  onMessage: (raw: string) => void;
  onStatus?: (connected: boolean) => void;
  shouldReconnect?: () => boolean;
}): ManagedSocket {
  let ws: WebSocket | null = null;
  let closedByClient = false;
  let retryDelay = 600;
  let retryTimer: number | null = null;

  const connect = () => {
    if (closedByClient) return;
    ws = new WebSocket(options.url);
    ws.addEventListener("open", () => {
      retryDelay = 600;
      options.onStatus?.(true);
      options.onOpen?.();
    });
    ws.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        options.onMessage(event.data);
      }
    });
    ws.addEventListener("close", (event) => {
      options.onStatus?.(false);
      if (closedByClient) return;
      if (event.code >= 4000 && event.code < 4010) return;
      if (options.shouldReconnect && !options.shouldReconnect()) return;
      retryTimer = window.setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 1.6, 5000);
    });
  };

  connect();

  return {
    send(payload: unknown) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    },
    close() {
      closedByClient = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (ws) {
        ws.close(1000, "Client closed");
        ws = null;
      }
    }
  };
}
