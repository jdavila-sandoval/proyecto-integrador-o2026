import { expect, test } from "@playwright/test";
import {
  deleteVideoByTitle,
  loginAs,
  publishVideo,
  uniqueTitle,
  videoRow,
} from "./helpers";

test("el alumno ve publicar y borrar un video sin recargar la página", async ({ browser }) => {
  test.setTimeout(180_000);

  const baseURL = process.env.E2E_BASE_URL;
  const docenteContext = await browser.newContext({ baseURL });
  const alumnoContext = await browser.newContext({ baseURL });
  const docente = await docenteContext.newPage();
  const alumno = await alumnoContext.newPage();
  const title = uniqueTitle("E2E tiempo real");

  try {
    await loginAs(alumno, "alumno");
    await alumno.goto("/manage-videos");
    await expect(
      alumno.getByRole("heading", { name: "Catálogo de recursos publicados" }),
    ).toBeVisible();

    await loginAs(docente, "docente");
    await publishVideo(docente, title);

    await expect(videoRow(alumno, title)).toHaveCount(1, { timeout: 30_000 });

    await deleteVideoByTitle(docente, title);

    await expect(videoRow(alumno, title)).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await docenteContext.close();
    await alumnoContext.close();
  }
});
