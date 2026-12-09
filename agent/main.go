package main

import (
	"bufio"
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
	"regexp"
	"runtime"
	"strings"
	"time"
)

type Config struct {
	URL, Token, Key, Cloud, AwsID, AwsKey, AwsRegion, Folder, Local, Last string
	IntervalHours                                                         int
	LastBackupAt                                                          int64
}

type Cmd struct{ Kind, Snapshot string }

type Manifest struct {
	Folder string
	Files  map[string]string
}

var cfg Config
var b2RegionPattern = regexp.MustCompile(`s3\.([a-z0-9-]+)\.backblazeb2\.com`)

func extractB2Region(repo string) string {
	m := b2RegionPattern.FindStringSubmatch(strings.ToLower(repo))
	if len(m) == 2 {
		return m[1]
	}
	return ""
}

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

func resticCmd(repo string, args ...string) *exec.Cmd {
	self, _ := os.Executable()
	if real, err := filepath.EvalSymlinks(self); err == nil {
		self = real
	}
	exe := filepath.Join(filepath.Dir(self), "restic")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	c := exec.Command(exe, append([]string{"-r", repo}, args...)...)
	hideWindow(c)
	env := append(os.Environ(),
		"RESTIC_PASSWORD="+cfg.Key,
		"AWS_ACCESS_KEY_ID="+cfg.AwsID,
		"AWS_SECRET_ACCESS_KEY="+cfg.AwsKey,
		"RESTIC_CACHE_DIR="+filepath.Join(dir(), "cache"),
	)
	if strings.HasPrefix(repo, "s3:") {
		region := cfg.AwsRegion
		if region == "" {
			region = extractB2Region(repo)
		}
		if region != "" {
			env = append(env, "AWS_DEFAULT_REGION="+region, "AWS_REGION="+region)
		}
	} else if strings.HasPrefix(repo, "b2:") {
		env = append(env, "B2_ACCOUNT_ID="+cfg.AwsID, "B2_ACCOUNT_KEY="+cfg.AwsKey)
	}
	c.Env = env
	return c
}

func restic(repo string, args ...string) error {
	if out, err := resticCmd(repo, args...).CombinedOutput(); err != nil {
		return fmt.Errorf("%v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

func resticOut(repo string, args ...string) ([]byte, error) {
	c := resticCmd(repo, args...)
	var stderr bytes.Buffer
	c.Stderr = &stderr
	out, err := c.Output()
	if err != nil {
		return nil, fmt.Errorf("%v: %s", err, strings.TrimSpace(stderr.String()))
	}
	return out, nil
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

// Convert an OS path like C:\ClinicRecords into a restic snapshot subpath (/C/ClinicRecords)
func toSnapSubpath(p string) string {
	clean := filepath.Clean(p)
	noColon := strings.Replace(clean, ":", "", 1)
	slashed := filepath.ToSlash(noColon)
	if !strings.HasPrefix(slashed, "/") {
		slashed = "/" + slashed
	}
	return slashed
}

func findManifestSubpath(repo, snap string) string {
	out, err := resticOut(repo, "snapshots", "--tag", snap, "--json")
	if err == nil {
		var snaps []struct {
			Paths []string `json:"paths"`
		}
		if json.Unmarshal(out, &snaps) == nil && len(snaps) > 0 {
			for _, p := range snaps[len(snaps)-1].Paths {
				if strings.HasSuffix(strings.ToLower(p), "manifest.json") {
					return toSnapSubpath(p)
				}
			}
		}
	}
	return toSnapSubpath(filepath.Join(dir(), "manifest.json"))
}

// Pull manifest via restic dump and restore only the protected subfolder into tmp,
// avoiding Windows parent directory timestamp permission errors (e.g. \C\Users).
func pull(repo, snap, tmp string) (string, Manifest, error) {
	var m Manifest
	mfSub := findManifestSubpath(repo, snap)
	b, err := resticOut(repo, "dump", "--tag", snap, "latest", mfSub)
	if err != nil {
		return "", m, err
	}
	if err := json.Unmarshal(b, &m); err != nil {
		return "", m, err
	}
	folderSub := toSnapSubpath(m.Folder)
	if err := restic(repo, "restore", "--tag", snap, "latest:"+folderSub, "--target", tmp, "--verify"); err != nil {
		return "", m, err
	}
	return tmp, m, nil
}

func compare(root string, m Manifest) (bad int) {
	for rel, want := range m.Files {
		if fileHash(filepath.Join(root, filepath.FromSlash(strings.ReplaceAll(rel, "\\", "/")))) != want {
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

func handlePickFolder(payload string) {
	var req struct {
		ReqID  string `json:"reqId"`
		Target string `json:"target"`
	}
	if json.Unmarshal([]byte(payload), &req) != nil || req.ReqID == "" {
		return
	}

	title := "Choose the folder VaultKeep should protect"
	if req.Target == "local" {
		title = "Choose a local backup drive or folder"
	}
	chosen, cancelled, err := pickFolderViaOS(title)
	errMsg := ""
	if err != nil {
		errMsg = err.Error()
	}
	_ = post("/api/agent/pick-folder", map[string]any{
		"reqId":     req.ReqID,
		"path":      chosen,
		"cancelled": cancelled,
		"error":     errMsg,
	}, nil)
}

func run(c Cmd) {
	if c.Kind == "pick" {
		handlePickFolder(c.Snapshot)
		return
	}

	if c.Kind == "restart" {
		_ = post("/api/agent/report", map[string]any{
			"kind":     "restart",
			"ok":       true,
			"snapshot": "",
			"ms":       0,
			"detail":   "Agent service restarting",
		}, nil)
		self, _ := os.Executable()
		restartAgent(self)
		return
	}

	start := time.Now()
	snap, files, bad, notes, ok := c.Snapshot, 0, 0, []string{}, false
	if snap == "" {
		snap = cfg.Last
	}
	switch c.Kind {
	case "backup":
		snap = fmt.Sprintf("vk-%d", time.Now().Unix())
		if cfg.Folder == "" {
			notes = append(notes, "No protected folder configured")
			break
		}
		cleanFolder := filepath.Clean(cfg.Folder)
		h, err := hashes(cleanFolder)
		if err != nil {
			notes = append(notes, "Cannot read protected folder: "+err.Error())
			break
		}
		if len(h) == 0 {
			notes = append(notes, "Protected folder is empty (add at least one file to back up)")
			break
		}
		if len(repos()) == 0 {
			notes = append(notes, "No local or cloud backup destination configured")
			break
		}
		files, ok = len(h), true
		mf := filepath.Join(dir(), "manifest.json")
		b, _ := json.Marshal(Manifest{cleanFolder, h})
		if err := os.WriteFile(mf, b, 0o600); err != nil {
			ok, notes = false, append(notes, err.Error())
			break
		}
		for _, r := range repos() {
			if restic(r, "cat", "config") != nil {
				if err := restic(r, "init"); err != nil {
					ok, notes = false, append(notes, label(r)+" init failed: "+err.Error())
					continue
				}
			}
			if err := restic(r, "backup", "--tag", snap, cleanFolder, mf); err != nil {
				ok, notes = false, append(notes, label(r)+" failed: "+err.Error())
			} else {
				notes = append(notes, fmt.Sprintf("%s copy saved (%d files)", label(r), files))
			}
		}
		if ok {
			cfg.Last = snap
			cfg.LastBackupAt = time.Now().Unix()
			save()
		}
	case "verify", "restore":
		if len(repos()) == 0 {
			notes = append(notes, "No backup repository configured")
			break
		}
		if snap == "" {
			notes = append(notes, "No completed backup snapshot available yet")
			break
		}
		ok = true
		restored := false
		for _, r := range repos() {
			tmp, err := os.MkdirTemp(dir(), "tmp-")
			if err != nil {
				ok, notes = false, append(notes, err.Error())
				continue
			}
			src, m, err := pull(r, snap, tmp)
			if err != nil {
				os.RemoveAll(tmp)
				notes = append(notes, label(r)+" failed: "+err.Error())
				if c.Kind == "verify" {
					ok = false
				}
				continue
			}
			files = len(m.Files)
			if c.Kind == "verify" {
				n := compare(src, m)
				os.RemoveAll(tmp)
				if err := restic(r, "check", "--read-data-subset=5%"); err != nil {
					ok, notes = false, append(notes, label(r)+" storage check failed: "+err.Error())
				}
				bad += n
				notes = append(notes, fmt.Sprintf("%s: %d of %d match SHA-256", label(r), files-n, files))
				continue
			}
			dst := strings.TrimRight(m.Folder, "\\/")
			if _, err := os.Stat(dst); err == nil {
				dst += "_Restored_" + time.Now().Format("150405")
			}
			if err := copyTree(src, dst); err != nil {
				os.RemoveAll(tmp)
				ok, notes = false, append(notes, err.Error())
			} else {
				os.RemoveAll(tmp)
				restored = true
				bad = compare(dst, m)
				notes = append(notes, fmt.Sprintf("restored from %s to %s: %d of %d verified", label(r), dst, files-bad, files))
			}
			break
		}
		if files == 0 || bad > 0 || (c.Kind == "restore" && !restored) {
			ok = false
		}
	}
	err := post("/api/agent/report", map[string]any{
		"kind":     c.Kind,
		"ok":       ok,
		"snapshot": snap,
		"ms":       time.Since(start).Milliseconds(),
		"detail":   strings.Join(notes, "; "),
	}, nil)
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
	if cfg.IntervalHours == 0 && cfg.LastBackupAt == 0 {
		cfg.IntervalHours = 24
	}
	var checked time.Time
	for ; ; time.Sleep(2 * time.Second) {
		if time.Since(checked) > time.Hour {
			checked = time.Now()
			update()
		}
		var r struct {
			Folder        string
			Local         string
			IntervalHours *int
			Cmd           *Cmd
		}
		if err := post("/api/agent/ping", map[string]any{}, &r); err != nil {
			fmt.Println(err)
			continue
		}
		cfg.Folder, cfg.Local = r.Folder, r.Local
		if r.IntervalHours != nil {
			cfg.IntervalHours = *r.IntervalHours
		}
		save()

		if r.Cmd == nil && cfg.Folder != "" && cfg.IntervalHours > 0 {
			due := cfg.LastBackupAt == 0 || time.Since(time.Unix(cfg.LastBackupAt, 0)) >= time.Duration(cfg.IntervalHours)*time.Hour
			if due {
				r.Cmd = &Cmd{Kind: "backup"}
			}
		}
		if r.Cmd == nil {
			continue
		}
		done := make(chan bool)
		go func(c Cmd) { run(c); done <- true }(*r.Cmd)
		for busy := true; busy; {
			select {
			case <-done:
				busy = false
			case <-time.After(8 * time.Second):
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
		Token, Cloud, AwsID, AwsKey, AwsRegion, Last string
		Recover                                      bool
	}
	if err := post("/api/agent/enroll", map[string]string{"code": code, "hostname": host, "os": runtime.GOOS, "arch": runtime.GOARCH}, &r); err != nil {
		return err
	}
	k := make([]byte, 24)
	if _, err := rand.Read(k); err != nil {
		return err
	}
	region := strings.TrimSpace(r.AwsRegion)
	if region == "" {
		region = extractB2Region(r.Cloud)
	}
	cfg.Token, cfg.Cloud, cfg.AwsID, cfg.AwsKey, cfg.AwsRegion, cfg.Key = r.Token, r.Cloud, r.AwsID, r.AwsKey, region, hex.EncodeToString(k)
	cfg.Last = r.Last
	cfg.IntervalHours = 24
	if r.Recover {
		fmt.Print("Type the old computer's recovery key: ")
		line, _ := bufio.NewReader(os.Stdin).ReadString('\n')
		cfg.Key = strings.TrimSpace(line)
		if cfg.Key == "" {
			return errors.New("recovery key cannot be empty")
		}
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
		if _, statErr := os.Stat(filepath.Join(dir(), "config.json")); statErr == nil {
			if err := startBackground(self); err != nil {
				return err
			}
			fmt.Println("VaultKeep background service started.")
			return nil
		}
		return errors.New("download the installer from your VaultKeep dashboard")
	}
	app := filepath.Join(os.Getenv("ProgramFiles"), "VaultKeep")
	exe := filepath.Join(app, "vaultkeep.exe")
	if err := os.MkdirAll(app, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(exe, b[:i], 0o755); err != nil {
		return err
	}

	resticName := "restic-" + runtime.GOOS + "-" + runtime.GOARCH + ".exe"
	res, err := http.Get(t.URL + "/bin/" + resticName)
	if (err != nil || res.StatusCode != 200) && runtime.GOARCH != "amd64" {
		if res != nil {
			res.Body.Close()
		}
		res, err = http.Get(t.URL + "/bin/restic-windows-amd64.exe")
	}
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New("could not download the backup engine from the server")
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
	icacls := exec.Command("icacls", dir(), "/inheritance:r", "/grant", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F")
	hideWindow(icacls)
	if err := icacls.Run(); err != nil {
		return err
	}
	if err := enroll(t.URL, t.Code); err != nil {
		return err
	}
	pathCmd := exec.Command("powershell", "-NoProfile", "-Command", `$d='`+app+`';$p=[Environment]::GetEnvironmentVariable('Path','Machine');if($p -notlike "*$d*"){[Environment]::SetEnvironmentVariable('Path',"$p;$d",'Machine')}`)
	hideWindow(pathCmd)
	_ = pathCmd.Run()

	taskCmd := exec.Command("schtasks", "/Create", "/F", "/TN", "VaultKeep", "/SC", "ONSTART", "/RU", "SYSTEM", "/TR", `"`+exe+`" run`)
	hideWindow(taskCmd)
	if err := taskCmd.Run(); err != nil {
		return err
	}
	registerInteractivePicker(exe)
	if cfg.Last == "" {
		if chosen, cancelled, pickErr := showNativeFolderDialog("Choose the folder VaultKeep should protect"); pickErr == nil && !cancelled && chosen != "" {
			_ = post("/api/agent/ping", map[string]any{"busy": true, "folder": chosen}, nil)
		}
	}
	key := filepath.Join(os.Getenv("PUBLIC"), "Desktop", "VaultKeep-Recovery-Key.txt")
	if err := os.WriteFile(key, []byte("Print this, store it safely, then delete this file.\nRecovery key: "+cfg.Key+"\n"), 0o600); err != nil {
		return err
	}
	return startBackground(exe)
}

func main() {
	switch {
	case len(os.Args) == 2 && os.Args[1] == "run":
		serve()
	case len(os.Args) == 2 && os.Args[1] == "pick":
		if err := runInteractivePickerAndSave(); err != nil {
			fmt.Println("Could not open folder picker:", err)
			os.Exit(1)
		}
	case len(os.Args) == 2 && os.Args[1] == "start":
		self, _ := os.Executable()
		if err := startBackground(self); err != nil {
			fmt.Println("Could not start VaultKeep service:", err)
			os.Exit(1)
		}
		fmt.Println("VaultKeep background service started.")
	case len(os.Args) == 2 && os.Args[1] == "status":
		b, err := os.ReadFile(filepath.Join(dir(), "config.json"))
		if err != nil || json.Unmarshal(b, &cfg) != nil {
			fmt.Println("Not enrolled on this computer.")
			os.Exit(1)
		}
		fmt.Printf("Enrolled | Server: %s | Folder: %s | Interval: %dh\n", cfg.URL, cfg.Folder, cfg.IntervalHours)
	case len(os.Args) == 4 && os.Args[1] == "enroll":
		if err := enroll(os.Args[2], os.Args[3]); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		self, _ := os.Executable()
		if startBackground(self) != nil {
			fmt.Println("Enrolled. Start the background service with: vaultkeep start")
		} else {
			fmt.Println("Enrolled and running in the background.")
		}
	case runtime.GOOS == "windows":
		if err := install(); err != nil {
			fmt.Println("Install failed:", err)
			time.Sleep(10 * time.Second)
		} else {
			fmt.Println("Done. VaultKeep is running in the background. Check your dashboard.")
			time.Sleep(3 * time.Second)
		}
	default:
		fmt.Println("usage: vaultkeep enroll <server-url> <code> | start | status | run")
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
	restartAgent(self)
}
