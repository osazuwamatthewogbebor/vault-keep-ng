//go:build !windows

package main

import (
	"errors"
	"os"
	"os/exec"
	"runtime"
	"strings"
)

func hideWindow(c *exec.Cmd) {}

func registerInteractivePicker(exe string) {}

func runInteractivePickerAndSave() error {
	return nil
}

func startBackground(exe string) error {
	if runtime.GOOS == "darwin" {
		if exec.Command("launchctl", "kickstart", "-k", "system/ng.vaultkeep").Run() == nil {
			return nil
		}
		if exec.Command("launchctl", "start", "ng.vaultkeep").Run() == nil {
			return nil
		}
	} else {
		if exec.Command("systemctl", "restart", "vaultkeep").Run() == nil {
			return nil
		}
	}
	c := exec.Command(exe, "run")
	return c.Start()
}

func restartAgent(exe string) {
	if runtime.GOOS == "darwin" {
		_ = exec.Command("launchctl", "kickstart", "-k", "system/ng.vaultkeep").Start()
		os.Exit(0)
	}
	if exec.Command("systemctl", "restart", "vaultkeep").Start() == nil {
		os.Exit(0)
	}
	if exe != "" {
		_ = exec.Command(exe, "run").Start()
	}
	os.Exit(0)
}

func pickFolderViaOS(title string) (string, bool, error) {
	if title == "" {
		title = "Choose folder for VaultKeep"
	}
	if runtime.GOOS == "darwin" {
		script := `POSIX path of (choose folder with prompt "` + strings.ReplaceAll(title, `"`, `'`) + `")`
		out, err := exec.Command("osascript", "-e", script).CombinedOutput()
		if err != nil {
			if strings.Contains(string(out), "-128") {
				return "", true, nil
			}
			return "", false, errors.New("Could not open Finder folder picker: " + strings.TrimSpace(string(out)))
		}
		return strings.TrimSpace(string(out)), false, nil
	}

	if _, err := exec.LookPath("zenity"); err == nil {
		out, err := exec.Command("zenity", "--file-selection", "--directory", "--title="+title).Output()
		if err != nil {
			return "", true, nil
		}
		return strings.TrimSpace(string(out)), false, nil
	}
	if _, err := exec.LookPath("kdialog"); err == nil {
		out, err := exec.Command("kdialog", "--getexistingdirectory", ".", "--title", title).Output()
		if err != nil {
			return "", true, nil
		}
		return strings.TrimSpace(string(out)), false, nil
	}
	return "", false, errors.New("No desktop file picker (zenity or kdialog) found on this machine. Enter the folder path manually.")
}
