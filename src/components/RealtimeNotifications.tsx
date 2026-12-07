import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "react-oidc-context";

import { useRealtimeEvent } from "../hooks/useRealtime";
import { realtimeService } from "../services/realtimeService";
import "./realtime.css";

interface Notice {
  key: string;
  id: string;
  title: string;
  subject: string;
}

const AUTO_DISMISS_MS = 8000;
const MAX_VISIBLE = 4;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function RealtimeNotifications() {
  const auth = useAuth();
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    if (!auth.isAuthenticated) {
      return undefined;
    }

    realtimeService.connect();
    return () => realtimeService.disconnect();
  }, [auth.isAuthenticated]);

  const dismiss = (key: string) =>
    setNotices((current) => current.filter((notice) => notice.key !== key));

  useRealtimeEvent("video.published", (message) => {
    const id = text(message.data?.id);
    if (!id) return;

    const key = `${id}-${Date.now()}`;
    const notice: Notice = {
      key,
      id,
      title: text(message.data?.title) || "Nuevo recurso",
      subject: text(message.data?.subject),
    };

    setNotices((current) => [notice, ...current].slice(0, MAX_VISIBLE));
    window.setTimeout(() => dismiss(key), AUTO_DISMISS_MS);
  });

  return (
    <div className="rt-toasts" role="status" aria-live="polite">
      {notices.map((notice) => (
        <div className="rt-toast" key={notice.key}>
          <div className="rt-toast-text">
            <strong>Nuevo material publicado</strong>
            <span>
              {notice.title}
              {notice.subject ? ` · ${notice.subject}` : ""}
            </span>
          </div>
          <Link to={`/videos/${notice.id}`} onClick={() => dismiss(notice.key)}>
            Ver
          </Link>
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => dismiss(notice.key)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
