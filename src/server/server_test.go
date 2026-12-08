package server

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestOptions(t *testing.T) {
	o := Options{Quality: "4K"}
	if err := o.Normalize(); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(o.Args(), " "); got != "-f bv*+ba/b -S res:2160,ext:mp4:m4a --merge-output-format mp4/mkv --embed-metadata --embed-chapters --embed-thumbnail" {
		t.Errorf("4K mp4 args: %s", got)
	}
	if o.Label() != "4K MP4" {
		t.Errorf("label %q", o.Label())
	}

	no := false
	a := Options{Mode: "audio", Audio: "wav", Embed: &no}
	a.Normalize()
	if got := strings.Join(a.Args(), " "); got != "-f ba/b -x --audio-format wav" {
		t.Errorf("wav args: %s", got)
	}
	m := Options{Mode: "audio", Bitrate: "192k"}
	m.Normalize()
	if args := m.Args(); !slices.Contains(args, "192K") || !slices.Contains(args, "--embed-thumbnail") {
		t.Errorf("mp3 args: %v", m.Args())
	}

	for _, bad := range []Options{{Mode: "gif"}, {Quality: "999"}, {Container: "avi"}, {Audio: "--exec"}, {Bitrate: "1000"}} {
		if bad.Normalize() == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
}

func TestCleanURL(t *testing.T) {
	for in, want := range map[string]string{
		" youtu.be/jNQXAC9IVRw ":                      "https://youtu.be/jNQXAC9IVRw",
		"https://www.instagram.com/reel/Chunk8-jurw/": "https://www.instagram.com/reel/Chunk8-jurw/",
	} {
		if got, err := CleanURL(in); err != nil || got != want {
			t.Errorf("CleanURL(%q) = %q, %v", in, got, err)
		}
	}
	for _, bad := range []string{"", "--exec=rm", "file:///etc/passwd", "hello", "ftp://x.com/a"} {
		if _, err := CleanURL(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

// Lines captured from a real yt-dlp 2026.12.06 run (video + audio stream).
func TestProgress(t *testing.T) {
	var s runState
	j := &Job{}
	steps := []struct {
		line string
		want float64
	}{
		{`LDMETA {"id": "jNQXAC9IVRw", "title": "Me at the zoo", "extractor_key": "Youtube", "duration": 19, "format_id": "395+140"}`, 0},
		{"LDP downloading 111889 223779 NA 316341.4 1", 111889.0 / 223779 / 2},
		{"LDP finished 223779 223779 NA 2875885.9 NA", 0.5},
		{"LDP downloading 1024 NA 309288 440058.1 0", 0.5 + 1024.0/309288/2},
		{"LDP finished 309288 309288 NA 5339259.7 NA", 1},
	}
	for _, st := range steps {
		s.feed(st.line, j)
		if d := j.Progress - st.want; d > 1e-9 || d < -1e-9 {
			t.Fatalf("after %q progress = %v, want %v", st.line, j.Progress, st.want)
		}
	}
	if j.Title != "Me at the zoo" || j.Site != "Youtube" || j.Status != StatusProcessing || j.Total != 223779+309288 {
		t.Errorf("job = %+v", j)
	}
	s.feed("LDFILE /tmp/Me at the zoo [jNQXAC9IVRw].mp4", j)
	if j.Path != "/tmp/Me at the zoo [jNQXAC9IVRw].mp4" {
		t.Errorf("path %q", j.Path)
	}
}

func TestErrors(t *testing.T) {
	err := ytError(errors.New("exit status 1"), "WARNING: x\nERROR: [Instagram] abc: Requested content is not available, rate-limit reached or login required\n")
	if err.Error() != "Requested content is not available, rate-limit reached or login required. Set LD_COOKIES_FROM_BROWSER to use your browser's login." {
		t.Errorf("got %q", err)
	}
	if err := ytError(errors.New("exit status 1"), "ERROR: Postprocessing: WARNING: unable to obtain file audio codec with ffprobe"); err.Error() != "This video has no audio track." {
		t.Errorf("got %q", err)
	}
}

func TestMCPSchemas(t *testing.T) {
	newMCP(Config{DownloadDir: "/tmp"}, newManager(Config{Concurrency: 1})) // AddTool panics on a bad schema
}
