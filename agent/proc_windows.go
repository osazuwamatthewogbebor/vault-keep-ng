//go:build windows

package main

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const (
	createNoWindow  = 0x08000000
	detachedProcess = 0x00000008
)

func hideWindow(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow,
	}
}

func startBackground(exe string) error {
	runTask := exec.Command("schtasks", "/Run", "/TN", "VaultKeep")
	hideWindow(runTask)
	if runTask.Run() == nil {
		return nil
	}
	c := exec.Command(exe, "run")
	c.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow | detachedProcess,
	}
	return c.Start()
}

func restartAgent(exe string) {
	if exe != "" {
		c := exec.Command(exe, "run")
		c.SysProcAttr = &syscall.SysProcAttr{
			HideWindow:    true,
			CreationFlags: createNoWindow | detachedProcess,
		}
		_ = c.Start()
	}
	os.Exit(0)
}

func pickerFile() string {
	return filepath.Join(dir(), "picked.json")
}

// Register an interactive Scheduled Task under the desktop user's session so
// clicking Browse in the web dashboard can open Windows Explorer from Session 0.
func registerInteractivePicker(exe string) {
	user := os.Getenv("USERNAME")
	if domain := os.Getenv("USERDOMAIN"); domain != "" && user != "" {
		user = domain + `\` + user
	}
	if user == "" {
		return
	}
	ps := `$a = New-ScheduledTaskAction -Execute '` + strings.ReplaceAll(exe, `'`, `''`) + `' -Argument 'pick'; ` +
		`$p = New-ScheduledTaskPrincipal -UserId '` + strings.ReplaceAll(user, `'`, `''`) + `' -LogonType Interactive -RunLevel Highest; ` +
		`$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5); ` +
		`Register-ScheduledTask -TaskName 'VaultKeepPicker' -Action $a -Principal $p -Settings $s -Force | Out-Null`
	c := exec.Command("powershell", "-NoProfile", "-Command", ps)
	hideWindow(c)
	_ = c.Run()
}

// Open native Windows Explorer FolderBrowserDialog brought to the front.
func showNativeFolderDialog(title string) (string, bool, error) {
	if title == "" {
		title = "Choose the folder VaultKeep should protect"
	}
	safeTitle := strings.ReplaceAll(title, `'`, `''`)
	ps := `Add-Type -AssemblyName System.Windows.Forms; ` +
		`$f = New-Object System.Windows.Forms.Form; ` +
		`$f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point(-32000, -32000); ` +
		`$d = New-Object System.Windows.Forms.FolderBrowserDialog; ` +
		`$d.Description = '` + safeTitle + `'; ` +
		`$d.UseDescriptionForTitle = $true; ` +
		`$d.ShowNewFolderButton = $true; ` +
		`$res = $d.ShowDialog($f); ` +
		`$f.Dispose(); ` +
		`if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::OutputEncoding = [Text.Encoding]::UTF8; Write-Output $d.SelectedPath }`
	out, err := exec.Command("powershell", "-NoProfile", "-STA", "-Command", ps).Output()
	if err != nil {
		return "", false, err
	}
	chosen := strings.TrimSpace(string(out))
	if chosen == "" {
		return "", true, nil
	}
	return chosen, false, nil
}

func runInteractivePickerAndSave() error {
	title, _ := os.ReadFile(filepath.Join(dir(), "pick-title.txt"))
	chosen, cancelled, err := showNativeFolderDialog(strings.TrimSpace(string(title)))
	payload, _ := json.Marshal(map[string]any{
		"path":      chosen,
		"cancelled": cancelled,
		"error":     func() string { if err != nil { return err.Error() }; return "" }(),
	})
	return os.WriteFile(pickerFile(), payload, 0o666)
}

func pickFolderViaOS(title string) (string, bool, error) {
	_ = os.Remove(pickerFile())
	_ = os.WriteFile(filepath.Join(dir(), "pick-title.txt"), []byte(title), 0o644)

	runTask := exec.Command("schtasks", "/Run", "/TN", "VaultKeepPicker")
	hideWindow(runTask)
	if runTask.Run() == nil {
		deadline := time.Now().Add(55 * time.Second)
		for time.Now().Before(deadline) {
			if b, err := os.ReadFile(pickerFile()); err == nil {
				_ = os.Remove(pickerFile())
				var res struct {
					Path      string `json:"path"`
					Cancelled bool   `json:"cancelled"`
					Error     string `json:"error"`
				}
				if json.Unmarshal(b, &res) == nil {
					if res.Error != "" {
						return "", false, errors.New(res.Error)
					}
					return res.Path, res.Cancelled, nil
				}
			}
			time.Sleep(400 * time.Millisecond)
		}
		return "", false, errors.New("Folder selection timed out. Make sure you are signed into Windows desktop and reinstall the latest agent if needed.")
	}

	// Fallback if running in an interactive session directly (not Session 0)
	return showNativeFolderDialog(title)
}
