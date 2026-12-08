"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { ArrowDownToLineIcon, BrushCleaningIcon, ClipboardPasteIcon, PlusIcon, SaveAllIcon, TriangleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useHealth } from "@/hooks/use-health";
import { useJobs } from "@/hooks/use-jobs";
import { api, DEFAULT_OPTIONS, isActive, type Info, type Job, type Options } from "@/lib/api";
import { extractLinks } from "@/lib/format";
import { LinkRow, type Draft } from "./link-row";
import { OptionsBar, optionsLabel } from "./options-bar";

let seq = 0;
const blank = (url = ""): Draft => ({ key: `d${++seq}`, url, state: "idle" });
const OPTIONS_KEY = "linkdownloader:options";
const PROBES_AT_ONCE = 3; // each probe is a yt-dlp process, and browsers allow ~6 connections per host

export function Downloader() {
  const health = useHealth();
  const { jobs: serverJobs, connected } = useJobs();
  const [drafts, setDrafts] = useState<Draft[]>(() => [blank()]);
  const [posted, setPosted] = useState<Job[]>([]); // jobs we created that the SSE stream hasn't echoed yet
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // removed here, not yet gone server-side
  const [jobInfo, setJobInfo] = useState<Record<string, Info>>({});
  const [options, setOptionsState] = useState<Options>(DEFAULT_OPTIONS);
  const [focusKey, setFocusKey] = useState<string>();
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
  const queue = useRef<(() => Promise<void>)[]>([]);
  const running = useRef(0);
  const pump = useCallback(() => {
    while (running.current < PROBES_AT_ONCE && queue.current.length) {
      const task = queue.current.shift()!;
      running.current++;
      task().finally(() => {
        running.current--;
        pump();
      });
    }
  }, []);
  const probe = useCallback(
    (key: string, url: string) => {
      if (!extractLinks(url).length && !/^\S+\.\S+\/\S*$/.test(url.trim())) return; // not a link yet
      updateDraft(key, { probed: url, state: "loading", error: undefined });
      queue.current.push(async () => {
        try {
          const info = await api.info(url);
          setDrafts((ds) => ds.map((d) => (d.key === key && d.url === url ? { ...d, info, state: "ready" } : d)));
        } catch (e) {
          setDrafts((ds) => ds.map((d) => (d.key === key && d.url === url ? { ...d, state: "error", error: (e as Error).message } : d)));
        }
      });
      pump();
    },
    [pump, updateDraft],
  );

  // ---- adding links ----
  const addLinks = useCallback(
    (links: string[], intoKey?: string) => {
      if (!links.length) return;
      setDrafts((ds) => {
        const at = intoKey ? ds.findIndex((d) => d.key === intoKey) : ds.findIndex((d) => !d.url);
        const fresh = links.map((l) => blank(l));
        const next = at < 0 ? [...ds, ...fresh] : [...ds.slice(0, at), ...fresh, ...ds.slice(at + 1)];
        return next.at(-1)?.url ? [...next, blank()] : next; // always leave an empty row to paste into
      });
      if (links.length > 1) toast(`Added ${links.length} links`);
    },
    [],
  );

  const addRow = (afterKey?: string) => {
    const empty = drafts.find((x) => !x.url && x.key !== afterKey);
    if (empty) return setFocusKey(empty.key);
    const d = blank();
    setDrafts((ds) => {
      const i = afterKey ? ds.findIndex((x) => x.key === afterKey) + 1 : ds.length;
      return [...ds.slice(0, i), d, ...ds.slice(i)];
    });
    setFocusKey(d.key);
  };

  const pasteFromClipboard = async () => {
    try {
      const links = extractLinks(await navigator.clipboard.readText());
      if (links.length) addLinks(links);
      else toast("No links on the clipboard");
    } catch {
      toast("Clipboard access was blocked. Press ⌘V / Ctrl+V instead.");
    }
  };

  // Paste anywhere on the page (outside an input) adds the links.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable=true]")) return;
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
      setDrafts((ds) => {
        const rest = ds.filter((x) => x.key !== d.key);
        return rest.some((x) => !x.url) ? rest : [...rest, blank()];
      });
    } catch (e) {
      updateDraft(d.key, { busy: false, state: "error", error: (e as Error).message });
    }
  };

  const ready = drafts.filter((d) => d.url.trim() && !d.busy && !d.info?.playlist);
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
              ...blank(e.url),
              probed: e.url,
              state: "ready" as const,
              info: { url: e.url, id: "", title: e.title, thumbnail: e.thumbnail, duration: e.duration, site: d.info!.site, playlist: false },
            })),
      ),
    );
    toast(`Added ${entries.length} videos from “${d.info?.title}”`);
  };

  const removeDraft = (key: string) =>
    setDrafts((ds) => {
      const rest = ds.filter((d) => d.key !== key);
      return rest.length ? rest : [blank()];
    });

  const removeJob = (j: Job) => {
    setHidden((h) => new Set(h).add(j.id));
    api.remove(j.id).catch((e) => toast.error(e.message));
  };

  const finished = jobs.filter((j) => !isActive(j));
  const done = jobs.filter((j) => j.status === "done");
  const active = jobs.filter(isActive);

  const clearFinished = () => {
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
            {jobs.length ? `${done.length} saved${finished.length - done.length ? ` · ${finished.length - done.length} failed` : ""}` : "Add as many as you like. They download 3 at a time."}
          </CardDescription>
          <CardAction className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={pasteFromClipboard}>
              <ClipboardPasteIcon data-icon="inline-start" />
              Paste
            </Button>
            {done.length > 1 && (
              <Button variant="ghost" size="sm" onClick={saveAll}>
                <SaveAllIcon data-icon="inline-start" />
                Save all
              </Button>
            )}
            {finished.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clearFinished}>
                <BrushCleaningIcon data-icon="inline-start" />
                Clear
              </Button>
            )}
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-2 py-4">
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false} mode="popLayout">
              {jobs.map((j) => (
                <LinkRow key={j.id} job={j} info={jobInfo[j.id]} onRemove={() => removeJob(j)} />
              ))}
              {drafts.map((d) => (
                <LinkRow
                  key={d.key}
                  draft={d}
                  autoFocus={focusKey === d.key}
                  onUrl={(url) => updateDraft(d.key, { url, ...(url !== d.probed && { state: "idle", info: undefined, error: undefined }) })}
                  onPasteLinks={(links) => addLinks(links, d.key)}
                  onProbe={probe}
                  onEnter={() => addRow(d.key)}
                  onDownload={() => startDraft(d)}
                  onExpand={() => expandPlaylist(d)}
                  onRemove={() => removeDraft(d.key)}
                />
              ))}
            </AnimatePresence>
          </ul>
          <Button variant="ghost" className="h-11 w-full border-dashed border-border text-muted-foreground" onClick={() => addRow()}>
            <PlusIcon data-icon="inline-start" />
            Add another link
            <KbdGroup className="ml-2 hidden sm:inline-flex">
              <Kbd>⌘</Kbd>
              <Kbd>V</Kbd>
            </KbdGroup>
            <span className="hidden text-xs sm:inline">anywhere to paste</span>
          </Button>
        </CardContent>

        <Separator />
        <CardFooter className="flex flex-col items-stretch gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <OptionsBar options={options} onChange={setOptions} />
          <Button size="lg" className="h-11 px-5 text-[15px] shadow-lg shadow-primary/20" disabled={!ready.length || starting || !connected} onClick={downloadAll}>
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
