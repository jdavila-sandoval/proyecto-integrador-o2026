import { beforeEach, describe, expect, it } from "vitest";
import { cognitoAuthConfig } from "./cognito";
import { getIdToken } from "./token";

const key = `oidc.user:${cognitoAuthConfig.authority}:${cognitoAuthConfig.client_id}`;

function store(value: unknown) {
  sessionStorage.setItem(
    key,
    typeof value === "string" ? value : JSON.stringify(value),
  );
}

function inSeconds(seconds: number): number {
  return Math.floor(Date.now() / 1000) + seconds;
}

describe("getIdToken", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("devuelve null si no hay sesión guardada", () => {
    expect(getIdToken()).toBeNull();
  });

  it("devuelve el ID token de una sesión vigente (persistencia)", () => {
    store({ id_token: "abc.def.ghi", expires_at: inSeconds(3600) });
    expect(getIdToken()).toBe("abc.def.ghi");
  });

  it("devuelve null si la sesión expiró", () => {
    store({ id_token: "abc.def.ghi", expires_at: inSeconds(-10) });
    expect(getIdToken()).toBeNull();
  });

  it("devuelve el token si la sesión no declara vencimiento", () => {
    store({ id_token: "abc.def.ghi" });
    expect(getIdToken()).toBe("abc.def.ghi");
  });

  it("devuelve null si falta el ID token", () => {
    store({ access_token: "solo-access", expires_at: inSeconds(3600) });
    expect(getIdToken()).toBeNull();
  });

  it("devuelve null si lo guardado no es JSON válido", () => {
    store("esto-no-es-json");
    expect(getIdToken()).toBeNull();
  });

  it("devuelve null después de cerrar sesión (almacenamiento limpio)", () => {
    store({ id_token: "abc.def.ghi", expires_at: inSeconds(3600) });
    sessionStorage.removeItem(key);
    expect(getIdToken()).toBeNull();
  });
});
