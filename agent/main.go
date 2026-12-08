package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type Config struct{ URL, Token, Key, Cloud, AwsID, AwsKey, Folder, Local, Last string }
type Cmd struct{ Kind, Snapshot string }
type Manifest struct {
	Folder string
	Files  map[string]string
}

var cfg Config

func dir() string {
	if runtime.GOOS == "windows" {
		return filepath.Join(os.Getenv("ProgramData"), "VaultKeep")
	}
	return "/var/lib/vaultkeep"
}

func save() error {
	b, _ := json.Marshal(cfg)
	return os.WriteFile(filepath.Join(dir(), "config.json"), b, 0o600)
}

func post(path string, in, out any) error {
	b, _ := json.Marshal(in)
	req, err := http.NewRequest("POST", cfg.URL+path, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	res, err := (&http.Client{Timeout: 20 * time.Second}).Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		m, _ := io.ReadAll(res.Body)
		return errors.New(string(m))
	}
	if out != nil {
		return json.NewDecoder(res.Body).Decode(out)
	}
	return nil
}

func restic(repo string, args ...string) error {
	self, _ := os.Executable()
	if real, err := filepath.EvalSymlinks(self); err == nil {
		self = real
	}
	exe := filepath.Join(filepath.Dir(self), "restic")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	c := exec.Command(exe, append([]string{"-r", repo}, args...)...)
	c.Env = append(os.Environ(), "RESTIC_PASSWORD="+cfg.Key, "AWS_ACCESS_KEY_ID="+cfg.AwsID,
		"AWS_SECRET_ACCESS_KEY="+cfg.AwsKey, "RESTIC_CACHE_DIR="+filepath.Join(dir(), "cache"))
	if out, err := c.CombinedOutput(); err != nil {
		return fmt.Errorf("%v: %s", err, out)
	}
	return nil
}

func repos() (r []string) {
	for _, x := range []string{cfg.Local, cfg.Cloud} {
		if x != "" {
			r = append(r, x)
		}
	}
	return
}

func label(repo string) string {
	if repo == cfg.Cloud {
		return "cloud"
	}
	return "local"
}

func fileHash(p string) string {
	f, err := os.Open(p)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}

func hashes(root string) (map[string]string, error) {
	m := map[string]string{}
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() {
			return err
		}
		rel, _ := filepath.Rel(root, p)
		if m[rel] = fileHash(p); m[rel] == "" {
			return errors.New("cannot read " + p)
		}
		return nil
	})
	return m, err
}

func inside(target, p string) string {
	return filepath.Join(target, strings.Replace(p, ":", "", 1))
}

func pull(repo, snap, tmp string) (string, Manifest, error) {
	var m Manifest
	if err := restic(repo, "restore", "latest", "--tag", snap, "--target", tmp); err != nil {
		return "", m, err
	}
	b, err := os.ReadFile(inside(tmp, filepath.Join(dir(), "manifest.json")))
	if err == nil {
		err = json.Unmarshal(b, &m)
	}
	return inside(tmp, m.Folder), m, err
}

func compare(root string, m Manifest) (bad int) {
	for rel, want := range m.Files {
		if fileHash(filepath.Join(root, rel)) != want {
			bad++
		}
	}
	return
}

func copyTree(src, dst string) error {
	return filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		to := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(to, 0o755)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		return os.WriteFile(to, b, 0o644)
	})
}

func run(c Cmd) {
	start := time.Now()
	snap, files, bad, notes, ok := c.Snapshot, 0, 0, []string{}, false
	if snap == "" {
		snap = cfg.Last
	}
	switch c.Kind {
	case "backup":
		snap = fmt.Sprintf("vk-%d", time.Now().Unix())
		h, err := hashes(cfg.Folder)
		if cfg.Folder == "" || err != nil || len(h) == 0 || len(repos()) == 0 {
			notes = append(notes, fmt.Sprint("check the folder and backup destinations ", err))
			break
		}
		files, ok = len(h), true
		mf := filepath.Join(dir(), "manifest.json")
		b, _ := json.Marshal(Manifest{cfg.Folder, h})
		if err := os.WriteFile(mf, b, 0o600); err != nil {
			ok, notes = false, append(notes, err.Error())
			break
		}
		for _, r := range repos() {
			if restic(r, "cat", "config") != nil {
				restic(r, "init")
			}
			if err := restic(r, "backup", "--tag", snap, cfg.Folder, mf); err != nil {
				ok, notes = false, append(notes, label(r)+" failed: "+err.Error())
			} else {
				notes = append(notes, label(r)+" copy saved")
			}
		}
		if ok {
			cfg.Last = snap
			save()
		}
	case "verify", "restore":
		ok = len(repos()) > 0 && snap != ""
		for _, r := range repos() {
			tmp, _ := os.MkdirTemp(dir(), "tmp-")
			defer os.RemoveAll(tmp)
			src, m, err := pull(r, snap, tmp)
			if err != nil {
				notes = append(notes, label(r)+" failed: "+err.Error())
				if c.Kind == "verify" {
					ok = false
				}
				continue
			}
			files = len(m.Files)
			if c.Kind == "verify" {
				n := compare(src, m)
				if err := restic(r, "check", "--read-data-subset=5%"); err != nil {
					ok, notes = false, append(notes, label(r)+" storage check failed")
				}
				bad += n
				notes = append(notes, fmt.Sprintf("%s: %d of %d match", label(r), files-n, files))
				continue
			}
			dst := m.Folder
			if _, err := os.Stat(dst); err == nil {
				dst += "_Restored_" + time.Now().Format("150405")
			}
			if err := copyTree(src, dst); err != nil {
				ok, notes = false, append(notes, err.Error())
			} else {
				bad = compare(dst, m)
				notes = append(notes, fmt.Sprintf("restored from %s to %s: %d of %d verified", label(r), dst, files-bad, files))
			}
			break
		}
		if files == 0 || bad > 0 {
			ok = false
		}
	}
	err := post("/api/agent/report", map[string]any{"kind": c.Kind, "ok": ok, "snapshot": snap,
		"ms": time.Since(start).Milliseconds(), "detail": strings.Join(notes, "; ")}, nil)
	if err != nil {
		fmt.Println("report failed:", err)
	}
}

func serve() {
	b, err := os.ReadFile(filepath.Join(dir(), "config.json"))
	if err != nil || json.Unmarshal(b, &cfg) != nil {
		fmt.Println("not enrolled")
		os.Exit(1)
	}
	last := time.Now()
	var checked time.Time
	for ; ; time.Sleep(5 * time.Second) {
		if time.Since(checked) > time.Hour {
			checked = time.Now()
			update()
		}
		var r struct {
			Folder, Local string
			Cmd           *Cmd
		}
		if err := post("/api/agent/ping", map[string]any{}, &r); err != nil {
			fmt.Println(err)
			continue
		}
		cfg.Folder, cfg.Local = r.Folder, r.Local
		save()
		if r.Cmd == nil && cfg.Folder != "" && time.Since(last) > 24*time.Hour {
			r.Cmd = &Cmd{Kind: "backup"}
		}
		if r.Cmd == nil {
			continue
		}
		if r.Cmd.Kind == "backup" {
			last = time.Now()
		}
		done := make(chan bool)
		go func(c Cmd) { run(c); done <- true }(*r.Cmd)
		for busy := true; busy; {
			select {
			case <-done:
				busy = false
			case <-time.After(10 * time.Second):
				post("/api/agent/ping", map[string]any{"busy": true}, nil)
			}
		}
	}
}

func enroll(url, code string) error {
	if err := os.MkdirAll(dir(), 0o700); err != nil {
		return err
	}
	cfg.URL = url
	host, _ := os.Hostname()
	var r struct {
		Token, Cloud, AwsID, AwsKey, Last string
		Recover                           bool
	}
	if err := post("/api/agent/enroll", map[string]string{"code": code, "hostname": host, "os": runtime.GOOS}, &r); err != nil {
		return err
	}
	k := make([]byte, 24)
	if _, err := rand.Read(k); err != nil {
		return err
	}
	cfg.Token, cfg.Cloud, cfg.AwsID, cfg.AwsKey, cfg.Key = r.Token, r.Cloud, r.AwsID, r.AwsKey, hex.EncodeToString(k)
	cfg.Last = r.Last
	if r.Recover {
		fmt.Print("Type the old computer's recovery key: ")
		fmt.Scanln(&cfg.Key)
	}
	return save()
}

func install() error {
	self, _ := os.Executable()
	if exec.Command("net", "session").Run() != nil {
		return exec.Command("powershell", "-NoProfile", "-Command", "Start-Process -Verb RunAs -FilePath '"+strings.ReplaceAll(self, "'", "''")+"'").Run()
	}
	b, err := os.ReadFile(self)
	if err != nil {
		return err
	}
	var t struct{ URL, Code string }
	i := bytes.LastIndex(b, []byte("VKCFG::"))
	if i < 0 || json.Unmarshal(b[i+7:], &t) != nil {
		return errors.New("download the installer from your dashboard")
	}
	app := filepath.Join(os.Getenv("ProgramFiles"), "VaultKeep")
	exe := filepath.Join(app, "vaultkeep.exe")
	if err := os.MkdirAll(app, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(exe, b[:i], 0o755); err != nil {
		return err
	}
	res, err := http.Get(t.URL + "/bin/restic-windows-amd64.exe")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New("restic.exe is missing from the server's dist folder")
	}
	f, err := os.Create(filepath.Join(app, "restic.exe"))
	if err != nil {
		return err
	}
	_, err = io.Copy(f, res.Body)
	f.Close()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir(), 0o700); err != nil {
		return err
	}
	if err := exec.Command("icacls", dir(), "/inheritance:r", "/grant", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F").Run(); err != nil {
		return err
	}
	if err := enroll(t.URL, t.Code); err != nil {
		return err
	}
	exec.Command("powershell", "-NoProfile", "-Command", `$d='`+app+`';$p=[Environment]::GetEnvironmentVariable('Path','Machine');if($p -notlike "*$d*"){[Environment]::SetEnvironmentVariable('Path',"$p;$d",'Machine')}`).Run()
	if err := exec.Command("schtasks", "/Create", "/F", "/TN", "VaultKeep", "/SC", "ONSTART", "/RU", "SYSTEM", "/TR", `"`+exe+`" run`).Run(); err != nil {
		return err
	}
	if cfg.Last == "" {
		out, _ := exec.Command("powershell", "-NoProfile", "-STA", "-Command", "Add-Type -AssemblyName System.Windows.Forms;$d=New-Object System.Windows.Forms.FolderBrowserDialog;$d.Description='Choose the folder VaultKeep should protect';if($d.ShowDialog() -eq 'OK'){[Console]::OutputEncoding=[Text.Encoding]::UTF8;$d.SelectedPath}").Output()
		post("/api/agent/ping", map[string]any{"busy": true, "folder": strings.TrimSpace(string(out))}, nil)
	}
	key := filepath.Join(os.Getenv("PUBLIC"), "Desktop", "VaultKeep-Recovery-Key.txt")
	if err := os.WriteFile(key, []byte("Print this, store it safely, then delete this file.\nRecovery key: "+cfg.Key+"\n"), 0o600); err != nil {
		return err
	}
	return exec.Command("schtasks", "/Run", "/TN", "VaultKeep").Run()
}

func main() {
	switch {
	case len(os.Args) == 2 && os.Args[1] == "run":
		serve()
	case len(os.Args) == 4 && os.Args[1] == "enroll":
		if err := enroll(os.Args[2], os.Args[3]); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		fmt.Println("Enrolled. Now run: vaultkeep run")
	case runtime.GOOS == "windows":
		if err := install(); err != nil {
			fmt.Println("Install failed:", err)
		} else {
			fmt.Println("Done. Check your VaultKeep dashboard.")
		}
		time.Sleep(15 * time.Second)
	default:
		fmt.Println("usage: vaultkeep enroll <server-url> <code> | run")
	}
}

func update() {
	name := "vaultkeep-" + runtime.GOOS + "-" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	self, err := os.Executable()
	if err != nil {
		return
	}
	get := func(u string) []byte {
		res, err := http.Get(cfg.URL + u)
		if err != nil {
			return nil
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			return nil
		}
		b, err := io.ReadAll(res.Body)
		if err != nil {
			return nil
		}
		return b
	}
	var v struct{ Sha string }
	if json.Unmarshal(get("/version?f="+name), &v) != nil || v.Sha == "" || v.Sha == fileHash(self) {
		return
	}
	b := get("/bin/" + name)
	sum := sha256.Sum256(b)
	if hex.EncodeToString(sum[:]) != v.Sha || os.WriteFile(self+".new", b, 0o755) != nil {
		return
	}
	os.Remove(self + ".old")
	if os.Rename(self, self+".old") != nil {
		return
	}
	if os.Rename(self+".new", self) != nil {
		os.Rename(self+".old", self)
		return
	}
	if runtime.GOOS == "windows" {
		exec.Command(self, "run").Start()
	}
	os.Exit(0)
}
