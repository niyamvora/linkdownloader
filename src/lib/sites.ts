import {
  siBandcamp,
  siBilibili,
  siBluesky,
  siDailymotion,
  siFacebook,
  siInstagram,
  siMixcloud,
  siPinterest,
  siReddit,
  siSoundcloud,
  siThreads,
  siTiktok,
  siTumblr,
  siTwitch,
  siVimeo,
  siX,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";

export const REPO = "https://github.com/niyamvora/linkdownloader";

export type Site = { name: string; icon?: SimpleIcon };

// [hostname suffix, yt-dlp extractor key prefix, icon, name]
const SITES: [string[], string, SimpleIcon, string][] = [
  [["youtube.com", "youtu.be", "youtube-nocookie.com"], "youtube", siYoutube, "YouTube"],
  [["instagram.com"], "instagram", siInstagram, "Instagram"],
  [["tiktok.com"], "tiktok", siTiktok, "TikTok"],
  [["x.com", "twitter.com"], "twitter", siX, "X"],
  [["facebook.com", "fb.watch"], "facebook", siFacebook, "Facebook"],
  [["reddit.com", "redd.it"], "reddit", siReddit, "Reddit"],
  [["vimeo.com"], "vimeo", siVimeo, "Vimeo"],
  [["soundcloud.com"], "soundcloud", siSoundcloud, "SoundCloud"],
  [["twitch.tv"], "twitch", siTwitch, "Twitch"],
  [["threads.net", "threads.com"], "threads", siThreads, "Threads"],
  [["bsky.app"], "bluesky", siBluesky, "Bluesky"],
  [["pinterest.com", "pin.it"], "pinterest", siPinterest, "Pinterest"],
  [["dailymotion.com", "dai.ly"], "dailymotion", siDailymotion, "Dailymotion"],
  [["bilibili.com", "b23.tv"], "bili", siBilibili, "Bilibili"],
  [["bandcamp.com"], "bandcamp", siBandcamp, "Bandcamp"],
  [["mixcloud.com"], "mixcloud", siMixcloud, "Mixcloud"],
  [["tumblr.com"], "tumblr", siTumblr, "Tumblr"],
];

/** The logos shown on the landing strip. */
export const FEATURED = SITES.slice(0, 9).map(([, , icon, name]) => ({ icon, name }));

export function siteFor(url?: string, extractor?: string): Site {
  let host = "";
  try {
    host = new URL(url && !url.includes("://") ? `https://${url}` : url ?? "").hostname.replace(/^www\./, "");
  } catch {}
  const key = extractor?.toLowerCase() ?? "";
  for (const [hosts, ex, icon, name] of SITES) {
    if (hosts.some((h) => host === h || host.endsWith(`.${h}`)) || (key && key.startsWith(ex))) return { name, icon };
  }
  return { name: extractor || host || "Link" };
}

/** Brand color, unless it is too dark to see on the dark UI (TikTok, X, Threads…). */
export function brandColor(icon: SimpleIcon) {
  const n = parseInt(icon.hex, 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum < 70 ? "currentColor" : `#${icon.hex}`;
}
