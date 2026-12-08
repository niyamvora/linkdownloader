"use client";

import { AudioLinesIcon, ClapperboardIcon } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Mode, Options } from "@/lib/api";

const QUALITIES = [
  ["best", "Best available"],
  ["4320", "8K · 4320p"],
  ["2160", "4K · 2160p"],
  ["1440", "2K · 1440p"],
  ["1080", "Full HD · 1080p"],
  ["720", "HD · 720p"],
  ["480", "480p"],
  ["360", "360p"],
];
const CONTAINERS = [
  ["mp4", "MP4"],
  ["mkv", "MKV"],
  ["webm", "WebM"],
];
const AUDIO = [
  ["mp3", "MP3"],
  ["m4a", "M4A · AAC"],
  ["opus", "Opus"],
  ["wav", "WAV · lossless"],
  ["flac", "FLAC · lossless"],
  ["best", "Original · no re-encode"],
];
const BITRATES = ["320", "256", "192", "128", "96"];
const LOSSY = ["mp3", "m4a", "opus"];

/** "4K MP4", "MP3 320k": what the Download button says it will make. */
export function optionsLabel(o: Options) {
  if (o.mode === "audio") return LOSSY.includes(o.audio) ? `${o.audio.toUpperCase()} ${o.bitrate}k` : AUDIO.find(([v]) => v === o.audio)![1].split(" · ")[0];
  const q = { best: "Best", "4320": "8K", "2160": "4K", "1440": "2K" }[o.quality] ?? `${o.quality}p`;
  return `${q} ${o.container.toUpperCase()}`;
}

function Picker({ label, value, items, onChange }: { label: string; value: string; items: string[][]; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="min-w-28">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function OptionsBar({ options, onChange }: { options: Options; onChange: (o: Partial<Options>) => void }) {
  const o = options;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        value={o.mode}
        onValueChange={(v) => v && onChange({ mode: v as Mode })}
        aria-label="Download as"
      >
        <ToggleGroupItem value="video" className="data-[state=on]:text-primary">
          <ClapperboardIcon data-icon="inline-start" />
          Video
        </ToggleGroupItem>
        <ToggleGroupItem value="audio" className="data-[state=on]:text-audio">
          <AudioLinesIcon data-icon="inline-start" />
          Audio
        </ToggleGroupItem>
      </ToggleGroup>

      {o.mode === "video" ? (
        <>
          <Picker label="Quality" value={o.quality} items={QUALITIES} onChange={(quality) => onChange({ quality })} />
          <Picker label="Container" value={o.container} items={CONTAINERS} onChange={(container) => onChange({ container })} />
        </>
      ) : (
        <>
          <Picker label="Audio format" value={o.audio} items={AUDIO} onChange={(audio) => onChange({ audio })} />
          {LOSSY.includes(o.audio) && (
            <Picker label="Bitrate" value={o.bitrate} items={BITRATES.map((b) => [b, `${b} kbps`])} onChange={(bitrate) => onChange({ bitrate })} />
          )}
        </>
      )}

      <Field orientation="horizontal" className="w-auto gap-2 pl-1">
        <Switch id="embed" checked={o.embed} onCheckedChange={(embed) => onChange({ embed })} />
        <FieldLabel htmlFor="embed" className="font-normal text-muted-foreground">
          {o.mode === "audio" ? "Tags & cover art" : "Metadata & chapters"}
        </FieldLabel>
      </Field>
    </div>
  );
}
