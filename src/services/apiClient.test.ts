import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../auth/token", () => ({ getIdToken: vi.fn() }));

const fetchMock = vi.fn();

async function loadApi(options: { token?: string | null; apiUrl?: string } = {}) {
  const { token = null, apiUrl = "https://api.test/dev/" } = options;

  vi.resetModules();
  vi.stubEnv("VITE_API_URL", apiUrl);
  vi.stubGlobal("fetch", fetchMock);

  const tokenModule = await import("../auth/token");
  vi.mocked(tokenModule.getIdToken).mockReturnValue(token);

  return import("./apiClient");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("apiRequest: petición", () => {
  it("une la URL base sin barra final y pide JSON", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(json([{ id: "1" }]));

    await expect(apiRequest("/videos")).resolves.toEqual([{ id: "1" }]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.test/dev/videos");
    expect((init.headers as Headers).get("Accept")).toBe("application/json");
  });

  it("agrega el token como Bearer cuando hay sesión", async () => {
    const { apiRequest } = await loadApi({ token: "mi-token" });
    fetchMock.mockResolvedValueOnce(json({}));

    await apiRequest("/me");

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer mi-token");
  });

  it("no envía Authorization si no hay sesión", async () => {
    const { apiRequest } = await loadApi({ token: null });
    fetchMock.mockResolvedValueOnce(json({}));

    await apiRequest("/me");

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.has("Authorization")).toBe(false);
  });

  it("respeta un Authorization que ya viene en la petición", async () => {
    const { apiRequest } = await loadApi({ token: "automatico" });
    fetchMock.mockResolvedValueOnce(json({}));

    await apiRequest("/me", { headers: { Authorization: "Bearer manual" } });

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer manual");
  });

  it("declara JSON cuando el cuerpo es una cadena", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(json({ ok: true }, 201));

    await apiRequest("/videos", { method: "POST", body: JSON.stringify({ a: 1 }) });

    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("devuelve undefined cuando la respuesta no tiene cuerpo", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiRequest("/videos/1", { method: "DELETE" })).resolves.toBeUndefined();
  });
});

describe("apiRequest: errores 401 y 403", () => {
  it("lanza ApiError con el detalle del servidor y avisa al manejador en un 401", async () => {
    const { apiRequest, setAuthErrorHandler } = await loadApi({ token: "t" });
    const handler = vi.fn();
    setAuthErrorHandler(handler);
    fetchMock.mockResolvedValueOnce(json({ detail: "Token vencido." }, 401));

    await expect(apiRequest("/me")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      message: "Token vencido.",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(401, expect.objectContaining({ status: 401 }));
  });

  it("usa un mensaje claro para un 401 sin cuerpo", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }));

    await expect(apiRequest("/me")).rejects.toMatchObject({
      status: 401,
      message: "La sesión expiró o ya no es válida. Inicia sesión de nuevo.",
    });
  });

  it("avisa al manejador en un 403 y conserva el mensaje de la API", async () => {
    const { apiRequest, setAuthErrorHandler } = await loadApi({ token: "t" });
    const handler = vi.fn();
    setAuthErrorHandler(handler);
    fetchMock.mockResolvedValueOnce(
      json({ detail: "No eres el autor de este recurso." }, 403),
    );

    await expect(apiRequest("/videos/1", { method: "DELETE" })).rejects.toMatchObject({
      status: 403,
      message: "No eres el autor de este recurso.",
    });
    expect(handler).toHaveBeenCalledWith(403, expect.objectContaining({ status: 403 }));
  });

  it("usa un mensaje claro para un 403 sin cuerpo", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(new Response("", { status: 403 }));

    await expect(apiRequest("/videos")).rejects.toMatchObject({
      status: 403,
      message: "No tienes permiso para realizar esta acción.",
    });
  });

  it("no avisa al manejador en otros errores", async () => {
    const { apiRequest, setAuthErrorHandler } = await loadApi();
    const handler = vi.fn();
    setAuthErrorHandler(handler);
    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));

    await expect(apiRequest("/videos/x")).rejects.toMatchObject({
      status: 404,
      message: "No se encontró el recurso solicitado.",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("deja de avisar cuando se retira el manejador", async () => {
    const { apiRequest, setAuthErrorHandler } = await loadApi();
    const handler = vi.fn();
    setAuthErrorHandler(handler);
    setAuthErrorHandler(null);
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }));

    await expect(apiRequest("/me")).rejects.toMatchObject({ status: 401 });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("apiRequest: otros errores", () => {
  it("toma el campo message o error del cuerpo", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(json({ message: "Falla controlada" }, 500));
    await expect(apiRequest("/x")).rejects.toMatchObject({ message: "Falla controlada" });

    fetchMock.mockResolvedValueOnce(json({ error: "Otra falla" }, 500));
    await expect(apiRequest("/x")).rejects.toMatchObject({ message: "Otra falla" });
  });

  it("resume los errores de validación por campo (422)", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(
      json({ detail: [{ loc: ["body", "title"], msg: "campo requerido" }] }, 422),
    );

    await expect(apiRequest("/videos", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 422,
      message: "title: campo requerido",
    });
  });

  it("usa un mensaje genérico para un código desconocido", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(new Response("", { status: 502 }));

    await expect(apiRequest("/x")).rejects.toMatchObject({
      status: 502,
      message: "La API no pudo completar la operación (HTTP 502).",
    });
  });

  it("informa un fallo de red con estado 0", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(apiRequest("/x")).rejects.toMatchObject({
      status: 0,
      message: expect.stringContaining("No se pudo completar la comunicación"),
    });
  });

  it("relanza las cancelaciones (AbortError) sin envolverlas", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("abort"), { name: "AbortError" }));

    await expect(apiRequest("/x")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rechaza una respuesta exitosa que no es JSON", async () => {
    const { apiRequest } = await loadApi();
    fetchMock.mockResolvedValueOnce(new Response("<html></html>", { status: 200 }));

    await expect(apiRequest("/x")).rejects.toMatchObject({
      message: "La API devolvió una respuesta que no es un JSON válido.",
    });
  });

  it("falla sin llamar a la red si falta VITE_API_URL", async () => {
    const { apiRequest } = await loadApi({ apiUrl: "" });

    await expect(apiRequest("/x")).rejects.toMatchObject({
      status: 0,
      message: "Falta configurar VITE_API_URL en las variables de entorno.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rechaza rutas que no empiezan con una sola barra", async () => {
    const { apiRequest } = await loadApi();

    await expect(apiRequest("videos")).rejects.toMatchObject({
      status: 0,
      message: "La ruta de la API debe comenzar con una sola barra (/).",
    });
    await expect(apiRequest("//otro.dominio")).rejects.toMatchObject({ status: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
