export function formatBytes(n?: number) {
  if (!n || n <= 0) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1);
  return `${(n / 1024 ** i).toFixed(i < 2 ? 0 : 1)} ${u[i]}`;
}

export function formatDuration(s?: number) {
  if (!s || s <= 0) return "";
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** 2160 → "4K", 1080 → "1080p" */
export function heightLabel(h: number) {
  if (h >= 4320) return "8K";
  if (h >= 2160) return "4K";
  if (h >= 1440) return "2K";
  return `${h}p`;
}

/** Pulls every link out of pasted text: one per line, comma-separated, or mixed with words. */
export function extractLinks(text: string) {
  const found = text.match(/(?:https?:\/\/|www\.)[^\s"'<>,]+|\b(?:youtu\.be|(?:[\w-]+\.)?(?:youtube|instagram|tiktok|x|twitter|facebook|vimeo|reddit|soundcloud)\.com)\/[^\s"'<>,]+/gi);
  return [...new Set(found ?? [])];
}
