import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test.describe("Control de acceso", () => {
  test("un visitante sin sesión es enviado al login", async ({ page }) => {
    await page.goto("/manage-videos");

    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("button", { name: "Continuar con Cognito" }),
    ).toBeVisible();
  });

  test("el alumno ve el catálogo pero no las acciones de docente", async ({ page }) => {
    await loginAs(page, "alumno");
    await page.goto("/manage-videos");

    await expect(
      page.getByRole("heading", { name: "Catálogo de recursos publicados" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Nuevo recurso/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Eliminar/ })).toHaveCount(0);
  });

  test("el alumno no puede abrir la pantalla de subida", async ({ page }) => {
    await loginAs(page, "alumno");
    await page.goto("/upload-video");

    await expect(page).toHaveURL(/\/manage-videos/);
  });
});
