# LinkDownloader

**Download anything. No ads, no popups, no junk.**

A self-hosted downloader for YouTube, Instagram, TikTok, X, Reddit, Vimeo, SoundCloud and [1,800+ other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md). Paste one link or fifty, pick video (up to 8K) or audio (MP3, M4A, Opus, WAV, FLAC), and the files land in a folder on your machine. It is also an **MCP server**, so Claude, Cursor or any AI agent can download for you.

![LinkDownloader: the paste box with three links ready to download](docs/screenshot.png)

Why: the "paste a link" download sites are full of ads, fake buttons, popups and bundled installers. Every one of them runs [yt-dlp](https://github.com/yt-dlp/yt-dlp) underneath. LinkDownloader puts a clean interface on yt-dlp and runs it on your own computer.

## Features

- **Paste anything.** Paste into the box at the top, or press <kbd>⌘V</kbd> / <kbd>Ctrl+V</kbd> anywhere on the page. Each link becomes a card; paste a whole list and every link in it is added (duplicates are skipped).
- **Batch downloads.** No limit on links. Download them all in one click, three at a time (configurable), or one card at a time.
- **Preview before you download.** Each link shows its thumbnail, title, uploader, length and best quality (for example a **4K** badge).
- **Playlists.** A playlist or channel link expands into one row per video ("Add 182").
- **Video.** Best, 8K, 4K, 2K, 1080p, 720p, 480p or 360p, as MP4, MKV or WebM. Separate video and audio streams are merged with ffmpeg.
- **Audio.** MP3, M4A (AAC), Opus at 96 to 320 kbps, lossless WAV and FLAC, or the original stream with no re-encode.
- **Tags and cover art.** Title, artist, thumbnail and chapters are embedded in the file (switchable).
- **Live progress.** Percent, speed, ETA and size, pushed from the server over Server-Sent Events. Cancel, retry, save a copy through the browser, or show the file in Finder or Explorer.
- **AI-ready.** A built-in MCP server with 4 tools. Downloads an agent starts show up live in the UI, marked **AI**.
- **Private by default.** It listens on `127.0.0.1` only. There is no account, no tracking and no telemetry.

## Quick start

You need **Node.js 20+**, **Go 1.25+**, **yt-dlp**, **ffmpeg** and, recommended, **Deno** (yt-dlp uses it to solve YouTube's JavaScript challenges; without it LinkDownloader falls back to Node).

```bash
# macOS
brew install node go yt-dlp ffmpeg deno       # Homebrew's yt-dlp pulls in Deno already

# Windows
winget install OpenJS.NodeJS GoLang.Go yt-dlp.yt-dlp Gyan.FFmpeg DenoLand.Deno

# Linux (Debian/Ubuntu): install Node and Go from your package manager, then
pipx install yt-dlp && sudo apt install ffmpeg && curl -fsSL https://deno.land/install.sh | sh
```

```bash
git clone https://github.com/niyamvora/linkdownloader.git
cd linkdownloader
npm install          # also runs `go mod download`
npm run dev          # → http://localhost:7171
```

For everyday use, run the production build:

```bash
npm run build && npm start   # → http://localhost:7171
```

Files are saved to `~/Downloads/LinkDownloader` unless you set `LD_DOWNLOAD_DIR`.

> **Keep yt-dlp updated.** Sites change all the time and yt-dlp ships fixes within days. When a site stops working, update first: `brew upgrade yt-dlp`, `yt-dlp -U`, or `pipx upgrade yt-dlp`.

## Use it from AI (MCP)

LinkDownloader serves an [MCP](https://modelcontextprotocol.io) endpoint over Streamable HTTP at `http://localhost:7171/api/mcp`. It works while the app is running. The **Connect AI** button in the app shows these snippets with your exact address.

**Claude Code**

```bash
claude mcp add --transport http linkdownloader http://localhost:7171/api/mcp
```

**Cursor, VS Code, Windsurf and other clients** (`mcp.json`)

```json
{ "mcpServers": { "linkdownloader": { "url": "http://localhost:7171/api/mcp" } } }
```

**Claude Desktop** (`claude_desktop_config.json`, bridged with [mcp-remote](https://www.npmjs.com/package/mcp-remote))

```json
{ "mcpServers": { "linkdownloader": { "command": "npx", "args": ["-y", "mcp-remote", "http://localhost:7171/api/mcp"] } } }
```

| Tool | What it does |
| --- | --- |
| `get_media_info` | Title, uploader, length, thumbnail and available resolutions for a link, or the items of a playlist. Read-only. |
| `download_media` | Downloads one or more `urls` with `mode` (`video` / `audio`), `quality`, `container`, `audio`, `bitrate` and `embed`. It waits until the files are saved (sending progress notifications) and returns their absolute paths. Pass `wait: false` to return at once. |
| `list_downloads` | Every download in this session, with status, progress and file path. |
| `cancel_download` | Stops a download by id. |

Agents that don't use MCP can read `http://localhost:7171/llms.txt`, a plain-text guide to the tools and the REST API ([llms.txt](https://llmstxt.org) format). The home page carries the same guide in its HTML, so a browser-driving agent finds the API instead of clicking through the page.

Things to ask: *"Download this playlist as 320k MP3s"*, *"Save these three reels in 1080p and tell me the file sizes"*, *"What resolutions does this video have?"*

## Configuration

Put these in `.env.local` (see [.env.example](.env.example)) and restart.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LD_DOWNLOAD_DIR` | `~/Downloads/LinkDownloader` | Where files are saved. |
| `LD_CONCURRENCY` | `3` | Downloads that run at once. |
| `LD_PROXY` | none | `http://`, `https://` or `socks5://` proxy for sites your network blocks (for example TikTok in India). |
| `LD_COOKIES_FROM_BROWSER` | none | `chrome`, `firefox`, `safari`, `brave`, `edge`… Uses your browser's logins for private, age-restricted or login-walled media. |
| `LD_COOKIES_FILE` | none | A Netscape `cookies.txt`, as an alternative to the above. |
| `LD_YTDLP` | `yt-dlp` | Path to yt-dlp if it is not on `PATH`. |
| `LD_PUBLIC_URL` | `http://localhost:7171` | Public address used in `/llms.txt` and the page metadata. Read at build time. |
| `LD_ALLOWED_HOSTS` | none | Extra `Host` headers to accept (LAN or reverse proxy). See [Security](#security). |

## How it works

```
Browser (Next.js 16 + React 19 + shadcn/ui)
   │  fetch /api/*   EventSource /api/events
   ▼
src/app/api/[...path]/route.go       ← a Next.js Go route handler (experimental.goRoutes)
   ▼
src/server (Go)
   ├─ api.go     REST + Server-Sent Events, Host check, cross-origin protection
   ├─ jobs.go    queue, concurrency slots, cancel / retry, live state
   ├─ ytdlp.go   probe links, run yt-dlp, parse its progress
   ├─ options.go allowlisted formats → yt-dlp flags
   └─ mcp.go     MCP server (official Go SDK) on /api/mcp
   ▼
yt-dlp + ffmpeg (+ Deno for YouTube)
```

The backend is Go, running inside Next.js through [`route.go`](https://nextjs.org/docs/app/api-reference/file-conventions/route-go). One catch-all route means one Go process, so the web UI and AI clients share one queue. `next build` compiles it into a single executable, and `next start` runs it without needing a Go toolchain.

yt-dlp does the extraction and downloading, the parts that break when sites change, so LinkDownloader inherits its fixes for free. A download is network-bound, so the speed comes from yt-dlp's parallel fragment downloads and your connection, not from the language around it.

### REST API

| Method | Path | |
| --- | --- | --- |
| `GET` | `/api/health` | yt-dlp / ffmpeg / Deno status, download folder |
| `GET` | `/api/info?url=` | Metadata for a link (or playlist entries) |
| `GET` | `/api/jobs` | All downloads |
| `POST` | `/api/jobs` | `{"urls": [...], "options": {"mode": "audio", "audio": "mp3", "bitrate": "320"}}` |
| `DELETE` | `/api/jobs` | Clear finished downloads from the list (files stay) |
| `DELETE` | `/api/jobs/{id}` | Remove one (cancels it first; `?deleteFile=1` also deletes the file) |
| `POST` | `/api/jobs/{id}/cancel` · `/retry` · `/reveal` | Cancel, retry, show in file manager |
| `GET` | `/api/jobs/{id}/file` | Download the saved file (supports Range requests) |
| `GET` | `/api/events` | Server-Sent Events: the full job list after every change |
| `*` | `/api/mcp` | MCP Streamable HTTP endpoint |

### Project layout

```
src/
├── app/
│   ├── api/[...path]/route.go   all /api routes → Go
│   ├── layout.tsx, page.tsx, globals.css
├── components/
│   ├── ui/                      shadcn/ui components
│   ├── downloader/              the link list, rows, options bar
│   ├── connect-ai-dialog.tsx
│   └── site-header.tsx
├── hooks/                       use-jobs (SSE), use-health
├── lib/                         API client, formatting, site icons
└── server/                      the Go backend (+ server_test.go)
```

## Development

```bash
npm run dev     # Next.js + Go route, hot reload for both
npm test        # Go tests: option → flag mapping, link cleaning, progress parsing, MCP schemas
npm run lint
```

`go mod tidy` fails at the repo root because Go reads `src/app/api/[...path]` as a package path. Next.js compiles that route itself. Add Go dependencies with `go get <module>@<version>` instead.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| *"Sign in to confirm you're not a bot"* (YouTube) | `LD_COOKIES_FROM_BROWSER=chrome` (or your browser), and update yt-dlp. |
| *"login required"* / *"rate-limit reached"* (Instagram) | `LD_COOKIES_FROM_BROWSER=…` with a browser where you are logged in to Instagram. |
| TikTok times out | Your network may block TikTok. Set `LD_PROXY` to a proxy or VPN. |
| *"This video has no audio track"* | That post is video-only. Download it as video instead. |
| A site that worked yesterday fails | Update yt-dlp. |
| *"yt-dlp is not installed"* banner | Install it (see Quick start), or point `LD_YTDLP` at it. |

## Security

LinkDownloader runs programs on your computer on behalf of whoever can reach it, so it is locked to your machine by default:

- Next.js listens on `127.0.0.1` only.
- Every `/api` request must carry a localhost `Host` header (blocks DNS rebinding) unless you list more hosts in `LD_ALLOWED_HOSTS`.
- Go's `http.CrossOriginProtection` rejects requests other websites send from your browser.
- Links must be `http(s)` URLs and are passed to yt-dlp after `--`. Every format option is checked against an allowlist, so no request can inject yt-dlp flags.
- Files are served only from the path yt-dlp reported for that job.

**Do not expose it to the internet.** There is no login, and yt-dlp fetches any URL it is given. To use it from your phone on your home network, run `npm start -- -H 0.0.0.0` with `LD_ALLOWED_HOSTS=<your-ip>:7171`, or put it behind a reverse proxy that adds authentication.

## Roadmap

- [ ] Subtitles (download and embed)
- [ ] Clip a time range (`--download-sections`)
- [ ] Per-link format override
- [ ] Keep the download history across restarts
- [ ] Docker image and a desktop app build
- [ ] Browser extension: "send this tab to LinkDownloader"

Issues and pull requests are welcome. If LinkDownloader saves you time, a star on GitHub helps other people find it. Missing a feature? [Open an issue](https://github.com/niyamvora/linkdownloader/issues/new) with a short description of what you need.

## Legal

LinkDownloader is a tool. Download only content you own or have permission to download, and follow each site's terms. The authors are not responsible for how it is used.

## License

[MIT](LICENSE). Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense), [FFmpeg](https://ffmpeg.org), [Next.js](https://nextjs.org), [shadcn/ui](https://ui.shadcn.com), [Motion](https://motion.dev), [Simple Icons](https://simpleicons.org) and the [MCP Go SDK](https://github.com/modelcontextprotocol/go-sdk).
