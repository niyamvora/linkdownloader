import { Downloader } from "@/components/downloader/downloader";
import { SiteHeader } from "@/components/site-header";
import { brandColor, FEATURED, REPO } from "@/lib/sites";

export default function Home() {
  return (
    <>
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
