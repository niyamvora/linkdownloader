import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: "italic" });

export const metadata: Metadata = {
  title: "LinkDownloader: download anything, no ads",
  description:
    "Self-hosted downloader for YouTube, Instagram, TikTok and 1,800+ sites. Video up to 8K, audio in MP3, WAV, FLAC, M4A or Opus. No ads, no popups, no junk.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${mono.variable} ${serif.variable} h-full antialiased`}>
      <body className="relative flex min-h-full flex-col">
        <div aria-hidden className="backdrop pointer-events-none fixed inset-0 -z-10" />
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        <Toaster theme="dark" position="bottom-center" />
      </body>
    </html>
  );
}
