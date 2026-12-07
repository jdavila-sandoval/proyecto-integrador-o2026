import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSubjects } from "../../hooks/useSubjects";
import type { VideoFieldErrors, VideoFormData } from "../../types";
import { validateVideoForm } from "../../utils/videoValidation";
import { VideoForm } from "./VideoForm";

vi.mock("../../hooks/useSubjects", () => ({ useSubjects: vi.fn() }));

const emptyForm: VideoFormData = {
  title: "",
  subject_id: "",
  unit: "",
  description: "",
  visibility: "campus",
};

function mockSubjects(state: Record<string, unknown> = {}) {
  vi.mocked(useSubjects).mockReturnValue({
    subjects: [{ id: "s1", name: "Computación en la nube", code: "N-1" }],
    loading: false,
    error: null,
    ...state,
  } as unknown as ReturnType<typeof useSubjects>);
}

function Harness({
  submitting = false,
  onValid = () => undefined,
}: {
  submitting?: boolean;
  onValid?: (data: VideoFormData) => void;
}) {
  const [data, setData] = useState<VideoFormData>(emptyForm);
  const [errors, setErrors] = useState<VideoFieldErrors>({});

  return (
    <VideoForm
      data={data}
      errors={errors}
      submitting={submitting}
      submitLabel="Publicar"
      onChange={(field, value) =>
        setData((current) => ({ ...current, [field]: value }))
      }
      onSubmit={(event) => {
        event.preventDefault();
        const next = validateVideoForm(data);
        setErrors(next);
        if (Object.keys(next).length === 0) onValid(data);
      }}
    />
  );
}

function fill(placeholder: string, value: string) {
  fireEvent.change(screen.getByPlaceholderText(placeholder), {
    target: { value },
  });
}

const TITLE = "Ej. Introducción a los contenedores";
const UNIT = "Ej. Unidad 4: Despliegue";
const DESCRIPTION = "Describe los temas abordados y agrega referencias...";

describe("VideoForm", () => {
  beforeEach(() => {
    vi.mocked(useSubjects).mockReset();
    mockSubjects();
  });

  it("muestra un error por cada campo obligatorio vacío al enviar", () => {
    const onValid = vi.fn();
    render(<Harness onValid={onValid} />);

    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));

    expect(screen.getByText("El título es obligatorio.")).toBeInTheDocument();
    expect(screen.getByText("Selecciona una materia.")).toBeInTheDocument();
    expect(screen.getByText("La unidad o módulo es obligatorio.")).toBeInTheDocument();
    expect(screen.getByText("Agrega una descripción breve.")).toBeInTheDocument();
    expect(onValid).not.toHaveBeenCalled();
  });

  it("avisa cuando el título es demasiado corto", () => {
    render(<Harness />);

    fill(TITLE, "abc");
    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));

    expect(
      screen.getByText("El título debe tener al menos 5 caracteres."),
    ).toBeInTheDocument();
  });

  it("envía los datos cuando el formulario es válido y muestra el código de la materia", () => {
    const onValid = vi.fn();
    render(<Harness onValid={onValid} />);

    fill(TITLE, "Introducción a Docker");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "s1" } });
    fill(UNIT, "Unidad 2");
    fill(DESCRIPTION, "Contenedores y volúmenes.");

    expect(screen.getByDisplayValue("N-1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Publicar" }));

    expect(onValid).toHaveBeenCalledWith({
      title: "Introducción a Docker",
      subject_id: "s1",
      unit: "Unidad 2",
      description: "Contenedores y volúmenes.",
      visibility: "campus",
    });
    expect(screen.queryByText("El título es obligatorio.")).not.toBeInTheDocument();
  });

  it("bloquea el botón mientras se procesa el envío", () => {
    render(<Harness submitting />);

    const button = screen.getByRole("button", { name: "Procesando..." });
    expect(button).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Publicar" })).not.toBeInTheDocument();
  });

  it("deshabilita la lista de materias mientras carga", () => {
    mockSubjects({ subjects: [], loading: true });
    render(<Harness />);

    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(screen.getByText("Cargando materias...")).toBeInTheDocument();
  });

  it("muestra el error al cargar las materias y bloquea la lista", () => {
    mockSubjects({ subjects: [], error: "No se pudieron cargar las materias." });
    render(<Harness />);

    expect(screen.getByText("No se pudieron cargar las materias.")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeDisabled();
  });
});
