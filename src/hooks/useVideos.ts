import { useCallback, useEffect, useState } from "react";
import { videoService } from "../services/videoService";
import type { VideoItem } from "../types";
import { useRealtimeEvent } from "./useRealtime";

export function useVideos() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      setVideos(await videoService.list());
    } catch (reason) {
      if (!silent) {
        setError(reason instanceof Error ? reason.message : "No se pudieron cargar los videos.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const refresh = useCallback(() => { void load(true); }, [load]);
  useRealtimeEvent("video.published", refresh);
  useRealtimeEvent("video.deleted", refresh);
  useRealtimeEvent("connection.restored", refresh);

  const reload = useCallback(() => load(), [load]);

  return { videos, setVideos, loading, error, reload };
}
