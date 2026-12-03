import { useRealtimeStatus } from "../hooks/useRealtime";
import type { RealtimeStatus } from "../services/realtimeService";
import "./realtime.css";

const LABELS: Record<RealtimeStatus, string> = {
  conectado: "Conectado",
  conectando: "Conectando...",
  reconectando: "Reconectando...",
  desconectado: "Desconectado",
};

export function ConnectionStatus() {
  const status = useRealtimeStatus();

  return (
    <span
      className={`rt-status rt-status-${status}`}
      role="status"
      aria-label={`Notificaciones en tiempo real: ${LABELS[status]}`}
    >
      <span className="rt-dot" aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}
