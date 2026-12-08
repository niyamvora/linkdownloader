"use client";

import { useEffect, useState } from "react";
import { api, type Health } from "@/lib/api";

let cached: Promise<Health> | undefined; // one request per page load, shared by every caller

/** yt-dlp / ffmpeg availability and server settings. */
export function useHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    (cached ??= api.health()).then(setHealth).catch(() => (cached = undefined));
  }, []);
  return health;
}
