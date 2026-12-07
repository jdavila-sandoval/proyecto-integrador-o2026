import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "react-oidc-context";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "./AuthGuard";

vi.mock("react-oidc-context", () => ({ useAuth: vi.fn() }));

function mockAuth(state: Record<string, unknown>) {
  vi.mocked(useAuth).mockReturnValue({
    isLoading: false,
    isAuthenticated: false,
    error: undefined,
    ...state,
  } as unknown as ReturnType<typeof useAuth>);
}

function LoginProbe() {
  const location = useLocation();
  return <p>{`Login, retorno: ${String(location.state?.returnTo)}`}</p>;
}

function renderGuard(path = "/private") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route
          path="/private"
          element={
            <AuthGuard>
              <p>Contenido privado</p>
            </AuthGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AuthGuard", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReset();
  });

  it("muestra un estado de espera mientras comprueba la sesión", () => {
    mockAuth({ isLoading: true });
    renderGuard();

    expect(screen.getByText("Comprobando sesión...")).toBeInTheDocument();
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
  });

  it("muestra el error de sesión con un enlace al login", () => {
    mockAuth({ error: new Error("fallo de red") });
    renderGuard();

    expect(screen.getByRole("alert")).toHaveTextContent("fallo de red");
    expect(
      screen.getByRole("link", { name: "Volver a inicio de sesión" }),
    ).toHaveAttribute("href", "/login");
  });

  it("redirige al login conservando la ruta solicitada", () => {
    mockAuth({ isAuthenticated: false });
    renderGuard("/private?tab=1#top");

    expect(
      screen.getByText("Login, retorno: /private?tab=1#top"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Contenido privado")).not.toBeInTheDocument();
  });

  it("muestra el contenido cuando hay sesión", () => {
    mockAuth({ isAuthenticated: true });
    renderGuard();

    expect(screen.getByText("Contenido privado")).toBeInTheDocument();
  });
});
