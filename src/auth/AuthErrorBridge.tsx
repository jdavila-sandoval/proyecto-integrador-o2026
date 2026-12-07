import { useEffect, useRef } from "react";
import { useAuth } from "react-oidc-context";

import { setAuthErrorHandler } from "../services/apiClient";
import { SESSION_EXPIRED_KEY } from "./sessionFlags";

export function AuthErrorBridge() {
  const auth = useAuth();
  const handling = useRef(false);

  useEffect(() => {
    setAuthErrorHandler((status) => {
      if (status !== 401 || handling.current || !auth.isAuthenticated) {
        return;
      }

      handling.current = true;
      sessionStorage.setItem(SESSION_EXPIRED_KEY, "1");

      void auth.removeUser().finally(() => {
        handling.current = false;
      });
    });

    return () => setAuthErrorHandler(null);
  }, [auth]);

  return null;
}
