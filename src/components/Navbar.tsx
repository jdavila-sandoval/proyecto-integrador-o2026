import { Link } from "react-router-dom";
import { useAuth } from "react-oidc-context";
import { Logo } from "./Logo";
import { LogoutButton } from "../auth/LogoutButton";

export function Navbar() {
  const auth = useAuth();

  return (
    <header className="site-header">
      <nav className="nav container" aria-label="Navegación principal">
        <Logo />
        <div className="nav-links">
          <a href="/#features">Características</a>
          <a href="/#catalog">Catálogo Demo</a>
          <a href="/#teachers">Docentes</a>
        </div>
        <div className="nav-actions">
          {auth.isLoading ? null : auth.isAuthenticated ? (
            <>
              <LogoutButton className="button button-secondary button-small" />
              <Link className="button button-primary button-small" to="/dashboard">
                Ir al portal <span aria-hidden="true">→</span>
              </Link>
            </>
          ) : (
            <>
              <Link className="button button-ghost" to="/login">
                Iniciar Sesión
              </Link>
              <Link className="button button-primary button-small" to="/register">
                Registrarse <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
