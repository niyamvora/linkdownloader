import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SITE_URL } from "@/lib/llms";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: "italic" });

const description =
  "Free, open-source, self-hosted downloader for YouTube, Instagram, TikTok and 1,800+ sites. Video up to 8K, audio in MP3, WAV, FLAC, M4A or Opus. No ads, no popups, no junk. Built-in MCP server so AI agents can download for you.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL), // makes /llms.txt and og:url absolute
  title: "LinkDownloader: download anything, no ads",
  description,
  applicationName: "LinkDownloader",
  openGraph: { title: "LinkDownloader: download anything, no ads", description, type: "website", siteName: "LinkDownloader" },
  // Points AI agents at the plain-text guide.
  alternates: { types: { "text/plain": [{ url: "/llms.txt", title: "LinkDownloader for AI agents (llms.txt)" }] } },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${mono.variable} ${serif.variable} h-full scheme-dark antialiased`}>
      {/* suppressHydrationWarning: extensions (ColorZilla, Grammarly…) add attributes to <body> before React hydrates */}
      <body className="relative flex min-h-full flex-col" suppressHydrationWarning>
        <div aria-hidden className="backdrop pointer-events-none fixed inset-0 -z-10" />
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        <Toaster theme="dark" position="bottom-center" />
      </body>
    </html>
  );
}
