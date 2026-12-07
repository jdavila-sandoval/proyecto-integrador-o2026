import { render } from "@testing-library/react";
import { useAuth } from "react-oidc-context";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setAuthErrorHandler } from "../services/apiClient";
import { AuthErrorBridge } from "./AuthErrorBridge";
import { SESSION_EXPIRED_KEY } from "./sessionFlags";

vi.mock("react-oidc-context", () => ({ useAuth: vi.fn() }));
vi.mock("../services/apiClient", () => ({ setAuthErrorHandler: vi.fn() }));

type Handler = NonNullable<Parameters<typeof setAuthErrorHandler>[0]>;

function setup(isAuthenticated = true) {
  const removeUser = vi.fn().mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    isAuthenticated,
    removeUser,
  } as unknown as ReturnType<typeof useAuth>);

  const view = render(<AuthErrorBridge />);
  const calls = vi.mocked(setAuthErrorHandler).mock.calls;
  const handler = calls[calls.length - 1][0] as Handler;

  return { removeUser, handler, view };
}

describe("AuthErrorBridge", () => {
  beforeEach(() => {
    vi.mocked(setAuthErrorHandler).mockClear();
    sessionStorage.clear();
  });

  it("cierra la sesión local y marca la expiración ante un 401", () => {
    const { handler, removeUser } = setup();

    handler(401, new Error("expirado") as never);

    expect(removeUser).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(SESSION_EXPIRED_KEY)).toBe("1");
  });

  it("no repite el cierre si llegan varios 401 seguidos", () => {
    const { handler, removeUser } = setup();

    handler(401, new Error("a") as never);
    handler(401, new Error("b") as never);

    expect(removeUser).toHaveBeenCalledTimes(1);
  });

  it("ignora un 403", () => {
    const { handler, removeUser } = setup();

    handler(403, new Error("sin permiso") as never);

    expect(removeUser).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(SESSION_EXPIRED_KEY)).toBeNull();
  });

  it("ignora un 401 si no había sesión iniciada", () => {
    const { handler, removeUser } = setup(false);

    handler(401, new Error("sin sesión") as never);

    expect(removeUser).not.toHaveBeenCalled();
  });

  it("retira el manejador al desmontarse", () => {
    const { view } = setup();

    view.unmount();

    const calls = vi.mocked(setAuthErrorHandler).mock.calls;
    expect(calls[calls.length - 1][0]).toBeNull();
  });
});
