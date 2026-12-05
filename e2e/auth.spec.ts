import { expect, test } from "@playwright/test";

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
});
