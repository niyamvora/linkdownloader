//go:build !windows

package server

import (
	"os/exec"
	"syscall"
)

// killGroupOnCancel runs yt-dlp in its own process group so canceling kills
// the ffmpeg it spawned too, not just yt-dlp.
func killGroupOnCancel(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
}
