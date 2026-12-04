import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VideoFormData } from "../types";
import { apiRequest } from "./apiClient";
import { videoService } from "./videoService";

vi.mock("./apiClient", () => ({ apiRequest: vi.fn() }));

const apiMock = vi.mocked(apiRequest);

const formData: VideoFormData = {
  title: "Introducción a React",
  subject_id: "SUB-NUBE",
  unit: "Unidad 1",
  description: "Conceptos básicos.",
  visibility: "group",
};

beforeEach(() => {
  apiMock.mockReset();
  apiMock.mockResolvedValue(undefined as never);
});

describe("videoService", () => {
  it("lista los videos con GET /videos", async () => {
    await videoService.list();
    expect(apiMock).toHaveBeenCalledWith("/videos");
  });

  it("pide el detalle codificando el id", async () => {
    await videoService.get("a/b c");
    expect(apiMock).toHaveBeenCalledWith("/videos/a%2Fb%20c");
  });

  it("crea el recurso enviando metadatos, tipo y tamaño del archivo", async () => {
    const file = new File(["abc"], "clase.mp4", { type: "video/mp4" });

    await videoService.create(formData, file);

    const [path, options] = apiMock.mock.calls[0];
    expect(path).toBe("/videos");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toEqual({
      ...formData,
      content_type: "video/mp4",
      size_bytes: 3,
    });
  });

  it("completa la subida con POST /videos/{id}/complete", async () => {
    await videoService.complete("abc");
    expect(apiMock).toHaveBeenCalledWith("/videos/abc/complete", { method: "POST" });
  });

  it("pide la URL de reproducción", async () => {
    await videoService.playback("abc");
    expect(apiMock).toHaveBeenCalledWith("/videos/abc/playback");
  });

  it("elimina con DELETE /videos/{id}", async () => {
    await videoService.remove("abc");
    expect(apiMock).toHaveBeenCalledWith("/videos/abc", { method: "DELETE" });
  });

  it("propaga los errores de la API a quien llama", async () => {
    apiMock.mockRejectedValueOnce(new Error("fallo"));
    await expect(videoService.list()).rejects.toThrow("fallo");
  });
});
