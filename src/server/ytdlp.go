package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os/exec"
	"slices"
	"strconv"
	"strings"
	"time"
)

// baseArgs are the flags every yt-dlp call gets.
func (c Config) baseArgs() []string {
	a := []string{"--ignore-config", "--no-playlist", "--no-warnings"}
	if c.Proxy != "" {
		a = append(a, "--proxy", c.Proxy)
	}
	if c.CookiesFromBrowser != "" {
		a = append(a, "--cookies-from-browser", c.CookiesFromBrowser)
	}
	if c.CookiesFile != "" {
		a = append(a, "--cookies", c.CookiesFile)
	}
	// YouTube needs a JS runtime. yt-dlp only enables Deno by default; Node is
	// always here (Next.js runs on it), so fall back to it when Deno is missing.
	if !c.hasDeno {
		a = append(a, "--js-runtimes", "node")
	}
	return a
}

// Info is what the UI shows for a pasted link before downloading it.
type Info struct {
	URL       string  `json:"url"`
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Thumbnail string  `json:"thumbnail,omitempty"`
	Uploader  string  `json:"uploader,omitempty"`
	Site      string  `json:"site"`
	Duration  float64 `json:"duration,omitempty"`
	Heights   []int   `json:"heights,omitempty" jsonschema:"available video heights, highest first"`
	Playlist  bool    `json:"playlist"`
	Entries   []Entry `json:"entries,omitempty" jsonschema:"the playlist's items when playlist is true"`
}

type Entry struct {
	URL       string  `json:"url"`
	Title     string  `json:"title"`
	Duration  float64 `json:"duration,omitempty"`
	Thumbnail string  `json:"thumbnail,omitempty"`
}

type thumb struct {
	URL string `json:"url"`
}

// Probe reads a link's metadata without downloading it. Playlists come back
// flat (titles and links only), which keeps a 500-video playlist at ~2 s.
func (c Config) Probe(ctx context.Context, link string) (*Info, error) {
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, c.YtDlp, append(c.baseArgs(), "-J", "--flat-playlist", "--", link)...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, ytError(err, stderr.String())
	}
	var raw struct {
		Type         string  `json:"_type"`
		ID           string  `json:"id"`
		Title        string  `json:"title"`
		Thumbnail    string  `json:"thumbnail"`
		Thumbnails   []thumb `json:"thumbnails"`
		Uploader     string  `json:"uploader"`
		Channel      string  `json:"channel"`
		ExtractorKey string  `json:"extractor_key"`
		WebpageURL   string  `json:"webpage_url"`
		Duration     float64 `json:"duration"`
		Formats      []struct {
			Height int    `json:"height"`
			Vcodec string `json:"vcodec"`
		} `json:"formats"`
		Entries []struct {
			URL        string  `json:"url"`
			WebpageURL string  `json:"webpage_url"`
			Title      string  `json:"title"`
			Duration   float64 `json:"duration"`
			Thumbnails []thumb `json:"thumbnails"`
		} `json:"entries"`
	}
	if err := json.Unmarshal(out, &raw); err != nil {
		return nil, errors.New("yt-dlp returned unreadable metadata")
	}
	info := &Info{
		URL: firstNonEmpty(raw.WebpageURL, link), ID: raw.ID, Title: firstNonEmpty(raw.Title, raw.ID),
		Thumbnail: firstNonEmpty(raw.Thumbnail, lastThumb(raw.Thumbnails)), Uploader: firstNonEmpty(raw.Uploader, raw.Channel),
		Site: raw.ExtractorKey, Duration: raw.Duration, Playlist: raw.Type == "playlist",
	}
	for _, f := range raw.Formats {
		if f.Height > 0 && f.Vcodec != "none" && !slices.Contains(info.Heights, f.Height) {
			info.Heights = append(info.Heights, f.Height)
		}
	}
	slices.SortFunc(info.Heights, func(a, b int) int { return b - a })
	for _, e := range raw.Entries {
		if u := firstNonEmpty(e.WebpageURL, e.URL); strings.HasPrefix(u, "http") {
			info.Entries = append(info.Entries, Entry{URL: u, Title: e.Title, Duration: e.Duration, Thumbnail: lastThumb(e.Thumbnails)})
		}
	}
	return info, nil
}

// runArgs makes yt-dlp report in lines we can parse (see runState.feed):
//
//	LDMETA {"title": …, "format_id": "137+140", …}   once, after format selection
//	LDP <status> <bytes> <total> <estimate> <speed> <eta>   progress, ~3 per second
//	LDFILE /abs/path/to/file.mp4   once, after the final move
func runArgs(home, temp string) []string {
	return []string{
		"--newline", "--progress", "--progress-delta", "0.3", "--no-simulate",
		"--concurrent-fragments", "4", // parallel chunks for DASH/HLS streams
		"--progress-template", "download:LDP %(progress.status)s %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s %(progress.speed)s %(progress.eta)s",
		"--print", "video:LDMETA %(.{id,title,thumbnail,extractor_key,duration,format_id})j",
		"--print", "after_move:LDFILE %(filepath)s",
		"-P", "home:" + home, "-P", "temp:" + temp,
		"-o", "%(title).180B [%(id)s].%(ext)s",
	}
}

// runState turns yt-dlp's output lines into job fields. A "137+140" download
// is two streams back to back, so progress is (finished streams + current
// fraction) / streams, which keeps the bar moving forward only.
type runState struct {
	parts, finished int
	doneBytes       int64
}

func (s *runState) feed(line string, j *Job) {
	tag, rest, _ := strings.Cut(line, " ")
	switch tag {
	case "LDMETA":
		var m struct {
			Title        string  `json:"title"`
			Thumbnail    string  `json:"thumbnail"`
			ExtractorKey string  `json:"extractor_key"`
			FormatID     string  `json:"format_id"`
			Duration     float64 `json:"duration"`
		}
		if json.Unmarshal([]byte(rest), &m) == nil {
			j.Title, j.Thumbnail, j.Site = firstNonEmpty(j.Title, m.Title), firstNonEmpty(j.Thumbnail, m.Thumbnail), firstNonEmpty(j.Site, m.ExtractorKey)
			j.Duration = m.Duration
			s.parts = strings.Count(m.FormatID, "+") + 1
		}
	case "LDP":
		f := strings.Fields(rest)
		if len(f) < 6 {
			return
		}
		parts := max(s.parts, s.finished+1)
		dl, total := num(f[1]), num(f[2])
		if total <= 0 {
			total = num(f[3])
		}
		j.Speed, j.ETA = num(f[4]), num(f[5])
		j.Downloaded, j.Total = s.doneBytes+int64(dl), s.doneBytes+int64(max(total, dl))
		if f[0] == "finished" {
			s.finished++
			s.doneBytes += int64(dl)
			j.Progress = min(float64(s.finished)/float64(parts), 1)
			if s.finished >= parts {
				j.Status, j.Speed, j.ETA = StatusProcessing, 0, 0
			}
			return
		}
		frac := 0.0
		if total > 0 {
			frac = min(dl/total, 1)
		}
		j.Progress = min((float64(s.finished)+frac)/float64(parts), 0.99)
	case "LDFILE":
		j.Path = rest
	}
}

// num parses yt-dlp's numbers; "NA" (unknown) becomes 0.
func num(s string) float64 {
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return v
}

// ytError turns a failed yt-dlp run into one readable sentence.
func ytError(err error, stderr string) error {
	if errors.Is(err, exec.ErrNotFound) {
		return errors.New("yt-dlp is not installed: run `brew install yt-dlp` (or see the README)")
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return errors.New("the site took too long to answer")
	}
	lines := strings.Split(strings.TrimSpace(stderr), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		if msg, ok := strings.CutPrefix(lines[i], "ERROR: "); ok {
			// drop the "[youtube] abc123: " extractor prefix
			if strings.HasPrefix(msg, "[") {
				if _, after, ok := strings.Cut(msg, ": "); ok {
					msg = after
				}
			}
			return errors.New(friendly(msg, stderr))
		}
	}
	if s := strings.TrimSpace(lines[len(lines)-1]); s != "" {
		return errors.New(s)
	}
	return err
}

// friendly rewrites the yt-dlp errors people actually hit into what to do.
func friendly(msg, stderr string) string {
	switch {
	case strings.Contains(msg, "unable to obtain file audio codec"):
		return "This video has no audio track."
	case strings.Contains(msg, "Unsupported URL"):
		return "This site or page isn't supported (no video found at that link)."
	case strings.Contains(msg, "confirm you") && strings.Contains(msg, "not a bot"):
		return msg + " Set LD_COOKIES_FROM_BROWSER=chrome (or your browser) to use your YouTube login."
	case strings.Contains(msg, "login required") || strings.Contains(msg, "rate-limit reached"):
		return msg + ". Set LD_COOKIES_FROM_BROWSER to use your browser's login."
	case strings.Contains(stderr, "[TikTok]") && (strings.Contains(msg, "timed out") || strings.Contains(msg, "Connection")):
		return msg + " TikTok is blocked in some countries: set LD_PROXY to a proxy or VPN."
	}
	return msg
}

func firstNonEmpty(v ...string) string {
	for _, s := range v {
		if s != "" {
			return s
		}
	}
	return ""
}

func lastThumb(t []thumb) string {
	if len(t) == 0 {
		return ""
	}
	return t[len(t)-1].URL
}
