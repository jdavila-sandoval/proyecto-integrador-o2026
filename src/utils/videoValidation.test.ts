import { describe, expect, it } from "vitest";
import type { VideoFormData } from "../types";
import { validateVideoForm } from "./videoValidation";

const valid: VideoFormData = {
  title: "Introducción a React",
  subject_id: "SUB-NUBE",
  unit: "Unidad 1",
  description: "Conceptos básicos.",
  visibility: "campus",
};

describe("validateVideoForm", () => {
  it("no devuelve errores con datos válidos", () => {
    expect(validateVideoForm(valid)).toEqual({});
  });

  it("exige todos los campos obligatorios", () => {
    const errors = validateVideoForm({
      ...valid,
      title: "   ",
      subject_id: "",
      unit: "",
      description: "",
    });

    expect(errors).toEqual({
      title: "El título es obligatorio.",
      subject_id: "Selecciona una materia.",
      unit: "La unidad o módulo es obligatorio.",
      description: "Agrega una descripción breve.",
    });
  });

  it("exige un título de al menos 5 caracteres", () => {
    expect(validateVideoForm({ ...valid, title: "abc" }).title).toBe(
      "El título debe tener al menos 5 caracteres.",
    );
    expect(validateVideoForm({ ...valid, title: "abcde" }).title).toBeUndefined();
  });

  it("limita la longitud de título, unidad y descripción", () => {
    const errors = validateVideoForm({
      ...valid,
      title: "a".repeat(201),
      unit: "u".repeat(101),
      description: "d".repeat(5001),
    });

    expect(errors.title).toBe("El título no puede superar 200 caracteres.");
    expect(errors.unit).toBe("La unidad no puede superar 100 caracteres.");
    expect(errors.description).toBe(
      "La descripción no puede superar 5000 caracteres.",
    );
  });

  it("acepta los límites exactos", () => {
    const errors = validateVideoForm({
      ...valid,
      title: "a".repeat(200),
      unit: "u".repeat(100),
      description: "d".repeat(5000),
    });

    expect(errors).toEqual({});
  });
});
