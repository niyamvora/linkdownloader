package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"
)

// Handler serves every /api/* route. It is built once per process, so the
// job queue is shared by the web UI and the MCP endpoint.
var Handler = sync.OnceValue(func() http.Handler {
	cfg := loadConfig()
	a := &api{cfg: cfg, m: newManager(cfg)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", a.health)
	mux.HandleFunc("GET /api/info", a.info)
	mux.HandleFunc("GET /api/events", a.events)
	mux.HandleFunc("GET /api/jobs", a.list)
	mux.HandleFunc("POST /api/jobs", a.create)
	mux.HandleFunc("DELETE /api/jobs", a.clear)
	mux.HandleFunc("DELETE /api/jobs/{id}", a.remove)
	mux.HandleFunc("POST /api/jobs/{id}/cancel", a.cancel)
	mux.HandleFunc("POST /api/jobs/{id}/retry", a.retry)
	mux.HandleFunc("POST /api/jobs/{id}/reveal", a.reveal)
	mux.HandleFunc("GET /api/jobs/{id}/file", a.file)
	mux.HandleFunc("POST /api/folder", a.folder)
	mux.Handle("/api/mcp", newMCP(cfg, a.m))
	// CrossOriginProtection stops other websites from POSTing here from your
	// browser; guard stops DNS-rebinding (evil.com resolving to 127.0.0.1).
	return a.guard(http.NewCrossOriginProtection().Handler(mux))
})

type api struct {
	cfg Config
	m   *Manager
}

func (a *api) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.hostAllowed(r.Host) {
			writeErr(w, http.StatusForbidden, fmt.Errorf("host %q is not allowed: add it to LD_ALLOWED_HOSTS", r.Host))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *api) hostAllowed(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	host = strings.ToLower(strings.Trim(host, "[]"))
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return true
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		return true
	}
	return slices.Contains(a.cfg.AllowedHosts, "*") || slices.Contains(a.cfg.AllowedHosts, host) || slices.Contains(a.cfg.AllowedHosts, strings.ToLower(hostport))
}

func (a *api) health(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"version": Version, "downloadDir": a.cfg.DownloadDir, "concurrency": a.cfg.Concurrency,
		"proxy": a.cfg.Proxy != "", "cookies": a.cfg.CookiesFromBrowser != "" || a.cfg.CookiesFile != "", "deno": a.cfg.hasDeno}
	if v, err := exec.CommandContext(r.Context(), a.cfg.YtDlp, "--version").Output(); err == nil {
		out["ytdlp"] = strings.TrimSpace(string(v))
	}
	_, err := exec.LookPath("ffmpeg")
	out["ffmpeg"] = err == nil
	writeJSON(w, http.StatusOK, out)
}

func (a *api) info(w http.ResponseWriter, r *http.Request) {
	link, err := CleanURL(r.URL.Query().Get("url"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	info, err := a.cfg.Probe(r.Context(), link)
	if err != nil {
		writeErr(w, http.StatusUnprocessableEntity, err)
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (a *api) list(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, a.m.List())
}

func (a *api) create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URLs    []string `json:"urls"`
		Options Options  `json:"options"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || len(in.URLs) == 0 {
		writeErr(w, http.StatusBadRequest, errors.New(`send {"urls": ["…"], "options": {…}}`))
		return
	}
	jobs, errs := []Job{}, []string{}
	for _, u := range in.URLs {
		j, err := a.m.Add(u, in.Options, "web")
		if err != nil {
			errs = append(errs, err.Error())
			continue
		}
		jobs = append(jobs, j)
	}
	status := http.StatusCreated
	if len(jobs) == 0 {
		status = http.StatusBadRequest
	}
	writeJSON(w, status, map[string]any{"jobs": jobs, "errors": errs})
}

func (a *api) clear(w http.ResponseWriter, r *http.Request) {
	a.m.ClearFinished()
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) remove(w http.ResponseWriter, r *http.Request) {
	a.reply(w, nil, a.m.Remove(r.PathValue("id"), r.URL.Query().Get("deleteFile") == "1"))
}

func (a *api) cancel(w http.ResponseWriter, r *http.Request) {
	a.reply(w, nil, a.m.Cancel(r.PathValue("id")))
}

func (a *api) retry(w http.ResponseWriter, r *http.Request) {
	j, err := a.m.Retry(r.PathValue("id"))
	a.reply(w, j, err)
}

func (a *api) reveal(w http.ResponseWriter, r *http.Request) {
	j, ok := a.m.Get(r.PathValue("id"))
	if !ok || j.Path == "" {
		writeErr(w, http.StatusNotFound, errors.New("that file is not saved yet"))
		return
	}
	a.reply(w, nil, openInFileManager(j.Path, true))
}

func (a *api) folder(w http.ResponseWriter, r *http.Request) {
	if err := os.MkdirAll(a.cfg.DownloadDir, 0o755); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	a.reply(w, nil, openInFileManager(a.cfg.DownloadDir, false))
}

// file streams a finished download to the browser (Range requests included).
// It only ever serves the path yt-dlp reported for that job.
func (a *api) file(w http.ResponseWriter, r *http.Request) {
	j, ok := a.m.Get(r.PathValue("id"))
	if !ok || j.Status != StatusDone {
		writeErr(w, http.StatusNotFound, errors.New("that file is not ready"))
		return
	}
	f, err := os.Open(j.Path)
	if err != nil {
		writeErr(w, http.StatusGone, errors.New("the file was moved or deleted"))
		return
	}
	defer f.Close()
	fi, _ := f.Stat()
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": j.File}))
	http.ServeContent(w, r, j.File, fi.ModTime(), f)
}

// events is a Server-Sent Events stream of the whole job list: sent once on
// connect, then after every change, at most 5 times a second.
func (a *api) events(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, http.StatusInternalServerError, errors.New("streaming unsupported"))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("X-Accel-Buffering", "no")
	changed, unsubscribe := a.m.Subscribe()
	defer unsubscribe()
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	send := func() bool {
		b, _ := json.Marshal(a.m.List())
		_, err := fmt.Fprintf(w, "event: jobs\ndata: %s\n\n", b)
		flusher.Flush()
		return err == nil
	}
	if !send() {
		return
	}
	for {
		select {
		case <-r.Context().Done():
			return
		case <-ping.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		case <-changed:
			select { // coalesce a burst of progress lines into one message
			case <-r.Context().Done():
				return
			case <-time.After(200 * time.Millisecond):
			}
			if !send() {
				return
			}
		}
	}
}

func (a *api) reply(w http.ResponseWriter, v any, err error) {
	switch {
	case errors.Is(err, errNoJob):
		writeErr(w, http.StatusNotFound, err)
	case err != nil:
		writeErr(w, http.StatusConflict, err)
	case v == nil:
		w.WriteHeader(http.StatusNoContent)
	default:
		writeJSON(w, http.StatusOK, v)
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, map[string]string{"error": err.Error()})
}

// openInFileManager opens a folder, or with reveal selects a file in it.
// Only useful when LinkDownloader runs on the machine you are sitting at.
func openInFileManager(path string, reveal bool) error {
	switch runtime.GOOS {
	case "darwin":
		if reveal {
			return exec.Command("open", "-R", path).Run()
		}
		return exec.Command("open", path).Run()
	case "windows":
		if reveal {
			return exec.Command("explorer", "/select,", path).Start()
		}
		return exec.Command("explorer", path).Start()
	default:
		if reveal {
			path = filepath.Dir(path)
		}
		return exec.Command("xdg-open", path).Start()
	}
}
