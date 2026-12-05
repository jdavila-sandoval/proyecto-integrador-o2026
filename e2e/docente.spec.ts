import { expect, test } from "@playwright/test";
import {
  deleteVideoByTitle,
  loginAs,
  publishVideo,
  uniqueTitle,
  videoRow,
} from "./helpers";

test.describe("Docente", () => {
  test("ve el botón de nuevo recurso en el catálogo", async ({ page }) => {
    await loginAs(page, "docente");
    await page.goto("/manage-videos");

    await expect(page.getByRole("link", { name: /Nuevo recurso/ })).toBeVisible();
  });

  test("el formulario vacío muestra un error por campo", async ({ page }) => {
    await loginAs(page, "docente");
    await page.goto("/upload-video");

    await page.getByRole("button", { name: /Publicar video/ }).click();

    await expect(page.getByText("El título es obligatorio.")).toBeVisible();
    await expect(page.getByText("Selecciona una materia.")).toBeVisible();
    await expect(page.getByText("La unidad o módulo es obligatorio.")).toBeVisible();
    await expect(page.getByText("Agrega una descripción breve.")).toBeVisible();
    await expect(page.getByText("Selecciona un archivo de video.")).toBeVisible();
  });

  test("publica un video, lo ve en el catálogo y lo elimina", async ({ page }) => {
    const title = uniqueTitle("E2E docente");

    await loginAs(page, "docente");
    await publishVideo(page, title);

    await page.goto("/manage-videos");
    await page.getByPlaceholder("Buscar por título...").fill(title);
    await expect(videoRow(page, title)).toHaveCount(1);

    await deleteVideoByTitle(page, title);
  });
});
