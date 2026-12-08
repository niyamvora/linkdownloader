"use client";

import { FolderOpenIcon } from "lucide-react";
import { siGithub } from "simple-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useHealth } from "@/hooks/use-health";
import { api } from "@/lib/api";
import { REPO } from "@/lib/sites";
import { cn } from "@/lib/utils";
import { ConnectAIDialog } from "./connect-ai-dialog";

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground shadow-[0_0_24px_-4px] shadow-primary/60">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
        </svg>
      </span>
      linkdownloader
    </span>
  );
}

export function SiteHeader() {
  const health = useHealth();
  const ok = !!health?.ytdlp;
  return (
    <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
      <Logo />
      <div className="flex items-center gap-1.5">
        {health && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline" className="hidden gap-1.5 font-mono sm:inline-flex">
                <span className={cn("size-1.5 rounded-full", ok ? "bg-primary shadow-[0_0_8px] shadow-primary" : "bg-destructive")} />
                {ok ? `yt-dlp ${health.ytdlp}` : "yt-dlp missing"}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {ok ? "Engine ready" : "Install yt-dlp to start"} · ffmpeg {health.ffmpeg ? "✓" : "missing"} · {health.deno ? "Deno" : "Node"} for YouTube
              {health.proxy ? " · proxy on" : ""}
              {health.cookies ? " · cookies on" : ""}
            </TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Open downloads folder" onClick={() => api.openFolder()}>
              <FolderOpenIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{health ? health.downloadDir : "Open downloads folder"}</TooltipContent>
        </Tooltip>
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={REPO} target="_blank" rel="noreferrer" aria-label="Source on GitHub">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d={siGithub.path} />
            </svg>
          </a>
        </Button>
        <ConnectAIDialog />
      </div>
    </header>
  );
}
