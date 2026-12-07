import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCurrentRole } from "../auth/CurrentUserContext";
import { Can } from "./Can";

vi.mock("../auth/CurrentUserContext", () => ({ useCurrentRole: vi.fn() }));

function mockRole(state: Partial<ReturnType<typeof useCurrentRole>>) {
  vi.mocked(useCurrentRole).mockReturnValue({
    role: null,
    loading: false,
    error: null,
    ...state,
  });
}

describe("Can", () => {
  beforeEach(() => {
    vi.mocked(useCurrentRole).mockReset();
  });

  it("muestra el contenido al rol permitido", () => {
    mockRole({ role: "Docente" });
    render(
      <Can role="Docente">
        <button>Eliminar</button>
      </Can>,
    );

    expect(screen.getByRole("button", { name: "Eliminar" })).toBeInTheDocument();
  });

  it("oculta el contenido a otro rol", () => {
    mockRole({ role: "Alumno" });
    render(
      <Can role="Docente">
        <button>Eliminar</button>
      </Can>,
    );

    expect(screen.queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
  });

  it("acepta una lista de roles", () => {
    mockRole({ role: "Alumno" });
    render(
      <Can role={["Docente", "Alumno"]}>
        <p>Visible para ambos</p>
      </Can>,
    );

    expect(screen.getByText("Visible para ambos")).toBeInTheDocument();
  });

  it("muestra el contenido alternativo cuando no hay permiso", () => {
    mockRole({ role: "Alumno" });
    render(
      <Can role="Docente" fallback={<p>Solo docentes</p>}>
        <p>Panel docente</p>
      </Can>,
    );

    expect(screen.getByText("Solo docentes")).toBeInTheDocument();
    expect(screen.queryByText("Panel docente")).not.toBeInTheDocument();
  });

  it("oculta el contenido mientras carga o si no hay rol", () => {
    mockRole({ role: "Docente", loading: true });
    const { rerender } = render(
      <Can role="Docente">
        <p>Panel docente</p>
      </Can>,
    );
    expect(screen.queryByText("Panel docente")).not.toBeInTheDocument();

    mockRole({ role: null });
    rerender(
      <Can role="Docente">
        <p>Panel docente</p>
      </Can>,
    );
    expect(screen.queryByText("Panel docente")).not.toBeInTheDocument();
  });
});
