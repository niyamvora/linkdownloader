package server

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sync"
	"time"
)

const (
	StatusQueued      = "queued"
	StatusDownloading = "downloading"
	StatusProcessing  = "processing" // merging / converting / embedding with ffmpeg
	StatusDone        = "done"
	StatusError       = "error"
	StatusCanceled    = "canceled"
)

type Job struct {
	ID         string    `json:"id"`
	URL        string    `json:"url"`
	Options    Options   `json:"options"`
	Label      string    `json:"label"`  // "4K MP4", "MP3 320k"
	Source     string    `json:"source"` // "web" or "mcp"
	Status     string    `json:"status"`
	Title      string    `json:"title,omitempty"`
	Thumbnail  string    `json:"thumbnail,omitempty"`
	Site       string    `json:"site,omitempty"`
	Duration   float64   `json:"duration,omitempty"`
	Progress   float64   `json:"progress"`        // 0..1
	Speed      float64   `json:"speed,omitempty"` // bytes/s
	ETA        float64   `json:"eta,omitempty"`   // seconds
	Downloaded int64     `json:"downloaded,omitempty"`
	Total      int64     `json:"total,omitempty"`
	Path       string    `json:"path,omitempty"` // absolute path of the saved file
	File       string    `json:"file,omitempty"`
	Size       int64     `json:"size,omitempty"`
	Error      string    `json:"error,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`

	cancel context.CancelFunc
	done   chan struct{}
}

func (j *Job) finished() bool {
	return j.Status == StatusDone || j.Status == StatusError || j.Status == StatusCanceled
}

// Manager owns every job. ponytail: jobs live in memory, so a restart forgets
// the list (the files stay on disk); persist to a JSON file if that matters.
type Manager struct {
	cfg   Config
	mu    sync.Mutex
	jobs  map[string]*Job
	order []string
	slots chan struct{} // one token per running yt-dlp
	subs  map[chan struct{}]struct{}
}

func newManager(cfg Config) *Manager {
	return &Manager{cfg: cfg, jobs: map[string]*Job{}, slots: make(chan struct{}, cfg.Concurrency), subs: map[chan struct{}]struct{}{}}
}

// Add validates a link and its options and queues the download.
func (m *Manager) Add(link string, o Options, source string) (Job, error) {
	link, err := CleanURL(link)
	if err != nil {
		return Job{}, err
	}
	if err := o.Normalize(); err != nil {
		return Job{}, err
	}
	b := make([]byte, 6)
	rand.Read(b)
	j := &Job{ID: hex.EncodeToString(b), URL: link, Options: o, Label: o.Label(), Source: source, CreatedAt: time.Now()}
	m.mu.Lock()
	m.jobs[j.ID] = j
	m.order = append(m.order, j.ID)
	m.mu.Unlock()
	return m.start(j), nil
}

func (m *Manager) start(j *Job) Job {
	ctx, cancel := context.WithCancel(context.Background())
	m.mu.Lock()
	*j = Job{ID: j.ID, URL: j.URL, Options: j.Options, Label: j.Label, Source: j.Source, CreatedAt: j.CreatedAt,
		Title: j.Title, Thumbnail: j.Thumbnail, Site: j.Site, Duration: j.Duration,
		Status: StatusQueued, cancel: cancel, done: make(chan struct{})}
	snap := *j
	m.mu.Unlock()
	m.notify()
	go m.run(ctx, j, snap.done)
	return snap
}

func (m *Manager) run(ctx context.Context, j *Job, done chan struct{}) {
	defer close(done)
	select {
	case m.slots <- struct{}{}:
		defer func() { <-m.slots }()
	case <-ctx.Done():
		m.update(j, func(j *Job) { j.Status = StatusCanceled })
		return
	}
	m.update(j, func(j *Job) { j.Status = StatusDownloading })

	temp := filepath.Join(m.cfg.DownloadDir, ".partial", j.ID) // .part files; removed whatever happens
	defer os.Remove(filepath.Dir(temp))                        // fails (fine) while other jobs still use it
	defer os.RemoveAll(temp)
	args := slices.Concat(m.cfg.baseArgs(), runArgs(m.cfg.DownloadDir, temp), j.Options.Args(), []string{"--", j.URL})
	cmd := exec.CommandContext(ctx, m.cfg.YtDlp, args...)
	killGroupOnCancel(cmd)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		m.update(j, func(j *Job) { j.Status, j.Error = StatusError, ytError(err, "").Error() })
		return
	}
	var st runState
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		m.update(j, func(j *Job) { st.feed(line, j) })
	}
	io.Copy(io.Discard, stdout) // a line over 1 MiB stops the scanner; keep yt-dlp from blocking on a full pipe
	err = cmd.Wait()

	m.update(j, func(j *Job) {
		switch {
		case ctx.Err() != nil:
			j.Status, j.Speed, j.ETA = StatusCanceled, 0, 0
		case err != nil:
			j.Status, j.Error = StatusError, ytError(err, stderr.String()).Error()
		case j.Path == "":
			j.Status, j.Error = StatusError, "yt-dlp finished without saving a file"
		default:
			j.Status, j.Progress, j.Speed, j.ETA = StatusDone, 1, 0, 0
			j.File = filepath.Base(j.Path)
			if fi, err := os.Stat(j.Path); err == nil {
				j.Size = fi.Size()
			}
		}
	})
}

func (m *Manager) update(j *Job, fn func(*Job)) {
	m.mu.Lock()
	fn(j)
	m.mu.Unlock()
	m.notify()
}

// List returns copies of every job, oldest first.
func (m *Manager) List() []Job {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Job, 0, len(m.order))
	for _, id := range m.order {
		out = append(out, *m.jobs[id])
	}
	return out
}

func (m *Manager) Get(id string) (Job, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if j, ok := m.jobs[id]; ok {
		return *j, true
	}
	return Job{}, false
}

var errNoJob = errors.New("no such download")

func (m *Manager) Cancel(id string) error {
	j, ok := m.Get(id)
	if !ok {
		return errNoJob
	}
	j.cancel()
	return nil
}

func (m *Manager) Retry(id string) (Job, error) {
	m.mu.Lock()
	j, ok := m.jobs[id]
	busy := ok && !j.finished()
	m.mu.Unlock()
	if !ok {
		return Job{}, errNoJob
	}
	if busy {
		return Job{}, errors.New("that download is still running")
	}
	return m.start(j), nil
}

// Remove drops a job from the list (canceling it first), and with deleteFile
// also deletes what it saved.
func (m *Manager) Remove(id string, deleteFile bool) error {
	j, ok := m.Get(id)
	if !ok {
		return errNoJob
	}
	j.cancel()
	<-j.done // the process is gone before we touch its files
	m.mu.Lock()
	delete(m.jobs, id)
	m.order = slices.DeleteFunc(m.order, func(s string) bool { return s == id })
	m.mu.Unlock()
	m.notify()
	if deleteFile && j.Path != "" {
		return os.Remove(j.Path)
	}
	return nil
}

// ClearFinished removes finished jobs from the list; their files stay.
func (m *Manager) ClearFinished() {
	m.mu.Lock()
	m.order = slices.DeleteFunc(m.order, func(id string) bool {
		if m.jobs[id].finished() {
			delete(m.jobs, id)
			return true
		}
		return false
	})
	m.mu.Unlock()
	m.notify()
}

// Subscribe returns a channel that gets a signal (coalesced) after any change.
func (m *Manager) Subscribe() (<-chan struct{}, func()) {
	ch := make(chan struct{}, 1)
	m.mu.Lock()
	m.subs[ch] = struct{}{}
	m.mu.Unlock()
	return ch, func() {
		m.mu.Lock()
		delete(m.subs, ch)
		m.mu.Unlock()
	}
}

func (m *Manager) notify() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for ch := range m.subs {
		select {
		case ch <- struct{}{}:
		default: // already signalled; the next read sends the latest state anyway
		}
	}
}
