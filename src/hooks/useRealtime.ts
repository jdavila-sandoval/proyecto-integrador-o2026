import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  realtimeService,
  type RealtimeMessage,
  type RealtimeStatus,
} from "../services/realtimeService";

export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(
    realtimeService.onStatusChange,
    realtimeService.getStatus,
  );
}

export function useRealtimeEvent(
  type: string,
  handler: (message: RealtimeMessage) => void,
): void {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(
    () => realtimeService.subscribe(type, (message) => handlerRef.current(message)),
    [type],
  );
}
