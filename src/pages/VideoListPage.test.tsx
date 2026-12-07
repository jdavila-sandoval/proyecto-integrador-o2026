import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePortalRole } from "../components/PortalLayout";
import { useSubjects } from "../hooks/useSubjects";
import { useVideos } from "../hooks/useVideos";
import { videoService } from "../services/videoService";
import type { VideoItem } from "../types";
import { VideoListPage } from "./VideoListPage";

vi.mock("../components/PortalLayout", () => ({
  PortalLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  usePortalRole: vi.fn(),
}));

vi.mock("../components/ui/VideoRow", () => ({
  VideoRow: ({
    video,
    onDelete,
  }: {
    video: VideoItem;
    onDelete?: (video: VideoItem) => void;
  }) => (
    <div>
      <span>{video.title}</span>
      {onDelete && (
        <button onClick={() => onDelete(video)}>{`Eliminar ${video.title}`}</button>
      )}
    </div>
  ),
}));

vi.mock("../hooks/useVideos", () => ({ useVideos: vi.fn() }));
vi.mock("../hooks/useSubjects", () => ({ useSubjects: vi.fn() }));
vi.mock("../services/videoService", () => ({
  videoService: { remove: vi.fn() },
}));

const videos: VideoItem[] = [
  {
    id: "1",
    title: "Docker desde cero",
    subject: "Nube",
    code: "N-1",
    duration: "10:00",
    uploadedAt: "2026-11-01",
    views: 3,
    thumbnailClass: "thumb-1",
    isOwner: true,
  },
  {
    id: "2",
    title: "Enrutamiento básico",
    subject: "Redes",
    code: "R-1",
    duration: "08:00",
    uploadedAt: "2026-11-02",
    views: 5,
    thumbnailClass: "thumb-2",
    isOwner: false,
  },
];

function setup(
  options: { role?: string; videosState?: Record<string, unknown> } = {},
) {
  const { role = "Docente", videosState = {} } = options;
  const reload = vi.fn().mockResolvedValue(undefined);

  vi.mocked(usePortalRole).mockReturnValue([
    role,
    vi.fn(),
  ] as unknown as ReturnType<typeof usePortalRole>);
  vi.mocked(useVideos).mockReturnValue({
    videos,
    loading: false,
    error: null,
    reload,
    ...videosState,
  } as unknown as ReturnType<typeof useVideos>);
  vi.mocked(useSubjects).mockReturnValue({
    subjects: [
      { id: "s1", name: "Nube", code: "N-1" },
      { id: "s2", name: "Redes", code: "R-1" },
    ],
    loading: false,
    error: null,
  } as unknown as ReturnType<typeof useSubjects>);

  render(
    <MemoryRouter>
      <VideoListPage />
    </MemoryRouter>,
  );

  return { reload };
}

describe("VideoListPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("muestra el estado de carga sin filas ni mensaje de vacío", () => {
    setup({ videosState: { videos: [], loading: true } });

    expect(screen.getByText("Cargando recursos...")).toBeInTheDocument();
    expect(screen.getByText("Cargando...")).toBeInTheDocument();
    expect(
      screen.queryByText("No encontramos recursos con esos filtros."),
    ).not.toBeInTheDocument();
  });

  it("muestra el error y permite reintentar", () => {
    const { reload } = setup({
      videosState: { videos: [], error: "No se pudo cargar el catálogo." },
    });

    expect(screen.getByText("No se pudo cargar el catálogo.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("muestra el estado vacío cuando no hay recursos", () => {
    setup({ videosState: { videos: [] } });

    expect(
      screen.getByText("No encontramos recursos con esos filtros."),
    ).toBeInTheDocument();
    expect(screen.getByText("0 registros")).toBeInTheDocument();
  });

  it("lista los recursos y cuenta los registros", () => {
    setup();

    expect(screen.getByText("Docker desde cero")).toBeInTheDocument();
    expect(screen.getByText("Enrutamiento básico")).toBeInTheDocument();
    expect(screen.getByText("2 registros")).toBeInTheDocument();
  });

  it("filtra por título", () => {
    setup();

    fireEvent.change(screen.getByPlaceholderText("Buscar por título..."), {
      target: { value: "docker" },
    });

    expect(screen.getByText("Docker desde cero")).toBeInTheDocument();
    expect(screen.queryByText("Enrutamiento básico")).not.toBeInTheDocument();
    expect(screen.getByText("1 registros")).toBeInTheDocument();
  });

  it("filtra por materia", () => {
    setup();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Redes" } });

    expect(screen.getByText("Enrutamiento básico")).toBeInTheDocument();
    expect(screen.queryByText("Docker desde cero")).not.toBeInTheDocument();
  });

  it("muestra el botón de nuevo recurso solo a docentes", () => {
    setup({ role: "Docente" });
    expect(screen.getByRole("link", { name: /Nuevo recurso/ })).toBeInTheDocument();
  });

  it("oculta el botón de nuevo recurso y el de eliminar a un alumno", () => {
    setup({ role: "Alumno" });

    expect(screen.queryByRole("link", { name: /Nuevo recurso/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).not.toBeInTheDocument();
  });

  it("ofrece eliminar solo los recursos propios", () => {
    setup({ role: "Docente" });

    expect(
      screen.getByRole("button", { name: "Eliminar Docker desde cero" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Eliminar Enrutamiento básico" }),
    ).not.toBeInTheDocument();
  });

  it("elimina un recurso tras confirmar y recarga la lista", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(videoService.remove).mockResolvedValue({ id: "1", deleted: true });
    const { reload } = setup();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar Docker desde cero" }));

    await waitFor(() => expect(videoService.remove).toHaveBeenCalledWith("1"));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it("no elimina si el usuario cancela la confirmación", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    setup();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar Docker desde cero" }));

    expect(videoService.remove).not.toHaveBeenCalled();
  });

  it("muestra el error si la API rechaza la eliminación", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(videoService.remove).mockRejectedValue(
      new Error("No eres el autor de este recurso."),
    );
    setup();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar Docker desde cero" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No eres el autor de este recurso.",
    );
  });
});
