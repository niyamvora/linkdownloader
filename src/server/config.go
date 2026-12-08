// Package server is LinkDownloader's backend: a yt-dlp job queue, the JSON/SSE
// API the web UI talks to, and an MCP server for AI clients. Next.js runs it
// through the Go route handler in src/app/api/[...path]/route.go.
package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

const (
	Version = "0.1.0"
	Repo    = "https://github.com/niyamvora/linkdownloader"
)

// Config comes from the environment (LD_* variables, see .env.example).
type Config struct {
	DownloadDir        string   // where finished files land
	YtDlp              string   // yt-dlp executable
	Proxy              string   // e.g. socks5://127.0.0.1:1080, for sites your network blocks
	CookiesFromBrowser string   // e.g. chrome, firefox, safari: for private / age-gated media
	CookiesFile        string   // Netscape cookies.txt, the alternative to CookiesFromBrowser
	Concurrency        int      // yt-dlp processes running at once
	AllowedHosts       []string // Host headers allowed besides localhost (LAN / reverse proxy use)
	hasDeno            bool
}

func loadConfig() Config {
	home, _ := os.UserHomeDir()
	c := Config{
		DownloadDir:        expandHome(env("LD_DOWNLOAD_DIR", filepath.Join(home, "Downloads", "LinkDownloader")), home),
		YtDlp:              env("LD_YTDLP", "yt-dlp"),
		Proxy:              os.Getenv("LD_PROXY"),
		CookiesFromBrowser: os.Getenv("LD_COOKIES_FROM_BROWSER"),
		CookiesFile:        expandHome(os.Getenv("LD_COOKIES_FILE"), home),
		Concurrency:        3,
	}
	if n, err := strconv.Atoi(os.Getenv("LD_CONCURRENCY")); err == nil && n > 0 {
		c.Concurrency = n
	}
	for _, h := range strings.Split(os.Getenv("LD_ALLOWED_HOSTS"), ",") {
		if h = strings.TrimSpace(h); h != "" {
			c.AllowedHosts = append(c.AllowedHosts, strings.ToLower(h))
		}
	}
	_, err := exec.LookPath("deno")
	c.hasDeno = err == nil
	return c
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func expandHome(p, home string) string {
	if p == "~" || strings.HasPrefix(p, "~/") {
		return filepath.Join(home, p[1:])
	}
	return p
}
