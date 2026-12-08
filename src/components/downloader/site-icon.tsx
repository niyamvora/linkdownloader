import { Link2Icon } from "lucide-react";
import { cn } from "@/lib/utils";
import { brandColor, siteFor } from "@/lib/sites";

export function SiteIcon({ url, site, className }: { url?: string; site?: string; className?: string }) {
  const { name, icon } = siteFor(url, site);
  if (!icon) return <Link2Icon aria-label={name} className={cn("size-4 text-muted-foreground", className)} />;
  return (
    <svg role="img" aria-label={name} viewBox="0 0 24 24" className={cn("size-4", className)} fill={brandColor(icon)}>
      <path d={icon.path} />
    </svg>
  );
}
