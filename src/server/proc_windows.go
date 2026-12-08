package server

import "os/exec"

// ponytail: on Windows canceling kills yt-dlp only; a running ffmpeg child can
// outlive it. Use a job object (golang.org/x/sys/windows) if that bites.
func killGroupOnCancel(cmd *exec.Cmd) {}
