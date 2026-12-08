"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ArrowDownToLineIcon, BrushCleaningIcon, LinkIcon, SaveAllIcon, TriangleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useHealth } from "@/hooks/use-health";
import { useJobs } from "@/hooks/use-jobs";
import { api, DEFAULT_OPTIONS, isActive, type Info, type Job, type Options } from "@/lib/api";
import { extractLinks } from "@/lib/format";
import { LinkInput } from "./link-input";
import { LinkRow, type Draft } from "./link-row";
import { OptionsBar, optionsLabel } from "./options-bar";

// ponytail: random, not a module counter. Fast Refresh re-runs this module (counter back to 0) but keeps React state, so a counter repeats keys.
const newKey = () => Math.random().toString(36).slice(2);
const OPTIONS_KEY = "linkdownloader:options";
const PROBES_AT_ONCE = 3; // each probe is a yt-dlp process, and browsers allow ~6 connections per host

export function Downloader() {
  const health = useHealth();
  const { jobs: serverJobs, connected } = useJobs();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [posted, setPosted] = useState<Job[]>([]); // jobs we created that the SSE stream hasn't echoed yet
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // removed here, not yet gone server-side
  const [jobInfo, setJobInfo] = useState<Record<string, Info>>({});
  const [options, setOptionsState] = useState<Options>(DEFAULT_OPTIONS);
  const [starting, setStarting] = useState(false);

  // ---- options, remembered between visits ----
  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPTIONS_KEY);
      if (saved) setOptionsState({ ...DEFAULT_OPTIONS, ...JSON.parse(saved) });
    } catch {}
  }, []);
  const setOptions = (patch: Partial<Options>) =>
    setOptionsState((o) => {
      const next = { ...o, ...patch };
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
      return next;
    });

  // ---- the list: server jobs (oldest first), then drafts ----
  const jobs = useMemo(() => {
    const list = serverJobs ?? [];
    const ids = new Set(list.map((j) => j.id));
    return [...list, ...posted.filter((j) => !ids.has(j.id))].filter((j) => !hidden.has(j.id));
  }, [serverJobs, posted, hidden]);

  const updateDraft = useCallback((key: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d))), []);

  // ---- probing: at most PROBES_AT_ONCE in flight, newest result wins ----
  const listRef = useRef<HTMLDivElement>(null);
  const queue = useRef<(() => Promise<void>)[]>([]);
  const running = useRef(0);
  const pump = useCallback(function next() {
    while (running.current < PROBES_AT_ONCE && queue.current.length) {
      const task = queue.current.shift()!;
      running.current++;
      task().finally(() => {
        running.current--;
        next();
      });
    }
  }, []);
  const probe = useCallback(
    (key: string, url: string) => {
      queue.current.push(async () => {
        try {
          updateDraft(key, { info: await api.info(url), state: "ready" });
        } catch (e) {
          updateDraft(key, { state: "error", error: (e as Error).message });
        }
      });
      pump();
    },
    [pump, updateDraft],
  );

  // ---- adding links: one card per link, no limit; duplicates of a listed link are skipped ----
  const addLinks = useCallback(
    (links: string[]) => {
      const listed = new Set(drafts.map((d) => d.url));
      const fresh: Draft[] = [];
      for (const url of links) {
        if (listed.has(url)) continue;
        listed.add(url);
        fresh.push({ key: newKey(), url, state: "loading" });
      }
      const skipped = links.length - fresh.length;
      if (fresh.length) {
        setDrafts((ds) => [...ds, ...fresh]);
        fresh.forEach((d) => probe(d.key, d.url));
        // New cards go at the end of a fixed-height list: bring them into view.
        requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }));
      }
      if (fresh.length > 1 || skipped) toast(`Added ${fresh.length} link${fresh.length === 1 ? "" : "s"}${skipped ? ` · ${skipped} already in the list` : ""}`);
    },
    [drafts, probe],
  );

  // Paste anywhere on the page (outside an input) adds the links.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable=true]")) return;
      const links = extractLinks(e.clipboardData?.getData("text") ?? "");
      if (links.length) {
        e.preventDefault();
        addLinks(links);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [addLinks]);

  // ---- downloading ----
  const startDraft = async (d: Draft, o = options) => {
    updateDraft(d.key, { busy: true });
    try {
      const job = await api.download(d.url.trim(), o);
      if (d.info) setJobInfo((m) => ({ ...m, [job.id]: d.info! }));
      setPosted((p) => [...p, job]);
      setDrafts((ds) => ds.filter((x) => x.key !== d.key));
    } catch (e) {
      updateDraft(d.key, { busy: false, state: "error", error: (e as Error).message });
    }
  };

  const ready = drafts.filter((d) => !d.busy && !d.info?.playlist);
  const downloadAll = async () => {
    setStarting(true);
    for (const d of ready) await startDraft(d); // in order, so the list keeps your order
    setStarting(false);
  };

  const expandPlaylist = (d: Draft) => {
    const entries = d.info?.entries ?? [];
    setDrafts((ds) =>
      ds.flatMap((x) =>
        x.key !== d.key
          ? [x]
          : entries.map((e) => ({
              key: newKey(),
              url: e.url,
              state: "ready" as const,
              info: { url: e.url, id: "", title: e.title, thumbnail: e.thumbnail, duration: e.duration, site: d.info!.site, playlist: false },
            })),
      ),
    );
    toast(`Added ${entries.length} videos from “${d.info?.title}”`);
  };

  const removeDraft = (key: string) => setDrafts((ds) => ds.filter((d) => d.key !== key));

  const removeJob = (j: Job) => {
    setHidden((h) => new Set(h).add(j.id));
    api.remove(j.id).catch((e) => toast.error(e.message));
  };

  const finished = jobs.filter((j) => !isActive(j));
  const done = jobs.filter((j) => j.status === "done");
  const active = jobs.filter(isActive);

  const clearList = () => {
    setDrafts((ds) => ds.filter((d) => d.busy));
    if (!finished.length) return;
    setHidden((h) => new Set([...h, ...finished.map((j) => j.id)]));
    api.clearFinished().catch((e) => toast.error(e.message));
  };

  const saveAll = () => {
    done.forEach((j, i) =>
      setTimeout(() => {
        const a = Object.assign(document.createElement("a"), { href: api.fileUrl(j.id), download: "" });
        a.click();
      }, i * 400),
    );
  };

  // One toast when a batch finishes, not one per file.
  const prevActive = useRef(0);
  useEffect(() => {
    if (prevActive.current > 0 && active.length === 0) {
      const failed = jobs.filter((j) => j.status === "error").length;
      if (done.length) {
        toast.success(failed ? `Done, but ${failed} failed` : "All downloads finished", {
          description: health ? `Saved to ${health.downloadDir}` : undefined,
          action: { label: "Open folder", onClick: () => api.openFolder() },
        });
      } else if (failed) toast.error(`${failed} download${failed > 1 ? "s" : ""} failed`);
    }
    prevActive.current = active.length;
  }, [active.length, done.length, jobs, health]);

  return (
    <div className="flex flex-col gap-4">
      {health && !health.ytdlp && (
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>yt-dlp is not installed</AlertTitle>
          <AlertDescription>
            Install it, then reload: <code className="font-mono">brew install yt-dlp ffmpeg</code> (macOS), <code className="font-mono">winget install yt-dlp</code> (Windows) or{" "}
            <code className="font-mono">pipx install yt-dlp</code>.
          </AlertDescription>
        </Alert>
      )}
      {health?.ytdlp && !health.ffmpeg && (
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>ffmpeg is missing</AlertTitle>
          <AlertDescription>Audio conversion and HD video (merging) need it: brew install ffmpeg.</AlertDescription>
        </Alert>
      )}

      <Card className="gap-0 bg-card/60 py-0 shadow-2xl shadow-black/40 ring-1 ring-white/[0.03] backdrop-blur-xl">
        <CardHeader className="gap-1 border-b py-4">
          <CardTitle className="flex items-center gap-2">
            Links
            {active.length > 0 && (
              <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                <Spinner className="size-3" />
                {active.length} downloading
              </span>
            )}
          </CardTitle>
          <CardDescription>
            {jobs.length ? `${done.length} saved${finished.length - done.length ? ` · ${finished.length - done.length} failed` : ""}` : `Add as many as you like. They download ${health?.concurrency ?? 3} at a time.`}
          </CardDescription>
          <CardAction className="flex items-center gap-1">
            {done.length > 1 && (
              <Button variant="ghost" size="sm" onClick={saveAll}>
                <SaveAllIcon data-icon="inline-start" />
                Save all
              </Button>
            )}
            {finished.length + drafts.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clearList}>
                <BrushCleaningIcon data-icon="inline-start" />
                Clear
              </Button>
            )}
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 py-4">
          <LinkInput onAdd={addLinks} />
          {/* Fixed height with its own scroll, so adding or removing links never moves the rest of the page. */}
          <motion.div ref={listRef} layoutScroll className="-mr-2 h-80 overflow-y-auto overscroll-contain pr-2 [scrollbar-width:thin]">
            {jobs.length + drafts.length ? (
              <ul className="relative flex flex-col gap-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {jobs.map((j) => (
                    <LinkRow key={j.id} job={j} info={jobInfo[j.id]} onRemove={() => removeJob(j)} />
                  ))}
                  {drafts.map((d) => (
                    <LinkRow key={d.key} draft={d} onDownload={() => startDraft(d)} onExpand={() => expandPlaylist(d)} onRemove={() => removeDraft(d.key)} />
                  ))}
                </AnimatePresence>
              </ul>
            ) : (
              <Empty className="h-full border border-dashed border-border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LinkIcon />
                  </EmptyMedia>
                  <EmptyTitle>No links yet</EmptyTitle>
                  <EmptyDescription>Paste a YouTube, Instagram, TikTok or any other link in the box above. Paste a whole list to add every link in it.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </motion.div>
        </CardContent>

        <Separator />
        <CardFooter className="flex flex-col items-stretch gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <OptionsBar options={options} onChange={setOptions} />
          <Button size="lg" className="h-11 shrink-0 px-5 text-[15px] tabular-nums shadow-lg shadow-primary/20 sm:w-64" disabled={!ready.length || starting || !connected} onClick={downloadAll}>
            {starting ? <Spinner data-icon="inline-start" /> : <ArrowDownToLineIcon data-icon="inline-start" />}
            {ready.length > 1 ? `Download ${ready.length}` : "Download"}
            <span className="font-mono text-xs opacity-70">{optionsLabel(options)}</span>
          </Button>
        </CardFooter>
      </Card>
      {!connected && <p className="text-center text-xs text-destructive">Lost connection to the server. Retrying…</p>}
    </div>
  );
}
