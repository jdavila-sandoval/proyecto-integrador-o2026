export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/webm"];
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export function validateVideoFile(file: File | null): string | null {
  if (!file) return "Selecciona un archivo de video.";
  if (!ACCEPTED_VIDEO_TYPES.includes(file.type)) {
    return "Formato no admitido. Usa .mp4 o .webm.";
  }
  if (file.size > MAX_VIDEO_BYTES) return "El archivo supera el máximo de 500 MB.";
  if (file.size === 0) return "El archivo está vacío.";
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
