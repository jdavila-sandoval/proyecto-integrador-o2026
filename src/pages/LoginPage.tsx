import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "react-oidc-context";

import { Logo } from "../components/Logo";
import { SESSION_EXPIRED_KEY } from "../auth/sessionFlags";

export function LoginPage() {
  const auth = useAuth();
  const location = useLocation();

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired] = useState(
    () => sessionStorage.getItem(SESSION_EXPIRED_KEY) === "1"
  );

  useEffect(() => {
    sessionStorage.removeItem(SESSION_EXPIRED_KEY);
  }, []);

  const requestedPath: unknown = location.state?.returnTo;

  const returnTo = 
    typeof requestedPath === "string" &&
    requestedPath.startsWith("/") &&
    !requestedPath.startsWith("//")
      ? requestedPath
      : "/dashboard";
  
  const login = async () => {
    setStarting(true);
    setError(null);

    try {
      await auth.signinRedirect({
        state: { returnTo }
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo iniciar el acceso a Cognito."
      );
      setStarting(false);
    }
  };

  if (auth.isLoading) {
    return <main>Comprobando sesión.</main>
  }

  if (auth.isAuthenticated) {
    return <Navigate to={ returnTo } replace />;
  }

  return (
    <main className="auth-page">
      <div className="auth-decoration auth-decoration-one" />
      <div className="auth-decoration auth-decoration-two" />

      <div className="auth-shell">
        <Logo />

        <section className="auth-class">
          <div className="auth-heading">
            <h1>Iniciar sesión</h1>
            <p>Accede a EduStream con tu cuenta.</p>
          </div>

          {expired && (
            <p role="alert">
              Tu sesión expiró o ya no es válida. Inicia sesión de nuevo.
            </p>
          )}

          {( error || auth.error ) && (
            <p role="alert">
              { error ?? auth.error?.message }
            </p>
          )}

          <button
            className="button button-primary submit-button"
            type="button"
            disabled={ starting || Boolean(auth.activeNavigator) }
            onClick={() => void login()}
          >
            { starting ? "Redirigiendo..." : "Continuar con Cognito" }
          </button>

          <p>El inicio de sesión se realiza en la página segura de Cognito.</p>
        </section>

        <Link className="back-home" to="/">
          Volver al inicio
        </Link>
      </div>
    </main>
  )
}
