import { getIdToken } from "../auth/token";

export type RealtimeStatus =
  | "desconectado"
  | "conectando"
  | "conectado"
  | "reconectando";

export interface RealtimeMessage {
  type: string;
  sentAt?: string;
  data?: Record<string, unknown>;
}

type MessageListener = (message: RealtimeMessage) => void;

const WS_URL = (import.meta.env.VITE_WS_URL ?? "").trim();
const PING_INTERVAL_MS = 4 * 60 * 1000;
const MAX_BACKOFF_MS = 30_000;

let socket: WebSocket | null = null;
let status: RealtimeStatus = "desconectado";
let wanted = false;
let hadConnection = false;
let attempts = 0;
let reconnectTimer: number | undefined;
let pingTimer: number | undefined;

const messageListeners = new Map<string, Set<MessageListener>>();
const statusListeners = new Set<() => void>();

function setStatus(next: RealtimeStatus): void {
  if (status === next) return;
  status = next;
  statusListeners.forEach((listener) => listener());
}

function emit(message: RealtimeMessage): void {
  messageListeners.get(message.type)?.forEach((listener) => listener(message));
}

function stopPing(): void {
  window.clearInterval(pingTimer);
  pingTimer = undefined;
}

function startPing(ws: WebSocket): void {
  stopPing();
  pingTimer = window.setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action: "ping" }));
    }
  }, PING_INTERVAL_MS);
}

function scheduleReconnect(): void {
  if (!wanted) return;

  setStatus("reconectando");
  const delay = Math.min(1000 * 2 ** attempts, MAX_BACKOFF_MS);
  attempts += 1;
  window.clearTimeout(reconnectTimer);
  reconnectTimer = window.setTimeout(open, delay);
}

function open(): void {
  if (!wanted || !WS_URL) return;
  if (socket && socket.readyState <= WebSocket.OPEN) return;

  const token = getIdToken();
  if (!token) {
    scheduleReconnect();
    return;
  }

  setStatus(hadConnection ? "reconectando" : "conectando");

  const ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
  socket = ws;

  ws.onopen = () => {
    const restored = hadConnection;
    hadConnection = true;
    attempts = 0;
    setStatus("conectado");
    startPing(ws);

    if (restored) {
      emit({ type: "connection.restored" });
    }
  };

  ws.onmessage = (event) => {
    try {
      const message: unknown = JSON.parse(String(event.data));

      if (
        typeof message === "object" &&
        message !== null &&
        typeof (message as RealtimeMessage).type === "string"
      ) {
        emit(message as RealtimeMessage);
      }
    } catch {
      // Mensaje que no es JSON: se ignora.
    }
  };

  ws.onclose = () => {
    if (socket !== ws) return;

    socket = null;
    stopPing();

    if (wanted) {
      scheduleReconnect();
    } else {
      setStatus("desconectado");
    }
  };

  ws.onerror = () => {
    ws.close();
  };
}

function connect(): void {
  wanted = true;
  open();
}

function disconnect(): void {
  wanted = false;
  hadConnection = false;
  attempts = 0;
  window.clearTimeout(reconnectTimer);
  stopPing();

  const current = socket;
  socket = null;
  current?.close();

  setStatus("desconectado");
}

function subscribe(type: string, listener: MessageListener): () => void {
  let set = messageListeners.get(type);

  if (!set) {
    set = new Set();
    messageListeners.set(type, set);
  }

  set.add(listener);

  return () => {
    set?.delete(listener);
  };
}

function onStatusChange(listener: () => void): () => void {
  statusListeners.add(listener);

  return () => {
    statusListeners.delete(listener);
  };
}

function getStatus(): RealtimeStatus {
  return status;
}

export const realtimeService = {
  connect,
  disconnect,
  subscribe,
  onStatusChange,
  getStatus,
};
