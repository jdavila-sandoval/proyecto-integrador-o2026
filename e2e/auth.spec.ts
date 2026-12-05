import { expect, test } from "@playwright/test";
import { submitCognitoForm } from "./helpers";

// Mensaje de Cognito cuando usuario o contraseña no son válidos.
// Cubre la pantalla en inglés y en español.
const INVALID_CREDENTIALS =
  /incorrect username or password|usuario o contraseña incorrect|nombre de usuario o contraseña/i;

test.describe("Inicio de sesión", () => {
  test("credenciales inválidas muestran un error y no dan acceso", async ({ page }) => {
    // Se usa un usuario que no existe a propósito: varios intentos fallidos
    // con una cuenta real pueden bloquearla temporalmente en Cognito.
    const email = `no.existe.${Date.now()}@example.com`;
    const password = "ContrasenaIncorrecta1!";

    await page.goto("/login");
    await page.getByRole("button", { name: "Continuar con Cognito" }).click();

    const usernameField = page.locator('input[name="username"]:visible');
    const passwordField = page.locator('input[name="password"]:visible');

    await usernameField.fill(email, { timeout: 20_000 });

    try {
      await passwordField.waitFor({ state: "visible", timeout: 3_000 });
    } catch {
      await usernameField.press("Enter");
      await passwordField.waitFor({ state: "visible", timeout: 15_000 });
    }

    await passwordField.fill(password);
    await passwordField.press("Enter");

    await expect(page.getByText(INVALID_CREDENTIALS).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).not.toHaveURL(/\/dashboard/);
  });

  test("tras iniciar sesión se vuelve a la ruta protegida solicitada", async ({ page }) => {
    // Un visitante abre una ruta solo para docentes: el guard lo manda a /login
    // y, al autenticarse, debe volver a esa misma ruta y no al dashboard.
    await page.goto("/upload-video");
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: "Continuar con Cognito" }).click();
    await submitCognitoForm(page, "docente");

    await page.waitForURL(/\/upload-video$/, { timeout: 45_000 });
    await expect(page).toHaveURL(/\/upload-video$/);
    await expect(page.getByRole("button", { name: /Publicar video/ })).toBeVisible();
  });
});
