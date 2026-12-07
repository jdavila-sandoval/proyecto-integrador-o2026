import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadToStorage } from "./uploadService";

class FakeXHR {
  static instances: FakeXHR[] = [];

  upload: {
    onprogress:
      | ((event: { lengthComputable: boolean; loaded: number; total: number }) => void)
      | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  status = 0;
  method = "";
  url = "";
  body: FormData | null = null;

  constructor() {
    FakeXHR.instances.push(this);
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  send(body: FormData) {
    this.body = body;
  }
}

const target = {
  url: "https://bucket.test/",
  fields: { key: "videos/1/original.mp4", "Content-Type": "video/mp4" },
};

beforeEach(() => {
  FakeXHR.instances = [];
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadToStorage", () => {
  it("envía por POST los campos prefirmados y el archivo", async () => {
    const file = new File(["contenido"], "clase.mp4", { type: "video/mp4" });
    const promise = uploadToStorage(target, file, vi.fn());
    const xhr = FakeXHR.instances[0];

    expect(xhr.method).toBe("POST");
    expect(xhr.url).toBe("https://bucket.test/");
    expect(xhr.body?.get("key")).toBe("videos/1/original.mp4");
    expect(xhr.body?.get("Content-Type")).toBe("video/mp4");
    expect(xhr.body?.get("file")).toBeInstanceOf(File);

    xhr.status = 204;
    xhr.onload?.();
    await expect(promise).resolves.toBeUndefined();
  });

  it("informa el progreso redondeado", async () => {
    const onProgress = vi.fn();
    const promise = uploadToStorage(target, new File(["x"], "v.mp4"), onProgress);
    const xhr = FakeXHR.instances[0];

    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 3 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 3, total: 3 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });

    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress).toHaveBeenNthCalledWith(1, 33);
    expect(onProgress).toHaveBeenNthCalledWith(2, 100);

    xhr.status = 200;
    xhr.onload?.();
    await promise;
  });

  it("rechaza si el almacenamiento responde con error", async () => {
    const promise = uploadToStorage(target, new File(["x"], "v.mp4"), vi.fn());
    const xhr = FakeXHR.instances[0];

    xhr.status = 403;
    xhr.onload?.();

    await expect(promise).rejects.toThrow(
      "El almacenamiento rechazó el archivo (HTTP 403).",
    );
  });

  it("rechaza con un mensaje claro ante un fallo de red", async () => {
    const promise = uploadToStorage(target, new File(["x"], "v.mp4"), vi.fn());

    FakeXHR.instances[0].onerror?.();

    await expect(promise).rejects.toThrow("No se pudo subir el archivo.");
  });
});
