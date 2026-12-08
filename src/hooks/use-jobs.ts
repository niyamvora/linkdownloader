"use client";

import { useEffect, useState } from "react";
import type { Job } from "@/lib/api";

/** Live job list from the server's SSE stream. EventSource reconnects by itself. */
export function useJobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("jobs", (e) => {
      setJobs(JSON.parse((e as MessageEvent).data));
      setConnected(true);
    });
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);
  return { jobs, connected };
}
