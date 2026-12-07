import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useAuth } from "react-oidc-context";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_EXPIRED_KEY } from "../auth/sessionFlags";
import { LoginPage } from "./LoginPage";

vi.mock("react-oidc-context", () => ({ useAuth: vi.fn() }));
vi.mock("../components/Logo", () => ({ Logo: () => <span>Logo</span> }));

function mockAuth(state: Record<string, unknown> = {}) {
  const signinRedirect = vi.fn().mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    isLoading: false,
    isAuthenticated: false,
    error: undefined,
    activeNavigator: undefined,
    signinRedirect,
    ...state,
  } as unknown as ReturnType<typeof useAuth>);
  return signinRedirect;
}

function renderLogin(entry: string | { pathname: string; state?: unknown } = "/login") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<p>Dashboard</p>} />
        <Route path="/videos/1" element={<p>Detalle del video</p>} />
        <Route path="/" element={<p>Inicio</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const CONTINUE = "Continuar con Cognito";

describe("LoginPage", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
    sessionStorage.clear();
  });

  it("muestra un estado de espera mientras comprueba la sesión", () => {
    mockAuth({ isLoading: true });
    renderLogin();

    expect(screen.getByText("Comprobando sesión.")).toBeInTheDocument();
  });

  it("inicia el acceso con Cognito y vuelve al dashboard por defecto", () => {
    const signinRedirect = mockAuth();
    renderLogin();

    fireEvent.click(screen.getByRole("button", { name: CONTINUE }));

    expect(signinRedirect).toHaveBeenCalledWith({ state: { returnTo: "/dashboard" } });
    expect(screen.getByRole("button", { name: "Redirigiendo..." })).toBeDisabled();
  });

  it("conserva la ruta que el usuario intentaba abrir", () => {
    const signinRedirect = mockAuth();
    renderLogin({ pathname: "/login", state: { returnTo: "/videos/1" } });

    fireEvent.click(screen.getByRole("button", { name: CONTINUE }));

    expect(signinRedirect).toHaveBeenCalledWith({ state: { returnTo: "/videos/1" } });
  });

  it.each(["//evil.example", "https://evil.example", "videos/1"])(
    "descarta una ruta de retorno insegura (%s)",
    (unsafe) => {
      const signinRedirect = mockAuth();
      renderLogin({ pathname: "/login", state: { returnTo: unsafe } });

      fireEvent.click(screen.getByRole("button", { name: CONTINUE }));

      expect(signinRedirect).toHaveBeenCalledWith({ state: { returnTo: "/dashboard" } });
    },
  );

  it("muestra el error y reactiva el botón si falla el inicio de sesión", async () => {
    const signinRedirect = mockAuth();
    signinRedirect.mockRejectedValue(new Error("Cognito no responde"));
    renderLogin();

    fireEvent.click(screen.getByRole("button", { name: CONTINUE }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Cognito no responde");
    expect(screen.getByRole("button", { name: CONTINUE })).toBeEnabled();
  });

  it("muestra el error que reporta la librería de autenticación", () => {
    mockAuth({ error: new Error("fallo oidc") });
    renderLogin();

    expect(screen.getByRole("alert")).toHaveTextContent("fallo oidc");
  });

  it("deshabilita el botón mientras hay una navegación activa", () => {
    mockAuth({ activeNavigator: "signinRedirect" });
    renderLogin();

    expect(screen.getByRole("button", { name: CONTINUE })).toBeDisabled();
  });

  it("avisa que la sesión expiró y limpia la marca", () => {
    sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");
    mockAuth();
    renderLogin();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Tu sesión expiró o ya no es válida. Inicia sesión de nuevo.",
    );
    expect(sessionStorage.getItem(SESSION_EXPIRED_KEY)).toBeNull();
  });

  it("redirige al dashboard si ya hay sesión", () => {
    mockAuth({ isAuthenticated: true });
    renderLogin();

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });

  it("redirige a la ruta pedida si ya hay sesión", () => {
    mockAuth({ isAuthenticated: true });
    renderLogin({ pathname: "/login", state: { returnTo: "/videos/1" } });

    expect(screen.getByText("Detalle del video")).toBeInTheDocument();
  });
});
