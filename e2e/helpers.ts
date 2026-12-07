import { expect, type Locator, type Page } from "@playwright/test";

export type Role = "docente" | "alumno";

function credentials(role: Role) {
  const prefix = role === "docente" ? "E2E_DOCENTE" : "E2E_ALUMNO";
  const email = process.env[`${prefix}_EMAIL`];
  const password = process.env[`${prefix}_PASSWORD`];

  if (!email || !password) {
    throw new Error(
      `Faltan las variables ${prefix}_EMAIL y ${prefix}_PASSWORD en el entorno.`,
    );
  }

  return { email, password };
}

export function uniqueTitle(prefix = "E2E"): string {
  return `${prefix} ${Date.now()}`;
}

// Fila del catálogo que contiene el título. El título también puede aparecer
// en avisos o en otros textos, así que se acota a la fila para no ambiguar.
export function videoRow(page: Page, title: string): Locator {
  return page.locator(".video-row").filter({ hasText: title });
}

// Rellena el formulario de Cognito con las credenciales del rol.
// Cognito puede pedir usuario y contraseña en la misma pantalla o en dos pasos.
export async function submitCognitoForm(page: Page, role: Role) {
  const { email, password } = credentials(role);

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
}

// La sesión OIDC vive en sessionStorage, que storageState no guarda,
// así que cada prueba inicia sesión por la interfaz de Cognito.
export async function loginAs(page: Page, role: Role) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar con Cognito" }).click();

  await submitCognitoForm(page, role);

  await page.waitForURL("**/dashboard", { timeout: 45_000 });
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function publishVideo(page: Page, title: string) {
  await page.goto("/upload-video");

  await page.getByPlaceholder("Ej. Introducción a los contenedores").fill(title);
  await page.getByRole("combobox").selectOption({ index: 1 });
  await page.getByPlaceholder("Ej. Unidad 4: Despliegue").fill("Unidad E2E");
  await page
    .getByPlaceholder("Describe los temas abordados y agrega referencias...")
    .fill("Video generado por la prueba E2E.");
  await page.locator('input[type="file"]').setInputFiles({
    name: "e2e.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("contenido de prueba e2e"),
  });

  await page.getByRole("button", { name: /Publicar video/ }).click();
  await page.waitForURL(/\/videos\/[^/]+$/, { timeout: 60_000 });
}

export async function deleteVideoByTitle(page: Page, title: string) {
  await page.goto("/manage-videos");
  await page.getByPlaceholder("Buscar por título...").fill(title);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: `Eliminar ${title}` }).click();

  await expect(videoRow(page, title)).toHaveCount(0);
}
