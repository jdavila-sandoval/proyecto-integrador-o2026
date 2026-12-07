import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCurrentRole } from "../auth/CurrentUserContext";
import { RoleGuard } from "./RoleGuard";

vi.mock("../auth/CurrentUserContext", () => ({ useCurrentRole: vi.fn() }));

function mockRole(state: Partial<ReturnType<typeof useCurrentRole>>) {
  vi.mocked(useCurrentRole).mockReturnValue({
    role: null,
    loading: false,
    error: null,
    ...state,
  });
}

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={["/upload"]}>
      <Routes>
        <Route path="/manage-videos" element={<p>Catálogo</p>} />
        <Route
          path="/upload"
          element={
            <RoleGuard allow="Docente">
              <p>Subir video</p>
            </RoleGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RoleGuard", () => {
  beforeEach(() => {
    vi.mocked(useCurrentRole).mockReset();
  });

  it("espera mientras se carga el perfil", () => {
    mockRole({ loading: true });
    renderGuard();

    expect(screen.getByText("Comprobando permisos...")).toBeInTheDocument();
    expect(screen.queryByText("Subir video")).not.toBeInTheDocument();
  });

  it("muestra el error si no se pudo verificar el perfil", () => {
    mockRole({ error: "No se pudo obtener el perfil." });
    renderGuard();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudo obtener el perfil.",
    );
  });

  it("permite el paso al rol requerido", () => {
    mockRole({ role: "Docente" });
    renderGuard();

    expect(screen.getByText("Subir video")).toBeInTheDocument();
  });

  it("redirige al catálogo a un alumno", () => {
    mockRole({ role: "Alumno" });
    renderGuard();

    expect(screen.getByText("Catálogo")).toBeInTheDocument();
    expect(screen.queryByText("Subir video")).not.toBeInTheDocument();
  });

  it("redirige cuando el usuario no tiene ningún rol", () => {
    mockRole({ role: null });
    renderGuard();

    expect(screen.getByText("Catálogo")).toBeInTheDocument();
  });
});
