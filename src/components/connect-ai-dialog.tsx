"use client";

import { useState, useSyncExternalStore } from "react";
import { BotIcon, CheckIcon, CopyIcon } from "lucide-react";
import { siClaude } from "simple-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";

const noop = () => () => {};
const useOrigin = () => useSyncExternalStore(noop, () => window.location.origin, () => "http://localhost:7171");

function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return { copy, icon: copied ? <CheckIcon /> : <CopyIcon /> };
}

function Snippet({ label, code }: { label: string; code: string }) {
  const { copy, icon } = useCopy(code);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="relative min-w-0 rounded-lg border bg-muted/40">
        <pre className="overflow-x-auto p-3 pr-10 font-mono text-xs leading-relaxed text-muted-foreground">{code}</pre>
        <Button variant="ghost" size="icon-xs" aria-label={`Copy ${label} snippet`} className="absolute top-2 right-2" onClick={copy}>
          {icon}
        </Button>
      </div>
    </div>
  );
}

const TOOLS = [
  ["get_media_info", "title, length, qualities, playlist items"],
  ["download_media", "one or many links → video or audio files"],
  ["list_downloads", "status, progress and file paths"],
  ["cancel_download", "stop a running download"],
];

export function ConnectAIDialog() {
  const url = `${useOrigin()}/api/mcp`;
  const endpoint = useCopy(url);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <BotIcon data-icon="inline-start" />
          Connect AI
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="size-5" fill={`#${siClaude.hex}`} aria-hidden>
              <path d={siClaude.path} />
            </svg>
            Let AI download for you
          </DialogTitle>
          <DialogDescription>
            LinkDownloader is an MCP server. Connect Claude, Cursor or any MCP client, then just ask: “save this video as MP3”. AI downloads show up here
            live, marked AI.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-medium">MCP endpoint (Streamable HTTP)</p>
            <InputGroup>
              <InputGroupInput readOnly value={url} className="font-mono text-xs" />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Copy endpoint" onClick={endpoint.copy}>
                  {endpoint.icon}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
          <Snippet label="Claude Code" code={`claude mcp add --transport http linkdownloader ${url}`} />
          <Snippet label="Cursor, VS Code, Windsurf… (mcp.json)" code={`{\n  "mcpServers": {\n    "linkdownloader": { "url": "${url}" }\n  }\n}`} />
          <Snippet
            label="Claude Desktop (claude_desktop_config.json)"
            code={`{\n  "mcpServers": {\n    "linkdownloader": { "command": "npx", "args": ["-y", "mcp-remote", "${url}"] }\n  }\n}`}
          />
          <Separator />
          <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
            {TOOLS.map(([name, what]) => (
              <li key={name} className="flex flex-col">
                <code className="font-mono text-primary">{name}</code>
                <span className="text-muted-foreground">{what}</span>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
