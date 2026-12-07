import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth/token", () => ({ getIdToken: vi.fn() }));

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = 0;
  url: string;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.onclose?.();
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(payload: unknown) {
    const data = typeof payload === "string" ? payload : JSON.stringify(payload);
    this.onmessage?.({ data });
  }
}

async function loadService(options: { token?: string | null; wsUrl?: string } = {}) {
  const { token = "tok", wsUrl = "wss://ws.test/dev" } = options;

  vi.resetModules();
  vi.stubEnv("VITE_WS_URL", wsUrl);

  const tokenModule = await import("../auth/token");
  vi.mocked(tokenModule.getIdToken).mockReturnValue(token);

  return (await import("./realtimeService")).realtimeService;
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("realtimeService: conexión", () => {
  it("abre una sola conexión con el token en la URL", async () => {
    const service = await loadService();

    service.connect();
    service.connect();

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(FakeWebSocket.instances[0].url).toBe("wss://ws.test/dev?token=tok");
    expect(service.getStatus()).toBe("conectando");
  });

  it("pasa a conectado cuando el socket abre", async () => {
    const service = await loadService();

    service.connect();
    FakeWebSocket.instances[0].open();

    expect(service.getStatus()).toBe("conectado");
  });

  it("no conecta si falta VITE_WS_URL", async () => {
    const service = await loadService({ wsUrl: "" });

    service.connect();

    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(service.getStatus()).toBe("desconectado");
  });

  it("no abre el socket sin sesión y queda reintentando", async () => {
    const service = await loadService({ token: null });

    service.connect();

    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(service.getStatus()).toBe("reconectando");
  });

  it("avisa a quienes escuchan los cambios de estado", async () => {
    const service = await loadService();
    const listener = vi.fn();
    const stop = service.onStatusChange(listener);

    service.connect();
    FakeWebSocket.instances[0].open();
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    FakeWebSocket.instances[0].close();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("envía un ping periódico para mantener viva la conexión", async () => {
    const service = await loadService();

    service.connect();
    const socket = FakeWebSocket.instances[0];
    socket.open();
    vi.advanceTimersByTime(4 * 60 * 1000);

    expect(socket.sent).toEqual([JSON.stringify({ action: "ping" })]);
  });
});

describe("realtimeService: mensajes", () => {
  it("entrega cada mensaje a quienes escuchan su tipo", async () => {
    const service = await loadService();
    const published = vi.fn();
    const deleted = vi.fn();
    service.subscribe("video.published", published);
    service.subscribe("video.deleted", deleted);

    service.connect();
    const socket = FakeWebSocket.instances[0];
    socket.open();
    socket.receive({ type: "video.published", data: { id: "1" } });

    expect(published).toHaveBeenCalledWith({ type: "video.published", data: { id: "1" } });
    expect(deleted).not.toHaveBeenCalled();
  });

  it("ignora mensajes que no son JSON o no tienen tipo", async () => {
    const service = await loadService();
    const listener = vi.fn();
    service.subscribe("video.published", listener);

    service.connect();
    const socket = FakeWebSocket.instances[0];
    socket.open();

    expect(() => socket.receive("esto no es json")).not.toThrow();
    socket.receive({ sin: "tipo" });

    expect(listener).not.toHaveBeenCalled();
  });

  it("deja de entregar mensajes al cancelar la suscripción", async () => {
    const service = await loadService();
    const listener = vi.fn();
    const stop = service.subscribe("video.deleted", listener);

    service.connect();
    const socket = FakeWebSocket.instances[0];
    socket.open();
    socket.receive({ type: "video.deleted", data: { id: "1" } });
    stop();
    socket.receive({ type: "video.deleted", data: { id: "2" } });

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("realtimeService: reconexión", () => {
  it("reconecta tras una caída y avisa con connection.restored", async () => {
    const service = await loadService();
    const restored = vi.fn();
    service.subscribe("connection.restored", restored);

    service.connect();
    FakeWebSocket.instances[0].open();
    expect(restored).not.toHaveBeenCalled();

    FakeWebSocket.instances[0].close();
    expect(service.getStatus()).toBe("reconectando");

    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);

    FakeWebSocket.instances[1].open();
    expect(service.getStatus()).toBe("conectado");
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it("duplica la espera entre intentos fallidos", async () => {
    const service = await loadService();

    service.connect();
    FakeWebSocket.instances[0].close();

    vi.advanceTimersByTime(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);

    FakeWebSocket.instances[1].close();

    vi.advanceTimersByTime(1999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(3);
  });

  it("no reconecta después de desconectar a propósito", async () => {
    const service = await loadService();

    service.connect();
    FakeWebSocket.instances[0].open();
    service.disconnect();

    expect(service.getStatus()).toBe("desconectado");

    vi.advanceTimersByTime(120_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
