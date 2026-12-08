// Client for the Go backend in src/server (served at /api/* by Next.js).

export type Mode = "video" | "audio";

export type Options = {
  mode: Mode;
  quality: string; // best | 4320 | 2160 | 1440 | 1080 | 720 | 480 | 360
  container: string; // mp4 | mkv | webm
  audio: string; // mp3 | m4a | opus | wav | flac | best
  bitrate: string; // 320 | 256 | 192 | 128 | 96
  embed: boolean; // title, artist, cover art, chapters
};

export const DEFAULT_OPTIONS: Options = { mode: "video", quality: "best", container: "mp4", audio: "mp3", bitrate: "320", embed: true };

export type JobStatus = "queued" | "downloading" | "processing" | "done" | "error" | "canceled";

export type Job = {
  id: string;
  url: string;
  options: Options;
  label: string;
  source: "web" | "mcp";
  status: JobStatus;
  title?: string;
  thumbnail?: string;
  site?: string;
  duration?: number;
  progress: number;
  speed?: number;
  eta?: number;
  downloaded?: number;
  total?: number;
  path?: string;
  file?: string;
  size?: number;
  error?: string;
  createdAt: string;
};

export type Entry = { url: string; title: string; duration?: number; thumbnail?: string };

export type Info = {
  url: string;
  id: string;
  title: string;
  thumbnail?: string;
  uploader?: string;
  site: string;
  duration?: number;
  heights?: number[];
  playlist: boolean;
  entries?: Entry[];
};

export type Health = {
  version: string;
  downloadDir: string;
  concurrency: number;
  ytdlp?: string;
  ffmpeg: boolean;
  deno: boolean;
  proxy: boolean;
  cookies: boolean;
};

export const isActive = (j?: Job) => !!j && (j.status === "queued" || j.status === "downloading" || j.status === "processing");

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? data.errors?.[0] ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  health: () => call<Health>("/api/health"),
  info: (url: string, signal?: AbortSignal) => call<Info>(`/api/info?url=${encodeURIComponent(url)}`, { signal }),
  download: async (url: string, options: Options) =>
    (await call<{ jobs: Job[] }>("/api/jobs", { method: "POST", body: JSON.stringify({ urls: [url], options }) })).jobs[0],
  cancel: (id: string) => call<void>(`/api/jobs/${id}/cancel`, { method: "POST" }),
  retry: (id: string) => call<Job>(`/api/jobs/${id}/retry`, { method: "POST" }),
  remove: (id: string, deleteFile = false) => call<void>(`/api/jobs/${id}${deleteFile ? "?deleteFile=1" : ""}`, { method: "DELETE" }),
  clearFinished: () => call<void>("/api/jobs", { method: "DELETE" }),
  reveal: (id: string) => call<void>(`/api/jobs/${id}/reveal`, { method: "POST" }),
  openFolder: () => call<void>("/api/folder", { method: "POST" }),
  fileUrl: (id: string) => `/api/jobs/${id}/file`,
};
