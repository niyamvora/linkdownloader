package server

import (
	"fmt"
	"net/url"
	"slices"
	"strings"
)

// Options is how one link gets downloaded. The web UI, the REST API and the
// MCP tools all send this same shape.
type Options struct {
	Mode      string `json:"mode,omitempty" jsonschema:"video (default) or audio"`
	Quality   string `json:"quality,omitempty" jsonschema:"video: highest resolution to allow: best (default), 4320 (8K), 2160 (4K), 1440, 1080, 720, 480, 360, 240, 144"`
	Container string `json:"container,omitempty" jsonschema:"video: file type: mp4 (default), mkv, webm"`
	Audio     string `json:"audio,omitempty" jsonschema:"audio: file type: mp3 (default), m4a, opus, wav, flac, or best (the original stream, no re-encode)"`
	Bitrate   string `json:"bitrate,omitempty" jsonschema:"audio: kbps for mp3/m4a/opus: 320 (default), 256, 192, 128, 96"`
	Embed     *bool  `json:"embed,omitempty" jsonschema:"embed title, artist, cover art and chapters into the file (default true)"`
}

var (
	modes      = []string{"video", "audio"}
	qualities  = []string{"best", "4320", "2160", "1440", "1080", "720", "480", "360", "240", "144"}
	containers = []string{"mp4", "mkv", "webm"}
	audios     = []string{"mp3", "m4a", "opus", "wav", "flac", "best"}
	bitrates   = []string{"320", "256", "192", "128", "96"}
)

// Normalize fills in defaults and rejects anything outside the allowlists, so
// nothing a client sends reaches yt-dlp's command line unchecked.
func (o *Options) Normalize() error {
	def := func(p *string, v string) {
		*p = strings.ToLower(strings.TrimSpace(*p))
		if *p == "" {
			*p = v
		}
	}
	def(&o.Mode, "video")
	def(&o.Quality, "best")
	def(&o.Container, "mp4")
	def(&o.Audio, "mp3")
	def(&o.Bitrate, "320")
	o.Quality = strings.TrimSuffix(o.Quality, "p")
	switch o.Quality {
	case "8k":
		o.Quality = "4320"
	case "4k":
		o.Quality = "2160"
	case "2k":
		o.Quality = "1440"
	}
	o.Bitrate = strings.TrimSuffix(o.Bitrate, "k")
	if o.Embed == nil {
		t := true
		o.Embed = &t
	}
	for _, c := range []struct {
		name, v string
		ok      []string
	}{{"mode", o.Mode, modes}, {"quality", o.Quality, qualities}, {"container", o.Container, containers}, {"audio", o.Audio, audios}, {"bitrate", o.Bitrate, bitrates}} {
		if !slices.Contains(c.ok, c.v) {
			return fmt.Errorf("%s %q is not one of %s", c.name, c.v, strings.Join(c.ok, ", "))
		}
	}
	return nil
}

// Args turns normalized options into yt-dlp format/post-processing flags.
func (o Options) Args() []string {
	embed := o.Embed == nil || *o.Embed
	if o.Mode == "audio" {
		a := []string{"-f", "ba/b", "-x", "--audio-format", o.Audio}
		if slices.Contains([]string{"mp3", "m4a", "opus"}, o.Audio) {
			a = append(a, "--audio-quality", o.Bitrate+"K")
		}
		if embed {
			a = append(a, "--embed-metadata")
			if o.Audio != "wav" { // wav has no cover-art tag
				a = append(a, "--embed-thumbnail")
			}
		}
		return a
	}
	// -S sorts by resolution first (capped at the chosen height), then prefers
	// formats that fit the container natively so merging needs no re-encode.
	sort := "res"
	if o.Quality != "best" {
		sort = "res:" + o.Quality
	}
	switch o.Container {
	case "mp4":
		sort += ",ext:mp4:m4a"
	case "webm":
		sort += ",ext:webm:webm"
	}
	a := []string{"-f", "bv*+ba/b", "-S", sort, "--merge-output-format", o.Container + "/mkv"}
	if embed {
		a = append(a, "--embed-metadata", "--embed-chapters")
		if o.Container != "webm" { // webm has no cover-art tag
			a = append(a, "--embed-thumbnail")
		}
	}
	return a
}

// Label is a short human description, e.g. "4K MP4" or "MP3 320k".
func (o Options) Label() string {
	if o.Mode == "audio" {
		if slices.Contains([]string{"mp3", "m4a", "opus"}, o.Audio) {
			return strings.ToUpper(o.Audio) + " " + o.Bitrate + "k"
		}
		return strings.ToUpper(o.Audio)
	}
	q := map[string]string{"best": "Best", "4320": "8K", "2160": "4K", "1440": "1440p"}[o.Quality]
	if q == "" {
		q = o.Quality + "p"
	}
	return q + " " + strings.ToUpper(o.Container)
}

// CleanURL accepts what people paste ("youtu.be/x", " https://… ") and returns
// an absolute http(s) URL, or an error. URLs are always passed after "--", so a
// value starting with "-" can never be read as a yt-dlp flag.
func CleanURL(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s != "" && !strings.Contains(s, "://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || !strings.Contains(u.Host, ".") {
		return "", fmt.Errorf("%q is not a link", strings.TrimSpace(s))
	}
	return u.String(), nil
}
