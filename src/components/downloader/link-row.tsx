"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import {
  ArrowDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  FolderOpenIcon,
  ListPlusIcon,
  RotateCwIcon,
  SaveIcon,
  SparklesIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, isActive, type Info, type Job } from "@/lib/api";
import { extractLinks, formatBytes, formatDuration, heightLabel } from "@/lib/format";
import { siteFor } from "@/lib/sites";
import { cn } from "@/lib/utils";
import { SiteIcon } from "./site-icon";

/** A link typed or pasted in the UI that has not been sent to the server yet. */
export type Draft = {
  key: string;
  url: string;
  probed?: string; // the url `info` / `state` describe
  state: "idle" | "loading" | "ready" | "error";
  info?: Info;
  error?: string;
  busy?: boolean; // download request in flight
};

type RowProps = {
  draft?: Draft;
  job?: Job;
  info?: Info; // probe result carried over from the draft a job came from
  autoFocus?: boolean;
  onUrl?: (url: string) => void;
  onPasteLinks?: (links: string[]) => void;
  onProbe?: (key: string, url: string) => void; // must be stable (useCallback)
  onEnter?: () => void;
  onDownload?: () => void;
  onExpand?: () => void;
  onRemove: () => void;
};

function IconAction({ label, onClick, children, href, disabled }: { label: string; onClick?: () => void; children: React.ReactNode; href?: string; disabled?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <Button variant="ghost" size="icon-sm" asChild>
            <a href={href} download aria-label={label}>
              {children}
            </a>
          </Button>
        ) : (
          <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled}>
            {children}
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function jobStatusText(j: Job) {
  switch (j.status) {
    case "queued":
      return "Waiting for a free slot…";
    case "downloading": {
      if (!j.downloaded && !j.progress) return "Preparing…"; // yt-dlp is still reading the page / solving YouTube's JS
      const parts = [`${Math.floor(j.progress * 100)}%`];
      if (j.total) parts.push(`${formatBytes(j.downloaded)} of ${formatBytes(j.total)}`);
      if (j.speed) parts.push(`${formatBytes(j.speed)}/s`);
      if (j.eta) parts.push(`${formatDuration(j.eta)} left`);
      return parts.join(" · ");
    }
    case "processing":
      return j.options.mode === "audio" ? `Converting to ${j.label}…` : "Merging video & audio…";
    case "done":
      return `Saved · ${formatBytes(j.size)}`;
    case "canceled":
      return "Canceled";
    case "error":
      return j.error ?? "Failed";
  }
}

export function LinkRow({ draft, job, info, autoFocus, onUrl, onPasteLinks, onProbe, onEnter, onDownload, onExpand, onRemove }: RowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const meta = draft?.info ?? info;
  const url = job?.url ?? draft?.url ?? "";
  const title = job?.title || meta?.title;
  const thumb = job?.thumbnail || meta?.thumbnail;
  const site = job?.site || meta?.site;
  const duration = job?.duration || meta?.duration;
  const loading = draft?.state === "loading";
  const active = isActive(job);
  const indeterminate = job?.status === "queued" || job?.status === "processing";

  // Check a typed link once typing pauses. Keyed on the url, not the draft
  // object, so live progress re-renders don't keep resetting the timer.
  const key = draft?.key, typed = draft?.url, probed = draft?.probed;
  useEffect(() => {
    if (!key || !typed || probed === typed || !onProbe) return;
    const t = setTimeout(() => onProbe(key, typed), 600);
    return () => clearTimeout(t);
  }, [key, typed, probed, onProbe]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.15 } }}
      transition={{ type: "spring", stiffness: 500, damping: 40 }}
      className={cn(
        "group/row relative flex items-center gap-3 overflow-hidden rounded-xl border bg-card/70 p-2 pr-2.5 backdrop-blur-sm transition-colors",
        job?.status === "done" && "border-primary/25",
        job?.status === "error" && "border-destructive/30",
      )}
    >
      {/* progress fills the row from the left */}
      {job && (
        <div
          aria-hidden
          className={cn("pointer-events-none absolute inset-y-0 left-0 bg-primary/[0.07] transition-[width] duration-500 ease-out", job.status === "done" && "bg-primary/[0.05]")}
          style={{ width: `${job.status === "done" ? 100 : job.progress * 100}%` }}
        />
      )}

      {/* thumbnail / site tile */}
      <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-border sm:w-28">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote thumbnails from any site; no optimizer proxy on purpose
          <img src={thumb} alt="" referrerPolicy="no-referrer" loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center">
            <SiteIcon url={url} site={site} className="size-6" />
          </div>
        )}
        {loading && <Skeleton className="absolute inset-0 rounded-none" />}
        {thumb && (
          <span className="absolute top-1 left-1 grid size-5 place-items-center rounded-md bg-black/70 backdrop-blur">
            <SiteIcon url={url} site={site} className="size-3" />
          </span>
        )}
        {duration ? (
          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 font-mono text-[10px] leading-4 text-white tabular-nums">{formatDuration(duration)}</span>
        ) : null}
      </div>

      {/* title + status */}
      <div className="relative flex min-w-0 flex-1 flex-col gap-0.5">
        {draft && !meta ? (
          <Input
            ref={inputRef}
            value={draft.url}
            placeholder="Paste a link from YouTube, Instagram, TikTok…"
            aria-label="Link"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            className="h-7 border-0 bg-transparent px-0 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
            onChange={(e) => onUrl?.(e.target.value)}
            onPaste={(e) => {
              const links = extractLinks(e.clipboardData.getData("text"));
              if (links.length > 1 || (links.length === 1 && !draft.url)) {
                e.preventDefault();
                onPasteLinks?.(links);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (draft.url) onProbe?.(draft.key, draft.url);
                onEnter?.();
              }
            }}
          />
        ) : (
          <p className="truncate text-[15px] font-medium" title={title || url}>
            {title || url}
          </p>
        )}

        <div className="flex min-h-5 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {job ? (
            <>
              {job.status === "done" && <CircleCheckIcon className="size-3.5 shrink-0 text-primary" />}
              {job.status === "error" && <CircleAlertIcon className="size-3.5 shrink-0 text-destructive" />}
              {active && (job.status !== "downloading" || !job.downloaded) && <Spinner className="size-3 shrink-0" />}
              <span className={cn("truncate font-mono tabular-nums", job.status === "error" && "font-sans text-destructive")} title={job.error || job.path}>
                {jobStatusText(job)}
              </span>
              <Badge variant="outline" className={cn("ml-auto hidden shrink-0 font-mono sm:inline-flex", job.options.mode === "audio" && "text-audio")}>
                {job.label}
              </Badge>
              {job.source === "mcp" && (
                <Badge variant="secondary" className="shrink-0">
                  <SparklesIcon data-icon="inline-start" />
                  AI
                </Badge>
              )}
            </>
          ) : loading ? (
            <>
              <Skeleton className="h-3 w-40" />
            </>
          ) : draft?.state === "error" ? (
            <span className="truncate text-destructive" title={draft.error}>
              {draft.error}
            </span>
          ) : meta ? (
            <>
              <span className="truncate">{[meta.uploader || siteFor(url, site).name, meta.playlist && `Playlist · ${meta.entries?.length ?? 0} videos`].filter(Boolean).join(" · ")}</span>
              {meta.heights?.[0] ? (
                <Badge variant="outline" className="shrink-0 font-mono">
                  {heightLabel(meta.heights[0])}
                </Badge>
              ) : null}
            </>
          ) : (
            <span className="truncate">{draft?.url ? "Press Enter to check the link" : "Video, short, reel, track or playlist: 1,800+ sites work"}</span>
          )}
        </div>
      </div>

      {/* actions */}
      <div className="relative flex shrink-0 items-center gap-0.5">
        {draft &&
          (meta?.playlist ? (
            <Button size="sm" variant="secondary" onClick={onExpand} disabled={!meta.entries?.length}>
              <ListPlusIcon data-icon="inline-start" />
              Add {meta.entries?.length ?? 0}
            </Button>
          ) : (
            <IconAction label="Download this link" onClick={onDownload} disabled={!draft.url || draft.busy}>
              {draft.busy ? <Spinner /> : <ArrowDownIcon />}
            </IconAction>
          ))}
        {job && active && (
          <IconAction label="Cancel" onClick={() => api.cancel(job.id)}>
            <SquareIcon />
          </IconAction>
        )}
        {job?.status === "done" && (
          <>
            <IconAction label="Save a copy (browser)" href={api.fileUrl(job.id)}>
              <SaveIcon />
            </IconAction>
            <IconAction label="Show in folder" onClick={() => api.reveal(job.id)}>
              <FolderOpenIcon />
            </IconAction>
          </>
        )}
        {(job?.status === "error" || job?.status === "canceled") && (
          <IconAction label="Retry" onClick={() => api.retry(job.id)}>
            <RotateCwIcon />
          </IconAction>
        )}
        {(draft?.url || job) && (
          <IconAction label={job && active ? "Cancel & remove" : "Remove from list"} onClick={onRemove}>
            <XIcon />
          </IconAction>
        )}
      </div>

      {/* thin bar on the bottom edge */}
      {job && job.status !== "done" && job.status !== "error" && job.status !== "canceled" && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
          {indeterminate ? (
            <div className="animate-shimmer h-full w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent" />
          ) : (
            <Progress value={job.progress * 100} className="h-full rounded-none bg-transparent" aria-label="Download progress" />
          )}
        </div>
      )}
    </motion.li>
  );
}
