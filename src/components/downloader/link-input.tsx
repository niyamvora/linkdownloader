"use client";

import { useState } from "react";
import { ClipboardPasteIcon, Link2Icon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Field, FieldDescription } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { extractLinks } from "@/lib/format";

/** Typed text → links. A bare "example.com/video" counts too (the server adds https://). */
function toLinks(text: string) {
  const links = extractLinks(text);
  if (links.length) return links;
  const t = text.trim();
  return /^[^\s/]+\.[^\s/]+\/?\S*$/.test(t) ? [t] : [];
}

/** The box at the top of the list. Paste or type links; each one becomes a card below. */
export function LinkInput({ onAdd }: { onAdd: (links: string[]) => void }) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);

  const submit = (text: string) => {
    const links = toLinks(text);
    if (!links.length) {
      setInvalid(!!text.trim());
      return;
    }
    onAdd(links);
    setValue("");
    setInvalid(false);
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (toLinks(text).length) submit(text);
      else toast("No links on the clipboard");
    } catch {
      toast("Clipboard access was blocked. Click the box and press ⌘V / Ctrl+V instead.");
    }
  };

  return (
    <Field data-invalid={invalid || undefined} className="gap-2">
      <InputGroup className="h-14 rounded-xl border-primary/40 pl-1 shadow-inner shadow-black/20 transition-shadow has-[[data-slot=input-group-control]:focus-visible]:shadow-[0_0_0_6px] has-[[data-slot=input-group-control]:focus-visible]:shadow-primary/10">
        <InputGroupAddon>
          <Link2Icon className="text-primary" />
        </InputGroupAddon>
        <InputGroupInput
          autoFocus
          value={value}
          aria-label="Paste links"
          aria-invalid={invalid || undefined}
          placeholder="Paste links here: one, or many at once"
          inputMode="url"
          spellCheck={false}
          autoComplete="off"
          className="text-base"
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
          onPaste={(e) => {
            // Add straight away: no Enter needed, and pasted lists keep every link.
            const text = e.clipboardData.getData("text");
            if (toLinks(text).length) {
              e.preventDefault();
              submit(text);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit(value);
            }
          }}
        />
        <InputGroupAddon align="inline-end" className="gap-1.5 pr-3 has-[>button]:mr-0">
          <InputGroupButton size="sm" variant="ghost" aria-label="Paste from clipboard" onClick={pasteFromClipboard}>
            <ClipboardPasteIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Paste</span>
          </InputGroupButton>
          <InputGroupButton size="sm" variant="default" disabled={!value.trim()} onClick={() => submit(value)}>
            <PlusIcon data-icon="inline-start" />
            Add
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription className="text-xs">
        {invalid ? (
          "That doesn't look like a link. Try something like youtube.com/watch?v=… or a reel / TikTok URL."
        ) : (
          <>
            Press <Kbd>Enter</Kbd> to add. Pasting several links (or a whole list) adds them all. <Kbd>⌘V</Kbd> works anywhere on the page.
          </>
        )}
      </FieldDescription>
    </Field>
  );
}
