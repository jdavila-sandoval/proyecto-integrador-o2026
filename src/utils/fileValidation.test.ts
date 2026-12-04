import { describe, expect, it } from "vitest";
import {
  MAX_VIDEO_BYTES,
  formatFileSize,
  validateVideoFile,
} from "./fileValidation";

function fakeFile(type: string, size: number): File {
  const file = new File(["x"], "video", { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("validateVideoFile", () => {
  it("pide un archivo cuando no hay ninguno", () => {
    expect(validateVideoFile(null)).toBe("Selecciona un archivo de video.");
  });

  it("acepta mp4 y webm", () => {
    expect(validateVideoFile(fakeFile("video/mp4", 1024))).toBeNull();
    expect(validateVideoFile(fakeFile("video/webm", 1024))).toBeNull();
  });

  it("rechaza tipos que no son mp4 ni webm", () => {
    expect(validateVideoFile(fakeFile("video/x-msvideo", 1024))).toBe(
      "Formato no admitido. Usa .mp4 o .webm.",
    );
    expect(validateVideoFile(fakeFile("application/pdf", 1024))).toBe(
      "Formato no admitido. Usa .mp4 o .webm.",
    );
  });

  it("acepta exactamente el tamaño máximo y rechaza uno mayor", () => {
    expect(validateVideoFile(fakeFile("video/mp4", MAX_VIDEO_BYTES))).toBeNull();
    expect(validateVideoFile(fakeFile("video/mp4", MAX_VIDEO_BYTES + 1))).toBe(
      "El archivo supera el máximo de 500 MB.",
    );
  });

  it("rechaza un archivo vacío", () => {
    expect(validateVideoFile(fakeFile("video/mp4", 0))).toBe(
      "El archivo está vacío.",
    );
  });
});

describe("formatFileSize", () => {
  it("usa KB por debajo de 1 MB, con mínimo 1 KB", () => {
    expect(formatFileSize(1)).toBe("1 KB");
    expect(formatFileSize(512 * 1024)).toBe("512 KB");
  });

  it("usa MB con un decimal desde 1 MB", () => {
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
