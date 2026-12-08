import { Downloader } from "@/components/downloader/downloader";
import { SiteHeader } from "@/components/site-header";
import { LLMS_TXT, SITE_URL } from "@/lib/llms";
import { brandColor, FEATURED, REPO } from "@/lib/sites";

// For search engines: what this app is, as schema.org data.
const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "LinkDownloader",
  url: SITE_URL,
  description:
    "Free, open-source, self-hosted downloader for YouTube, Instagram, TikTok and 1,800+ sites, built on yt-dlp. Video up to 8K, audio as MP3, M4A, Opus, WAV or FLAC. No ads. Built-in MCP server so AI agents can download media.",
  applicationCategory: "MultimediaApplication",
  operatingSystem: "macOS, Windows, Linux",
  isAccessibleForFree: true,
  license: "https://opensource.org/licenses/MIT",
  downloadUrl: REPO,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  featureList: [
    "Download video up to 8K as MP4, MKV or WebM",
    "Extract audio as MP3, M4A, Opus, WAV or FLAC",
    "Batch downloads and playlists",
    "MCP server for AI agents",
    "Runs locally: no ads, no tracking",
  ],
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replaceAll("<", "\\u003c") }} />
      {/* For AI agents that read this page's HTML: the /llms.txt guide. Browsers never run or show this script type. */}
      <script type="text/llms.txt" dangerouslySetInnerHTML={{ __html: LLMS_TXT.replaceAll("</", "<\\/") }} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-10 px-4 pt-8 pb-16 sm:px-6 sm:pt-14">
        <section className="flex flex-col items-center gap-5 text-center">
          <h1 className="text-5xl font-semibold tracking-[-0.04em] text-balance sm:text-7xl">
            Download <span className="font-serif font-normal tracking-normal text-primary italic">anything</span>.
          </h1>
          <p className="max-w-xl text-base text-balance text-muted-foreground sm:text-lg">
            Paste links from YouTube, Instagram, TikTok and 1,800+ sites. Video up to 8K, audio as MP3, WAV, FLAC or M4A. It runs on your machine: no
            ads, no popups, no junk.
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 pt-1" aria-label="Works with">
            {FEATURED.map(({ icon, name }) => (
              <li key={name} title={name} className="group">
                <svg
                  viewBox="0 0 24 24"
                  className="size-5 text-muted-foreground opacity-60 grayscale transition duration-300 group-hover:opacity-100 group-hover:grayscale-0"
                  fill={brandColor(icon)}
                  role="img"
                  aria-label={name}
                >
                  <path d={icon.path} />
                </svg>
              </li>
            ))}
            <li className="font-mono text-xs text-muted-foreground">+1,800 more</li>
          </ul>
        </section>

        <Downloader />
      </main>
      <footer className="mx-auto w-full max-w-4xl px-4 pb-8 text-center text-xs text-muted-foreground sm:px-6">
        Open source (MIT). Powered by{" "}
        <a className="underline-offset-4 hover:text-foreground hover:underline" href="https://github.com/yt-dlp/yt-dlp" target="_blank" rel="noreferrer">
          yt-dlp
        </a>{" "}
        and ffmpeg. Download only what you have the right to.{" "}
        <a className="underline-offset-4 hover:text-foreground hover:underline" href={REPO} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>
    </>
  );
}
