import type { ReactNode } from "react";
import { useCurrentRole, type AppRole } from "../auth/CurrentUserContext";

interface CanProps {
  role: AppRole | AppRole[];
  children: ReactNode;
  fallback?: ReactNode;
}

export function Can({ role, children, fallback = null }: CanProps) {
  const { role: current, loading } = useCurrentRole();

  if (loading || !current) return <>{fallback}</>;

  const allowed = Array.isArray(role) ? role.includes(current) : current === role;

  return <>{allowed ? children : fallback}</>;
}
