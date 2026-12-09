"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  RefreshCw,
  Download,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Laptop,
  Copy,
  Check,
  Plus,
  FolderOpen,
  Trash2,
  Power,
  Cloud,
  X,
  ChevronUp,
  AlertTriangle,
  Upload,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import { DashboardSkeleton, Spinner } from "@/components/Loading";
import { supabase, apiCall, apiUpload, apiDownload, API_URL } from "@/lib/supabase";
import {
  detectClientPlatform,
  expectedAgentBinary,
  expectedResticBinary,
  type DetectedPlatform,
  type TargetArch,
  type TargetOS,
} from "@/lib/platform";

interface Profile {
  id: string;
  org: string | null;
  admin: boolean;
}

interface Device {
  id: string;
  user_id: string;
  name: string;
  os: string;
  folder: string;
  local: string;
  repo: string;
  interval_hours?: number;
  suspended: boolean;
  seen: string;
}

interface Run {
  id: number;
  device_id: string;
  at: string;
  kind: "backup" | "verify" | "restore" | "restart";
  ok: boolean;
  snapshot: string;
  ms: number;
  detail: string;
}

function formatRunDetail(run: Run) {
  if (run.kind !== "backup" || !run.snapshot.startsWith("vk-browser-")) {
    return run.detail || run.snapshot;
  }

  try {
    const parsed: unknown = JSON.parse(run.detail);
    if (typeof parsed !== "object" || parsed === null || !("files" in parsed) || !Array.isArray(parsed.files)) {
      return "Browser backup";
    }

    const files = parsed.files;
    const names = files
      .map((file) => {
        if (typeof file === "object" && file !== null && "name" in file && typeof file.name === "string") {
          return file.name.trim();
        }
        return "";
      })
      .filter(Boolean);
    const count = `${files.length} ${files.length === 1 ? "file" : "files"}`;
    if (names.length === 0) return `${count} backed up`;
    const summary = names.slice(0, 2).join(", ");
    const remaining = files.length > 2 ? ` +${files.length - 2} more` : "";
    return `${count}: ${summary}${remaining}`;
  } catch {
    return "Browser backup";
  }
}

interface ActionModalState {
  title: string;
  phase: "running" | "done" | "offline" | "error";
  kind?: "backup" | "verify" | "restore" | "restart" | "storage";
  ok?: boolean;
  snapshot?: string;
  ms?: number;
  detail: string;
}

interface PassphrasePromptState {
  mode: "create" | "restore";
  value: string;
  error: string;
  generated: boolean;
}

interface RestoreSnapshotPromptState {
  value: string;
  error: string;
}

const INTERVAL_OPTIONS = [
  { value: 1, label: "Every 1 hour" },
  { value: 6, label: "Every 6 hours" },
  { value: 12, label: "Every 12 hours" },
  { value: 24, label: "Daily (every 24 hours)" },
  { value: 168, label: "Weekly (every 7 days)" },
  { value: 0, label: "Manual only" },
];

export default function ClientDashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");

  const [folderInput, setFolderInput] = useState("");
  const [localInput, setLocalInput] = useState("");
  const [intervalInput, setIntervalInput] = useState<number>(24);
  const [saving, setSaving] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [creatingBrowserDevice, setCreatingBrowserDevice] = useState(false);
  const [quickStartOpen, setQuickStartOpen] = useState(false);
  const [quickStartName, setQuickStartName] = useState("");

  const folderPickerRef = useRef<HTMLInputElement>(null);
  const localPickerRef = useRef<HTMLInputElement>(null);

  const pickLocalFolder = (field: "folder" | "local") => {
    const ref = field === "folder" ? folderPickerRef : localPickerRef;
    ref.current?.click();
  };

  const handleFolderPick = (field: "folder" | "local", event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Get the folder path from the File System Access API or webkitRelativePath
      const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath 
        ? file.name // For webkitdirectory, we only get the file name, but we can use the input's value
        : file.name;
      
      // For webkitdirectory, the input.value gives us the folder path in some browsers
      // We'll use a different approach: create a synthetic event to get the path
      const input = event.target as HTMLInputElement & { files: FileList };
      if (input.files.length > 0) {
        // The first file's path contains the folder structure
        // We can't easily get the full folder path, so we'll use a workaround
        // In practice, users type the path manually or we use the File System Access API
      }
    }
  };

  // Better approach: use File System Access API when available, fallback to manual input
  const pickFolderNative = async (field: "folder" | "local") => {
    if ("showDirectoryPicker" in window) {
      try {
        const handle = await (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
        const path = handle.name; // This is just the folder name, not full path
        // For security reasons, browsers don't expose full paths
        // We'll set the name and let user verify/edit
        if (field === "folder") setFolderInput(handle.name);
        else setLocalInput(handle.name);
        flash(true, `Selected folder: ${handle.name}. Edit the path if needed.`);
      } catch (e: unknown) {
        if (e instanceof Error && e.name !== "AbortError") {
          flash(false, e.message);
        }
      }
    } else {
      // Fallback: trigger hidden file input with webkitdirectory
      const ref = field === "folder" ? folderPickerRef : localPickerRef;
      ref.current?.click();
    }
  };

  const handleWebkitDirectoryPick = (field: "folder" | "local", event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // For webkitdirectory, we can get some path info from the file
      // But full path is not exposed for security
      // We'll show a helpful message
      if (field === "folder") setFolderInput(file.name);
      else setLocalInput(file.name);
      flash(true, "Folder selected. Please verify/edit the full path in the input field.");
    }
    // Reset the input so user can pick the same folder again
    event.target.value = "";
  };

  const [enrollData, setEnrollData] = useState<{
    code: string;
    base: string;
    isRecovery: boolean;
    deviceName?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detectedPlatform, setDetectedPlatform] = useState<DetectedPlatform | null>(null);
  const [enrollView, setEnrollView] = useState<"agent" | "browser">("agent");
  const [targetOs, setTargetOs] = useState<TargetOS>("windows");
  const [targetArch, setTargetArch] = useState<TargetArch>("amd64");
  const [availableBins, setAvailableBins] = useState<{ vaultkeep: string[]; restic: string[] } | null>(null);

  // Operation Response Modal
  const [actionModal, setActionModal] = useState<ActionModalState | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [passphrasePrompt, setPassphrasePrompt] = useState<PassphrasePromptState | null>(null);
  const [passphraseVisible, setPassphraseVisible] = useState(false);
  const [passphraseCopied, setPassphraseCopied] = useState(false);
  const [snapshotCopied, setSnapshotCopied] = useState(false);
  const passphraseResolverRef = useRef<((value: string | null) => void) | null>(null);
  const [restoreSnapshotPrompt, setRestoreSnapshotPrompt] = useState<RestoreSnapshotPromptState | null>(null);
  const actionModalFocusRef = useRef<HTMLDivElement>(null);
  const dialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const nestedPromptOpen = Boolean(passphrasePrompt || restoreSnapshotPrompt);

  // GUI Folder Browser Modal
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseTargetField, setBrowseTargetField] = useState<"folder" | "local">("folder");
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browsePath, setBrowsePath] = useState("");
  const [browseParent, setBrowseParent] = useState("");
  const [browseQuick, setBrowseQuick] = useState("");
  const [browseDirs, setBrowseDirs] = useState<string[]>([]);
  const [browseError, setBrowseError] = useState("");

  // Delete / Reinstall Confirmation Modal
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const flash = (ok: boolean, text: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ ok, text });
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 5000);
  };

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopPolling();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (nestedPromptOpen) return;
    const previouslyFocused = dialogReturnFocusRef.current;
    if (!previouslyFocused) return;
    dialogReturnFocusRef.current = null;
    requestAnimationFrame(() => {
      if (previouslyFocused.isConnected && !previouslyFocused.closest("[inert]")) {
        previouslyFocused.focus();
      } else {
        actionModalFocusRef.current?.focus();
      }
    });
  }, [nestedPromptOpen]);

  const loadAll = useCallback(async () => {
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) {
      router.push("/login");
      return;
    }

    const { data: prof } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userRes.user.id)
      .single();
    if (prof) setProfile(prof);

    const { data: devs } = await supabase
      .from("devices")
      .select("*")
      .eq("user_id", userRes.user.id)
      .order("seen", { ascending: false });

    const list = (devs || []) as Device[];
    setDevices(list);

    if (list.length > 0) {
      setSelectedId((prev) => {
        const active = list.find((d) => d.id === prev) || list[0];
        setFolderInput(active.folder || "");
        setLocalInput(active.local || "");
        setIntervalInput(typeof active.interval_hours === "number" ? active.interval_hours : 24);
        return active.id;
      });

      const { data: runRows } = await supabase
        .from("runs")
        .select("*")
        .in(
          "device_id",
          list.map((d) => d.id),
        )
        .order("id", { ascending: false })
        .limit(40);

      setRuns((runRows || []) as Run[]);
    } else {
      setRuns([]);
      setSelectedId("");
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    detectClientPlatform().then((p) => {
      setDetectedPlatform(p);
      setTargetOs(p.os);
      setTargetArch(p.arch);
    });
  }, []);

  useEffect(() => {
    loadAll();
    const ch = supabase
      .channel("vk-client-stream")
      .on("postgres_changes", { event: "*", schema: "public", table: "devices" }, loadAll)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "runs" }, loadAll)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  const activeDevice = devices.find((d) => d.id === selectedId) || null;
  const deviceRuns = runs.filter((r) => r.device_id === activeDevice?.id);
  const verifyRuns = runs.filter((r) => r.kind === "verify");
  const confidence =
    verifyRuns.length > 0
      ? Math.round((verifyRuns.filter((r) => r.ok).length / verifyRuns.length) * 100)
      : null;

  function pickDevice(d: Device) {
    setSelectedId(d.id);
    setFolderInput(d.folder || "");
    setLocalInput(d.local || "");
    setIntervalInput(typeof d.interval_hours === "number" ? d.interval_hours : 24);
  }

  async function generateCode(recoveryDevice?: Device) {
    setGeneratingCode(true);
    try {
      const res = await apiCall("/api/code", recoveryDevice ? { device: recoveryDevice.id } : {});
      const base = res.base || API_URL;
      setEnrollData({
        code: res.code,
        base,
        isRecovery: !!recoveryDevice,
        deviceName: recoveryDevice?.name,
      });
      fetch(`${base}/api/binaries`)
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => {
          if (b?.vaultkeep && b?.restic) {
            setAvailableBins({ vaultkeep: b.vaultkeep, restic: b.restic });
          }
        })
        .catch(() => {});
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Failed to generate code");
    } finally {
      setGeneratingCode(false);
    }
  }

  async function selfEnrollDevice() {
    setQuickStartOpen(true);
  }

  async function confirmQuickStart(deviceName: string) {
    setQuickStartOpen(false);
    setGeneratingCode(true);
    try {
      const res = await apiCall("/api/device/create", { name: deviceName });
      if (!res.device?.id) throw new Error("No device returned from server");
      // Wait a moment for DB consistency, then load
      await new Promise(r => setTimeout(r, 500));
      await loadAll();
      // Auto-select the new device
      setSelectedId(res.device.id);
      setFolderInput("");
      setLocalInput("");
      flash(true, `Device "${deviceName}" ready. Use Quick Backup below.`);
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Failed to create device");
    } finally {
      setGeneratingCode(false);
    }
  }

  async function ensureBrowserDevice(): Promise<Device | null> {
    if (activeDevice) return activeDevice;
    if (creatingBrowserDevice) return null;

    setCreatingBrowserDevice(true);
    try {
      const res = await apiCall("/api/device/create", { name: "Browser Backup" });
      if (!res.device?.id) throw new Error("The server did not return a browser backup device.");

      const device = res.device as Device;
      setDevices((current) => [device, ...current.filter((item) => item.id !== device.id)]);
      setSelectedId(device.id);
      setFolderInput("");
      setLocalInput("");
      return device;
    } catch (e: unknown) {
      flash(
        false,
        e instanceof Error
          ? `Browser backup is not ready: ${e.message}`
          : "Browser backup is not ready. Please try again.",
      );
      return null;
    } finally {
      setCreatingBrowserDevice(false);
    }
  }

  async function savePaths(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDevice) return;
    setSaving(true);
    try {
      const res = await apiCall("/api/settings", {
        device: activeDevice.id,
        folder: folderInput.trim(),
        local: localInput.trim(),
        intervalHours: intervalInput,
      });
      if (res.intervalColumnMissing) {
        flash(true, "Paths saved. Run the latest schema migration to persist custom backup intervals.");
      } else {
        flash(true, "Backup folder, drive, and schedule saved.");
      }
      loadAll();
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function openFolderBrowser(field: "folder" | "local") {
    if (!activeDevice) return;
    setBrowseTargetField(field);
    setBrowseOpen(true);
    const seedPath = field === "folder" ? folderInput.trim() : localInput.trim();
    await loadDirectory(seedPath);
  }

  async function loadDirectory(path: string) {
    if (!activeDevice) return;
    setBrowseLoading(true);
    setBrowseError("");
    try {
      const res = await apiCall("/api/browse", {
        device: activeDevice.id,
        path,
      });
      setBrowsePath(res.path || "");
      setBrowseParent(res.parent || "");
      setBrowseQuick(res.quick || "");
      setBrowseDirs(Array.isArray(res.dirs) ? res.dirs : []);
      if (res.error) setBrowseError(res.error);
    } catch (err: unknown) {
      setBrowseError(err instanceof Error ? err.message : "Could not browse folders on this device.");
    } finally {
      setBrowseLoading(false);
    }
  }

  function confirmBrowseSelection() {
    if (!browsePath) return;
    if (browseTargetField === "folder") {
      setFolderInput(browsePath);
    } else {
      setLocalInput(browsePath);
    }
    setBrowseOpen(false);
    flash(true, "Folder selected. Click Save settings to apply it to your device.");
  }

  async function testCloudStorage() {
    setActionModal({
      title: "Testing Backblaze B2 Cloud Storage",
      phase: "running",
      kind: "storage",
      detail: "Checking bucket reachability and credentials from the VaultKeep server...",
    });
    try {
      const res = await apiCall("/api/storage/test", {});
      setActionModal({
        title: res.ok ? "Cloud Storage Connected" : "Cloud Storage Check Failed",
        phase: res.ok ? "done" : "error",
        kind: "storage",
        ok: !!res.ok,
        detail: res.message || (res.ok ? "Bucket reachable." : "Storage check failed."),
      });
    } catch (err: unknown) {
      setActionModal({
        title: "Cloud Storage Check Failed",
        phase: "error",
        kind: "storage",
        ok: false,
        detail: err instanceof Error ? err.message : "Could not verify cloud storage.",
      });
    }
  }

  // Client-side encryption helpers
  const PASSPHRASE_MIN_LENGTH = 12;
  const PBKDF2_ITERATIONS = 310_000;

  type WrappedKeyEnvelope = {
    version: 1;
    algorithm: "AES-GCM-256";
    kdf: "PBKDF2-SHA-256";
    iterations: number;
    salt: string;
    iv: string;
    ciphertext: string;
  };

  function bytesToBase64(bytes: Uint8Array) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
    return btoa(binary);
  }

  function base64ToBytes(value: string) {
    const binary = atob(value);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  async function generateKey() {
    return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  }

  async function deriveWrappingKey(passphrase: string, salt: Uint8Array, iterations: number) {
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async function wrapKeyWithPassphrase(key: CryptoKey, passphrase: string) {
    if (passphrase.length < PASSPHRASE_MIN_LENGTH) {
      throw new Error(`Use a passphrase with at least ${PASSPHRASE_MIN_LENGTH} characters.`);
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrappingKey = await deriveWrappingKey(passphrase, salt, PBKDF2_ITERATIONS);
    const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrappingKey, rawKey));

    const envelope: WrappedKeyEnvelope = {
      version: 1,
      algorithm: "AES-GCM-256",
      kdf: "PBKDF2-SHA-256",
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(ciphertext),
    };
    return JSON.stringify(envelope);
  }

  async function unwrapKeyWithPassphrase(serializedEnvelope: string, passphrase: string) {
    if (passphrase.length < PASSPHRASE_MIN_LENGTH) {
      throw new Error(`Use the passphrase created during backup (at least ${PASSPHRASE_MIN_LENGTH} characters).`);
    }

    let envelope: WrappedKeyEnvelope;
    try {
      envelope = JSON.parse(serializedEnvelope) as WrappedKeyEnvelope;
    } catch {
      throw new Error("This backup does not contain a valid passphrase-wrapped key.");
    }

    if (
      envelope.version !== 1 ||
      envelope.algorithm !== "AES-GCM-256" ||
      envelope.kdf !== "PBKDF2-SHA-256" ||
      !Number.isSafeInteger(envelope.iterations) ||
      envelope.iterations < 100_000
    ) {
      throw new Error("This backup uses an unsupported key-wrapping format.");
    }

    try {
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      const ciphertext = base64ToBytes(envelope.ciphertext);
      const wrappingKey = await deriveWrappingKey(passphrase, salt, envelope.iterations);
      const rawKey = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, wrappingKey, ciphertext);
      return crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
    } catch {
      throw new Error("The passphrase is incorrect or the wrapped key is corrupted.");
    }
  }

  function requestPassphrase(mode: "create" | "restore"): Promise<string | null> {
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPassphraseVisible(false);
    setPassphraseCopied(false);
    setPassphrasePrompt({ mode, value: "", error: "", generated: false });
    return new Promise((resolve) => {
      passphraseResolverRef.current = resolve;
    });
  }

  function finishPassphrasePrompt(value: string | null) {
    const resolve = passphraseResolverRef.current;
    passphraseResolverRef.current = null;
    setPassphrasePrompt(null);
    setPassphraseVisible(false);
    if (resolve) resolve(value);
  }

  function generateSecurePassphrase() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    setPassphrasePrompt((current) => current?.mode === "create"
      ? { ...current, value, error: "", generated: true }
      : current);
    setPassphraseVisible(true);
    setPassphraseCopied(false);
  }

  async function copyPassphrase() {
    if (!passphrasePrompt?.value) return;
    try {
      await navigator.clipboard.writeText(passphrasePrompt.value);
      setPassphraseCopied(true);
    } catch {
      setPassphrasePrompt((current) => current
        ? { ...current, error: "Clipboard access is unavailable. Reveal the passphrase and copy it manually." }
        : current);
    }
  }

  async function copySnapshotId(snapshot: string) {
    try {
      await navigator.clipboard.writeText(snapshot);
      setSnapshotCopied(true);
      setTimeout(() => setSnapshotCopied(false), 2000);
    } catch {
      flash(false, "Could not copy the snapshot ID. Select and copy it manually.");
    }
  }

  function submitPassphrase() {
    if (!passphrasePrompt) return;
    if (passphrasePrompt.value.length < PASSPHRASE_MIN_LENGTH) {
      setPassphrasePrompt({
        ...passphrasePrompt,
        error: `Use a passphrase with at least ${PASSPHRASE_MIN_LENGTH} characters.`,
      });
      return;
    }
    finishPassphrasePrompt(passphrasePrompt.value);
  }

  function openRestoreSnapshotPrompt() {
    dialogReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRestoreSnapshotPrompt({ value: "", error: "" });
  }

  function trapDialogFocus(event: React.KeyboardEvent<HTMLElement>, onEscape: () => void) {
    if (event.key === "Escape") {
      event.preventDefault();
      onEscape();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'a[href]:not([hidden]), button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"]):not([hidden])',
      ),
    ).filter((element) => !element.closest("[inert]") && element.getAttribute("aria-hidden") !== "true");
    if (focusable.length === 0) {
      event.preventDefault();
      event.currentTarget.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  function submitRestoreSnapshot() {
    if (!restoreSnapshotPrompt?.value.trim()) {
      setRestoreSnapshotPrompt((current) => current
        ? { ...current, error: "Enter the snapshot ID to restore." }
        : current);
      return;
    }
    const snapshot = restoreSnapshotPrompt.value.trim();
    setRestoreSnapshotPrompt(null);
    void quickRestore(snapshot);
  }

  async function encryptFile(file: File, key: CryptoKey): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array; sha256: string }> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await file.arrayBuffer();
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
    const hashBuffer = await crypto.subtle.digest("SHA-256", ciphertext);
    const sha256 = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
    return { ciphertext, iv, sha256 };
  }

  async function uploadToCloud(deviceId: string, objectKey: string, data: ArrayBuffer, contentType: string) {
    await apiUpload("/api/storage/upload", data, {
      device: deviceId,
      key: objectKey,
      contentType,
    });
  }

  async function quickBackup() {
    const device = await ensureBrowserDevice();
    if (!device) return;

    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "*/*";
    input.onchange = async () => {
      const files = Array.from(input.files || []);
      if (files.length === 0) return;

      setActionModal({
        title: "Quick Backup (Browser)",
        phase: "running",
        kind: "backup",
        detail: `Encrypting and uploading ${files.length} file(s)...`,
      });

      try {
        // Generate encryption key
        const key = await generateKey();
        const passphrase = await requestPassphrase("create");
        if (!passphrase) {
          setActionModal(null);
          return;
        }
        const wrappedKey = await wrapKeyWithPassphrase(key, passphrase);

        // Store only the passphrase-wrapped key envelope in device metadata.
        const snap = `vk-browser-${Date.now()}`;
        const results = [];

        for (const file of files) {
          const { ciphertext, iv, sha256 } = await encryptFile(file, key);
          const objectKey = `${device.id}/${snap}/${file.name}`;
          await uploadToCloud(device.id, objectKey, ciphertext, file.type || "application/octet-stream");
          results.push({ name: file.name, size: file.size, sha256, iv: Array.from(iv) });
        }

        // Store metadata in Supabase
        await apiCall("/api/quick-backup", {
          device: device.id,
          snapshot: snap,
          key: wrappedKey,
          files: results,
        });

        setActionModal({
          title: "Quick Backup Completed",
          phase: "done",
          kind: "backup",
          ok: true,
          snapshot: snap,
          detail: `Uploaded ${files.length} file(s). Your passphrase is required for restore. VaultKeep never receives it.`,
        });
        await loadAll();
      } catch (err: unknown) {
        setActionModal({
          title: "Quick Backup Failed",
          phase: "error",
          kind: "backup",
          ok: false,
          detail: err instanceof Error ? err.message : "Upload failed",
        });
      }
    };
    input.click();
  }

  async function quickRestore(snapshot: string) {
    if (!activeDevice) return;
    setActionModal({
      title: "Quick Restore (Browser)",
      phase: "running",
      kind: "restore",
      detail: `Fetching snapshot ${snapshot}...`,
    });

    try {
      const res = await apiCall("/api/quick-restore", { device: activeDevice.id, snapshot });
      const { key, files } = res.run;

      if (!key || !files?.length) {
        throw new Error("No files found in this snapshot");
      }

      const passphrase = await requestPassphrase("restore");
      if (!passphrase) {
        setActionModal(null);
        return;
      }
      const cryptoKey = await unwrapKeyWithPassphrase(key, passphrase);

      setActionModal({
        title: "Quick Restore (Browser)",
        phase: "running",
        kind: "restore",
        detail: `Downloading and decrypting ${files.length} file(s)...`,
      });

      // Create a zip or download each file
      for (const file of files) {
        const objectKey = `${activeDevice.id}/${snapshot}/${file.name}`;
        const ciphertext = await apiDownload("/api/storage/download", {
          device: activeDevice.id,
          key: objectKey,
        });
        
        // Verify SHA-256
        const hashBuffer = await crypto.subtle.digest("SHA-256", ciphertext);
        const sha256 = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
        if (sha256 !== file.sha256) {
          throw new Error(`SHA-256 mismatch for ${file.name}`);
        }

        // Decrypt only after the ciphertext integrity check passes.
        const iv = new Uint8Array(file.iv);
        const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext);

        // Trigger download
        const blob = new Blob([data], { type: "application/octet-stream" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
      }

      setActionModal({
        title: "Quick Restore Completed",
        phase: "done",
        kind: "restore",
        ok: true,
        detail: `Downloaded and verified ${files.length} file(s).`,
      });
    } catch (err: unknown) {
      setActionModal({
        title: "Quick Restore Failed",
        phase: "error",
        kind: "restore",
        ok: false,
        detail: err instanceof Error ? err.message : "Restore failed",
      });
    }
  }

  async function runCmd(kind: "backup" | "verify" | "restore" | "restart", snapshot = "") {
    if (!activeDevice) return;
    stopPolling();

    const online = isOnline(activeDevice.seen);
    const labelMap = {
      backup: "Cloud & Local Backup",
      verify: "SHA-256 Verification",
      restore: "Snapshot Recovery",
      restart: "Agent Service Restart",
    };

    if (!online) {
      setActionModal({
        title: `${activeDevice.name} is Offline`,
        phase: "offline",
        kind,
        detail:
          "This computer is not currently polling the VaultKeep service. Start the background service on that machine to execute commands, or remove and reinstall the agent.",
      });
      return;
    }

    if (kind === "backup" && !folderInput.trim() && !activeDevice.folder) {
      setActionModal({
        title: "No Protected Folder Selected",
        phase: "error",
        kind,
        ok: false,
        detail: "Choose a folder to protect using Browse folder, save your settings, and try again.",
      });
      return;
    }

    setBusy(true);
    const baselineRunId = deviceRuns.length > 0 ? Math.max(...deviceRuns.map((r) => r.id)) : 0;
    setActionModal({
      title: labelMap[kind],
      phase: "running",
      kind,
      detail: `Command sent to ${activeDevice.name}. Waiting for the agent to complete ${kind}...`,
    });

    try {
      await apiCall("/api/command", { device: activeDevice.id, kind, snapshot });

      let attempts = 0;
      const startedAt = Date.now();
      pollTimerRef.current = setInterval(async () => {
        attempts += 1;
        const { data: latestRuns } = await supabase
          .from("runs")
          .select("*")
          .eq("device_id", activeDevice.id)
          .gt("id", baselineRunId)
          .order("id", { ascending: false })
          .limit(5);

        const match = ((latestRuns || []) as Run[]).find((r) => r.kind === kind);
        if (match) {
          stopPolling();
          setBusy(false);
          loadAll();
          setActionModal({
            title: match.ok ? `${labelMap[kind]} Completed` : `${labelMap[kind]} Failed`,
            phase: "done",
            kind,
            ok: match.ok,
            snapshot: match.snapshot,
            ms: match.ms,
            detail:
              match.detail ||
              (match.ok ? "Operation completed cleanly." : "Operation failed without details."),
          });
          return;
        }

        if (Date.now() - startedAt > 90_000 || attempts >= 60) {
          stopPolling();
          setBusy(false);
          setActionModal({
            title: `${labelMap[kind]} Still Running`,
            phase: "done",
            kind,
            ok: true,
            detail:
              "Large backups or restores take longer than 90 seconds. Check the Backup & Verification History table below for completion.",
          });
        }
      }, 1500);
    } catch (e: unknown) {
      stopPolling();
      setBusy(false);
      setActionModal({
        title: `${labelMap[kind]} Failed`,
        phase: "error",
        kind,
        ok: false,
        detail: e instanceof Error ? e.message : "Command failed",
      });
    }
  }

  async function handleDeleteDevice() {
    if (!activeDevice) return;
    setDeleting(true);
    try {
      await apiCall("/api/device/delete", { device: activeDevice.id });
      setDeleteConfirmOpen(false);
      flash(true, `Removed ${activeDevice.name}. You can now click "Protect a computer" to reinstall.`);
      await loadAll();
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Could not remove device");
    } finally {
      setDeleting(false);
    }
  }

  const isOnline = (seen: string) => Date.now() - new Date(seen).getTime() < 90 * 1000;
  const unixCmd = enrollData
    ? `curl -fsSL "${enrollData.base}/install.sh?code=${enrollData.code}&arch=${targetArch}" | sudo sh`
    : "";
  const agentBinName = expectedAgentBinary(targetOs, targetArch);
  const resticBinName = expectedResticBinary(targetOs, targetArch);
  const hasAgentBin = availableBins ? availableBins.vaultkeep.includes(agentBinName) : true;
  const hasResticBin = availableBins
    ? availableBins.restic.includes(resticBinName) ||
      (targetOs === "windows" && targetArch === "arm64" && availableBins.restic.includes("restic-windows-amd64.exe"))
    : true;
  const hasModalOpen = Boolean(
    actionModal || passphrasePrompt || restoreSnapshotPrompt || browseOpen || deleteConfirmOpen || quickStartOpen,
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-h-screen bg-sb-bgAlt text-sb-fg">
      <div aria-hidden={hasModalOpen ? true : undefined} inert={hasModalOpen ? true : undefined}>
      <Navbar
        orgName={profile?.org}
        isAdmin={profile?.admin}
        loggedIn
        onProfileUpdated={(org) => setProfile((prev) => (prev ? { ...prev, org } : prev))}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-3 py-5 pb-12 sm:px-6 sm:py-8 sm:pb-16">
        {notice && (
          <div
            role={notice.ok ? "status" : "alert"}
            aria-live={notice.ok ? "polite" : "assertive"}
            className={`fixed bottom-3 left-3 right-3 z-50 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm font-medium shadow-lg sm:bottom-4 sm:left-auto sm:right-4 sm:max-w-md ${
              notice.ok
                ? "border-sb-brandBorder bg-sb-brandSurface text-sb-brandText"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <span className="flex-1">{notice.text}</span>
            <button
              type="button"
              onClick={() => {
                if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
                noticeTimerRef.current = null;
                setNotice(null);
              }}
              className="rounded p-0.5 opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Summary Strip */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="sb-card p-4 sm:p-6">
            <div className="text-sm font-medium text-sb-fgMuted">Verified Restores</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-sb-fg sm:text-4xl">
              {confidence === null ? "No checks" : `${confidence}%`}
            </div>
            <div className="mt-1.5 text-sm font-semibold text-sb-brandText">
              {verifyRuns.length === 0
                ? "Run Verify SHA-256 after your first backup"
                : `${verifyRuns.filter((r) => r.ok).length} of ${verifyRuns.length} checks passed`}
            </div>
          </div>

          <div className="sb-card p-4 sm:p-6">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-sb-fgMuted">Protected Devices</div>
              <button
                type="button"
                onClick={testCloudStorage}
                className="inline-flex items-center gap-1.5 rounded-md border border-sb-border px-2.5 py-1 text-xs font-medium text-sb-fgLight hover:border-sb-borderStrong hover:bg-sb-bgAlt hover:text-sb-fg"
              >
                <Cloud className="h-3.5 w-3.5 text-sb-brandText" />
                Test B2 Bucket
              </button>
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-sb-fg sm:text-4xl">{devices.length}</div>
            <div className="mt-1.5 text-sm text-sb-fgLight">
              {devices.filter((d) => isOnline(d.seen)).length} online now
            </div>
          </div>

          <div className="sb-card flex flex-col justify-between p-4 sm:p-6">
            <div className="text-sm font-medium text-sb-fgMuted">New Endpoint</div>
            <button onClick={() => generateCode()} disabled={generatingCode} className="sb-btn-primary mt-3 w-full">
              {generatingCode ? <Spinner /> : <Plus className="h-4 w-4" />}
              {generatingCode ? "Generating code" : "Protect a computer"}
            </button>
          </div>
        </section>

        {/* Enrollment Drawer */}
        {enrollData && (
          <section className="sb-card-elevated p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="sb-badge border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
                    {enrollData.isRecovery ? "RECOVERY CODE" : "INSTALL CODE"}
                  </span>
                  {detectedPlatform && (
                    <span className="sb-badge text-xs text-sb-fgLight">
                      Detected: <strong className="text-sb-fg">{detectedPlatform.label}</strong>
                    </span>
                  )}
                </div>
                <div className="mt-2.5 font-mono text-xl font-semibold text-sb-fg">
                  {enrollData.code}
                </div>
              </div>
              <button onClick={() => setEnrollData(null)} className="sb-btn-secondary">
                Close
              </button>
            </div>

            {/* Install Method Tabs */}
            <div className="mt-5 border-b border-sb-border">
              <div className="flex w-full rounded-lg border border-sb-border bg-sb-bgAlt p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Install method">
                {(
                  [
                    { id: "agent", label: "Agent Install" },
                    { id: "browser", label: "Browser Backup" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={enrollView === item.id}
                    onClick={() => {
                      setEnrollView(item.id);
                      if (item.id === "browser") void ensureBrowserDevice();
                    }}
                    className={`flex-1 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors sm:flex-none sm:px-4 sm:text-sm ${
                      enrollView === item.id
                        ? "border border-sb-borderStrong bg-sb-surface100 text-sb-fg shadow-sm"
                        : "text-sb-fgMuted hover:text-sb-fg"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {enrollView === "agent" && (
              <>
                {/* Target OS + Architecture Picker */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-sb-border pb-4">
                  <div className="inline-flex rounded-lg border border-sb-border bg-sb-bgAlt p-1" role="tablist" aria-label="Target operating system">
                    {(
                      [
                        { id: "windows", label: "Windows" },
                        { id: "darwin", label: "macOS" },
                        { id: "linux", label: "Linux" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={targetOs === item.id}
                        onClick={() => setTargetOs(item.id)}
                        className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
                          targetOs === item.id
                            ? "border border-sb-borderStrong bg-sb-surface100 text-sb-fg shadow-sm"
                            : "text-sb-fgMuted hover:text-sb-fg"
                        }`}
                      >
                        {item.label}
                        {detectedPlatform?.os === item.id && (
                          <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-sb-brand" />
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center gap-2">
                    <span className="text-sm text-sb-fgMuted">Architecture:</span>
                    <div className="inline-flex rounded-lg border border-sb-border bg-sb-bgAlt p-1">
                      {(
                        [
                          { id: "amd64", label: targetOs === "darwin" ? "Intel (amd64)" : "x64 (amd64)" },
                          { id: "arm64", label: targetOs === "darwin" ? "Apple Silicon (arm64)" : "ARM64 (arm64)" },
                        ] as const
                      ).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setTargetArch(a.id)}
                          className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                            targetArch === a.id
                              ? "border border-sb-borderStrong bg-sb-surface100 text-sb-fg shadow-sm"
                              : "text-sb-fgMuted hover:text-sb-fg"
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {availableBins && (!hasAgentBin || !hasResticBin) && (
                  <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                    The installer package for {targetOs === "darwin" ? "macOS" : targetOs} ({targetArch}) is not currently available on the server. Try another target or contact your administrator.
                  </div>
                )}
              </>
            )}

            {enrollView === "browser" && (
              <div className="mt-5 sb-card bg-sb-bgAlt p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base font-semibold text-sb-fg">
                    Browser Backup (No Install)
                  </div>
                  <span className="font-mono text-xs text-sb-fgMuted">Works in any modern browser</span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-sb-fgLight">
                  Encrypts and uploads files directly from this browser to your Backblaze B2 bucket.
                  No agent, no installation, no background service needed.
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    onClick={() => void quickBackup()}
                    disabled={creatingBrowserDevice}
                    className="sb-btn-primary w-full border-sb-brand bg-sb-brand/90 hover:bg-sb-brand sm:w-auto"
                  >
                    <Upload className="h-4 w-4" /> {creatingBrowserDevice ? "Preparing backup" : "Quick Backup Now"}
                  </button>
                  <button
                    onClick={openRestoreSnapshotPrompt}
                    className="sb-btn-primary w-full border-green-600 bg-green-600 hover:bg-green-700 sm:w-auto"
                  >
                    <Download className="h-4 w-4" /> Quick Restore
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4">
              {targetOs === "windows" ? (
                <div className="sb-card bg-sb-bgAlt p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-base font-semibold text-sb-fg">
                      Windows Installer ({targetArch === "arm64" ? "ARM64" : "x64"})
                    </div>
                    <span className="font-mono text-xs text-sb-fgMuted">{agentBinName}</span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-sb-fgLight">
                    Downloads a pre-configured installer that enrolls this computer and registers the
                    VaultKeep background service (runs silently with no open command window).
                  </p>
                  <a
                    href={`${enrollData.base}/download?code=${enrollData.code}&os=windows&arch=${targetArch}`}
                    className="sb-btn-primary mt-4"
                  >
                    <Download className="h-4 w-4" /> Download Windows Installer ({targetArch})
                  </a>
                </div>
              ) : (
                <div className="sb-card bg-sb-bgAlt p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-base font-semibold text-sb-fg">
                      {targetOs === "darwin" ? "macOS" : "Linux"} Terminal Installer ({targetArch})
                    </div>
                    <span className="font-mono text-xs text-sb-fgMuted">
                      {agentBinName} + {resticBinName}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-sb-fgLight">
                    Verifies OS &amp; CPU architecture automatically and installs the VaultKeep background service.
                  </p>
                  <div className="mt-4 flex min-w-0 items-stretch gap-2">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-sb-border bg-white px-3 py-2.5 font-mono text-xs text-sb-fg sm:px-3.5 sm:text-sm">
                      {unixCmd}
                    </code>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(unixCmd);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="sb-btn-secondary px-3"
                      aria-label="Copy install command"
                    >
                      {copied ? <Check className="h-4 w-4 text-sb-brandText" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Devices & Operations */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-2.5 lg:col-span-4">
            <div className="px-1 text-sm font-semibold uppercase tracking-wider text-sb-fgMuted">
              Devices
            </div>
            {devices.length === 0 ? (
              <div className="sb-card p-6 text-sm text-sb-fgLight">
                No computers enrolled yet. Click &quot;Protect a computer&quot; above to begin.
              </div>
            ) : (
              devices.map((d) => {
                const active = d.id === activeDevice?.id;
                const online = isOnline(d.seen);
                return (
                  <button
                    key={d.id}
                    onClick={() => pickDevice(d)}
                    className={`w-full rounded-lg border p-4 text-left transition-colors ${
                      active
                        ? "border-sb-brand bg-sb-surface100 shadow-sb-card"
                        : "border-sb-border bg-sb-surface100 text-sb-fgLight hover:border-sb-borderStrong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-base font-semibold text-sb-fg">
                        <Laptop className="h-4 w-4 text-sb-brandText" /> {d.name || "Device"}
                      </span>
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-xs font-semibold ${
                          d.suspended
                            ? "border border-red-200 bg-red-50 text-red-700"
                            : online
                            ? "border border-sb-brandBorder bg-sb-brandSurface text-sb-brandText"
                            : "border border-sb-border bg-sb-bgAlt text-sb-fgMuted"
                        }`}
                      >
                        {d.suspended ? "Suspended" : online ? "Online" : "Offline"}
                      </span>
                    </div>
                    <div className="mt-1.5 truncate font-mono text-sm text-sb-fgMuted">
                      {d.folder || "No folder selected"}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="min-w-0 space-y-6 lg:col-span-8">
            {activeDevice ? (
              <>
                <div className="sb-card p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-semibold text-sb-fg">{activeDevice.name}</h2>
                      <p className="mt-0.5 text-sm text-sb-fgMuted">
                        {activeDevice.os} • Last ping{" "}
                        {new Date(activeDevice.seen).toLocaleTimeString()}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <button
                        onClick={() => setActionModal({
                          title: "Automated Agent Backup",
                          phase: "offline",
                          kind: "backup",
                          detail: "Automated scheduled backups via the VaultKeep background agent are coming soon. For now, use \"Quick Backup (Browser)\" to manually encrypt & upload files directly from this browser - no agent installation required.",
                        })}
                        disabled={busy || activeDevice.suspended}
                        className="sb-btn-primary w-full sm:w-auto"
                      >
                        {busy ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
                        {busy ? "Working" : "Back up now (Agent)"}
                      </button>
                      <button
                        onClick={quickBackup}
                        disabled={busy || activeDevice.suspended}
                        className="sb-btn-primary w-full border-sb-brand bg-sb-brand/90 hover:bg-sb-brand sm:w-auto"
                        title="Encrypt & upload files directly from browser (no agent needed)"
                      >
                        {busy ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                        {busy ? "Working" : "Quick Backup (Browser)"}
                      </button>
                      <button
                        onClick={openRestoreSnapshotPrompt}
                        disabled={busy || activeDevice.suspended}
                        className="sb-btn-primary w-full border-green-600 bg-green-600 hover:bg-green-700 sm:w-auto"
                        title="Download & decrypt files from a browser backup snapshot"
                      >
                        {busy ? <Spinner className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                        {busy ? "Working" : "Quick Restore (Browser)"}
                      </button>
                      <button
                        onClick={() => runCmd("verify")}
                        disabled={busy || activeDevice.suspended}
                        className="sb-btn-secondary"
                      >
                        {busy ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <ShieldCheck className="h-4 w-4 text-sb-brandText" />
                        )}
                        Verify SHA-256
                      </button>
                      <button
                        onClick={() => generateCode(activeDevice)}
                        className="sb-btn-secondary"
                      >
                        <RotateCcw className="h-4 w-4" /> Recover
                      </button>
                      <button
                        onClick={() => runCmd("restart")}
                        disabled={busy || activeDevice.suspended}
                        className="sb-btn-secondary"
                        title="Restart the VaultKeep background service on this computer"
                      >
                        <Power className="h-4 w-4" /> Restart agent
                      </button>
                      <button
                        onClick={() => setDeleteConfirmOpen(true)}
                        className="sb-btn-secondary border-red-200 text-red-700 hover:border-red-300 hover:bg-red-50"
                        title="Remove this device so you can reinstall cleanly"
                      >
                        <Trash2 className="h-4 w-4" /> Remove
                      </button>
                    </div>
                  </div>

                  {!isOnline(activeDevice.seen) && !activeDevice.suspended && (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                      <strong className="font-semibold">Agent offline:</strong> Start the VaultKeep service on this machine (run <code className="font-mono font-semibold">vaultkeep start</code> as Administrator on Windows, or <code className="font-mono font-semibold">sudo vaultkeep start</code> on macOS/Linux), or click <strong>Remove</strong> to reinstall.
                    </div>
                  )}

                  <form onSubmit={savePaths} className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="folder-path" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                        Protected folder
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="folder-path"
                          type="text"
                          value={folderInput}
                          onChange={(e) => setFolderInput(e.target.value)}
                          placeholder="C:\ClinicRecords"
                          className="sb-input font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => pickFolderNative("folder")}
                          className="sb-btn-secondary shrink-0 px-3"
                          title="Open local folder picker"
                        >
                          <FolderOpen className="h-4 w-4 text-sb-brandText" /> Browse
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="local-path" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                        Local backup drive (optional)
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="local-path"
                          type="text"
                          value={localInput}
                          onChange={(e) => setLocalInput(e.target.value)}
                          placeholder="E:\VaultKeep"
                          className="sb-input font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => pickFolderNative("local")}
                          className="sb-btn-secondary shrink-0 px-3"
                          title="Open local folder picker"
                        >
                          <FolderOpen className="h-4 w-4 text-sb-brandText" /> Browse
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="interval-select" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                        Automatic backup interval
                      </label>
                      <select
                        id="interval-select"
                        value={intervalInput}
                        onChange={(e) => setIntervalInput(Number(e.target.value))}
                        className="sb-input text-sm"
                      >
                        {INTERVAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end justify-end">
                      <button type="submit" disabled={saving} className="sb-btn-secondary w-full sm:w-auto">
                        {saving && <Spinner />}
                        {saving ? "Saving" : "Save settings"}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="sb-card overflow-hidden">
                  <div className="border-b border-sb-border bg-sb-bgAlt px-6 py-3.5 text-sm font-semibold text-sb-fgLight">
                    Backup &amp; Verification History
                  </div>
                  {deviceRuns.length === 0 ? (
                    <div className="p-8 text-center text-sm text-sb-fgMuted">
                      No snapshots yet. Click Back up now to create your first snapshot.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-sb-border text-sb-fgMuted">
                          <tr>
                            <th className="px-5 py-3.5 font-medium">Status</th>
                            <th className="px-5 py-3.5 font-medium">Type</th>
                            <th className="px-5 py-3.5 font-medium">Detail</th>
                            <th className="px-5 py-3.5 font-medium">Time</th>
                            <th className="px-5 py-3.5 text-right font-medium">Restore</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sb-border">
                          {deviceRuns.map((r) => (
                            <tr key={r.id} className="hover:bg-sb-bgAlt/80">
                              <td className="px-5 py-3.5">
                                {r.ok ? (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-sb-brandText">
                                    <CheckCircle2 className="h-4 w-4" /> Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-sb-err">
                                    <XCircle className="h-4 w-4" /> Failed
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 font-medium capitalize text-sb-fg">{r.kind}</td>
                              <td className="max-w-sm break-words px-5 py-3.5 text-sb-fgLight">
                                <div>{formatRunDetail(r)}</div>
                                {r.kind === "backup" && r.snapshot && (
                                  <div className="mt-1 flex min-w-0 items-center gap-1.5">
                                    <span className="min-w-0 break-all font-mono text-xs text-sb-fgMuted">{r.snapshot}</span>
                                    <button
                                      type="button"
                                      onClick={() => void copySnapshotId(r.snapshot)}
                                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sb-border bg-white text-sb-fgMuted hover:bg-sb-bgAlt hover:text-sb-fg"
                                      aria-label="Copy snapshot ID from history"
                                      title="Copy snapshot ID"
                                    >
                                      {snapshotCopied ? <Check className="h-3.5 w-3.5 text-sb-brandText" /> : <Copy className="h-3.5 w-3.5" />}
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-sb-fgMuted">
                                {new Date(r.at).toLocaleTimeString()}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                {r.kind === "backup" && r.ok && r.snapshot && (
                                  <>
                                    {r.snapshot.startsWith("vk-browser-") ? (
                                      <button
                                        onClick={() => {
                                          quickRestore(r.snapshot);
                                        }}
                                        disabled={busy || activeDevice.suspended}
                                        className="sb-btn-primary bg-green-600 hover:bg-green-700 border-green-600 px-3.5 py-1.5 text-sm"
                                        title="Browser-based quick restore"
                                      >
                                        <Download className="h-4 w-4" /> Quick Restore
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => runCmd("restore", r.snapshot)}
                                        disabled={busy || activeDevice.suspended}
                                        className="sb-btn-primary px-3.5 py-1.5 text-sm"
                                      >
                                        Restore (Agent)
                                      </button>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="sb-card p-12 text-center text-base text-sb-fgMuted">
                Enroll a computer to start protecting your records.
              </div>
            )}
          </div>
        </section>
      </main>
      </div>

      {passphrasePrompt && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-2 backdrop-blur-sm sm:items-center sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="passphrase-dialog-title"
            onKeyDown={(event) => trapDialogFocus(event, () => finishPassphrasePrompt(null))}
            className="sb-card-elevated max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="passphrase-dialog-title" className="text-lg font-semibold text-sb-fg">
                  {passphrasePrompt.mode === "create" ? "Create backup passphrase" : "Enter restore passphrase"}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-sb-fgLight">
                  {passphrasePrompt.mode === "create"
                    ? "This passphrase protects your encryption key. VaultKeep cannot recover it for you."
                    : "Enter the exact passphrase used when this snapshot was created."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => finishPassphrasePrompt(null)}
                className="shrink-0 rounded-md p-1.5 text-sb-fgMuted hover:bg-sb-surface200 hover:text-sb-fg"
                aria-label="Cancel passphrase entry"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label htmlFor="backup-passphrase" className="mt-5 block text-sm font-medium text-sb-fg">
              Passphrase
            </label>
            <div className="mt-1.5 flex min-w-0 gap-2">
              <input
                id="backup-passphrase"
                type={passphraseVisible ? "text" : "password"}
                value={passphrasePrompt.value}
                onChange={(event) => {
                  setPassphraseCopied(false);
                  setPassphrasePrompt((current) => current
                    ? { ...current, value: event.target.value, error: "" }
                    : current);
                }}
                onKeyDown={(event) => event.key === "Enter" && submitPassphrase()}
                autoComplete={passphrasePrompt.mode === "create" ? "new-password" : "current-password"}
                autoFocus
                className="sb-input min-w-0 flex-1 font-mono text-sm"
              />
              <button
                type="button"
                onClick={() => setPassphraseVisible((visible) => !visible)}
                className="sb-btn-secondary shrink-0 px-3"
                aria-label={passphraseVisible ? "Hide passphrase" : "Show passphrase"}
              >
                {passphraseVisible ? "Hide" : "Show"}
              </button>
            </div>

            {passphrasePrompt.error && (
              <p role="alert" className="mt-2 text-sm text-red-700">{passphrasePrompt.error}</p>
            )}

            {passphrasePrompt.mode === "create" && (
              <>
                <div className="mt-3 rounded-lg border border-sb-brandBorder bg-sb-brandSurface p-3">
                  <p className="text-sm font-semibold text-sb-fg">Need help choosing a passphrase?</p>
                  <button
                    type="button"
                    onClick={generateSecurePassphrase}
                    className="sb-btn-primary mt-2 w-full"
                    title="Fill in a random 64-character secure passphrase"
                  >
                    <RefreshCw className="h-4 w-4" /> Suggest a secure passphrase
                  </button>
                  <p className="mt-2 text-xs leading-relaxed text-sb-fgMuted">
                    Creates a random 64-character hex passphrase (256 bits). Save it in a password manager; VaultKeep cannot recover it.
                  </p>
                </div>
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => void copyPassphrase()}
                    disabled={!passphrasePrompt.value}
                    className="sb-btn-secondary w-full"
                  >
                    {passphraseCopied ? <Check className="h-4 w-4 text-sb-brandText" /> : <Copy className="h-4 w-4" />}
                    {passphraseCopied ? "Copied" : "Copy passphrase"}
                  </button>
                </div>
              </>
            )}

            <div className="mt-6 grid grid-cols-1 gap-2 sm:flex sm:justify-end">
              <button type="button" onClick={() => finishPassphrasePrompt(null)} className="sb-btn-secondary w-full sm:w-auto">
                Cancel
              </button>
              <button type="button" onClick={submitPassphrase} className="sb-btn-primary w-full sm:w-auto">
                {passphrasePrompt.mode === "create" ? "Use passphrase" : "Unlock backup"}
              </button>
            </div>
          </section>
        </div>
      )}

      {restoreSnapshotPrompt && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-2 backdrop-blur-sm sm:items-center sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-snapshot-title"
            onKeyDown={(event) => trapDialogFocus(event, () => setRestoreSnapshotPrompt(null))}
            className="sb-card-elevated max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6"
          >
            <h2 id="restore-snapshot-title" className="text-lg font-semibold text-sb-fg">Quick Restore</h2>
            <p className="mt-1 text-sm text-sb-fgLight">Enter the snapshot ID you want to restore.</p>
            <label htmlFor="restore-snapshot-id" className="mt-4 block text-sm font-medium text-sb-fg">Snapshot ID</label>
            <input
              id="restore-snapshot-id"
              type="text"
              value={restoreSnapshotPrompt.value}
              onChange={(event) => setRestoreSnapshotPrompt((current) => current
                ? { ...current, value: event.target.value, error: "" }
                : current)}
              onKeyDown={(event) => event.key === "Enter" && submitRestoreSnapshot()}
              placeholder="vk-browser-…"
              autoComplete="off"
              autoFocus
              className="sb-input mt-1.5 font-mono text-sm"
            />
            {restoreSnapshotPrompt.error && (
              <p role="alert" className="mt-2 text-sm text-red-700">{restoreSnapshotPrompt.error}</p>
            )}
            <div className="mt-6 grid grid-cols-1 gap-2 sm:flex sm:justify-end">
              <button type="button" onClick={() => setRestoreSnapshotPrompt(null)} className="sb-btn-secondary w-full sm:w-auto">
                Cancel
              </button>
              <button type="button" onClick={submitRestoreSnapshot} className="sb-btn-primary w-full sm:w-auto">
                Continue
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Operation Response Modal */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-2 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal={nestedPromptOpen ? undefined : true}
          aria-hidden={nestedPromptOpen ? true : undefined}
          inert={nestedPromptOpen ? true : undefined}
          aria-labelledby="action-modal-title"
        >
          <div ref={actionModalFocusRef} tabIndex={-1} className="sb-card-elevated max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-sb-border pb-4">
              <div className="flex min-w-0 items-start gap-3">
                {actionModal.phase === "running" ? (
                  <Spinner className="h-5 w-5 text-sb-brandText" />
                ) : actionModal.phase === "offline" ? (
                  <AlertTriangle className="h-5 w-5 text-sb-warn" />
                ) : actionModal.ok ? (
                  <CheckCircle2 className="h-5 w-5 text-sb-brandText" />
                ) : (
                  <XCircle className="h-5 w-5 text-sb-err" />
                )}
                <h3 id="action-modal-title" className="min-w-0 break-words text-lg font-semibold text-sb-fg">
                  {actionModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopPolling();
                  setBusy(false);
                  setActionModal(null);
                }}
                className="rounded-md p-1.5 text-sb-fgMuted hover:bg-sb-surface200 hover:text-sb-fg"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-sb-fgLight">
              <p>{actionModal.detail}</p>

              {(actionModal.snapshot || typeof actionModal.ms === "number") && (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-sb-border bg-sb-bgAlt p-3.5 text-xs sm:grid-cols-2">
                  {actionModal.snapshot && (
                    <div className="min-w-0">
                      <div className="text-sb-fgMuted">Snapshot</div>
                      <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 break-all font-mono font-semibold text-sb-fg">{actionModal.snapshot}</span>
                        <button
                          type="button"
                          onClick={() => void copySnapshotId(actionModal.snapshot!)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-sb-border bg-white text-sb-fgMuted hover:bg-sb-bgAlt hover:text-sb-fg"
                          aria-label={snapshotCopied ? "Snapshot ID copied" : "Copy snapshot ID"}
                          title="Copy snapshot ID"
                        >
                          {snapshotCopied ? <Check className="h-4 w-4 text-sb-brandText" /> : <Copy className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  )}
                  {typeof actionModal.ms === "number" && (
                    <div>
                      <div className="text-sb-fgMuted">Duration</div>
                      <div className="mt-0.5 font-mono font-semibold text-sb-fg">
                        {(actionModal.ms / 1000).toFixed(2)}s
                      </div>
                    </div>
                  )}
                </div>
              )}

              {actionModal.phase === "offline" && (
                <div className="rounded-lg border border-sb-border bg-sb-bgAlt p-4 text-xs text-sb-fgLight">
                  <div className="font-semibold text-sb-fg">Quick reconnect steps:</div>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      Windows: Open Command Prompt as Administrator and run <code className="font-mono font-semibold text-sb-fg">vaultkeep start</code> (or restart the PC).
                    </li>
                    <li>
                      macOS / Linux: Run <code className="font-mono font-semibold text-sb-fg">sudo vaultkeep start</code> in Terminal.
                    </li>
                    <li>
                      If the agent was uninstalled, click <strong>Remove</strong> and run a new install code.
                    </li>
                  </ul>
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-1 gap-2 sm:flex sm:justify-end">
              {actionModal.phase === "offline" && (
                <button
                  type="button"
                  onClick={() => {
                    setActionModal(null);
                    setDeleteConfirmOpen(true);
                  }}
                  className="sb-btn-secondary border-red-200 text-red-700 hover:bg-red-50"
                >
                  Remove &amp; Reinstall
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopPolling();
                  setBusy(false);
                  setActionModal(null);
                }}
                className="sb-btn-primary"
              >
                {actionModal.phase === "running" ? "Run in background" : "Done"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GUI Folder Picker Modal */}
      {browseOpen && activeDevice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="browse-modal-title"
        >
          <div className="sb-card-elevated flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden sm:max-h-[85vh]">
            <div className="flex items-center justify-between gap-3 border-b border-sb-border px-4 py-3 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h3 id="browse-modal-title" className="break-words text-base font-semibold text-sb-fg">
                  Select {browseTargetField === "folder" ? "Protected Folder" : "Local Backup Drive"} on {activeDevice.name}
                </h3>
                <p className="mt-0.5 break-all font-mono text-xs text-sb-fgMuted">
                  {browsePath || "Drives & root folders"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBrowseOpen(false)}
                className="rounded-md p-1.5 text-sb-fgMuted hover:bg-sb-surface200 hover:text-sb-fg"
                aria-label="Close folder picker"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-sb-border bg-sb-bgAlt px-4 py-2.5 sm:px-6">
              <button
                type="button"
                onClick={() => loadDirectory("")}
                disabled={browseLoading}
                className="sb-btn-secondary px-3 py-1 text-xs"
              >
                Drives / Root
              </button>
              {browsePath && (
                <button
                  type="button"
                  onClick={() => loadDirectory(browseParent)}
                  disabled={browseLoading}
                  className="sb-btn-secondary px-3 py-1 text-xs"
                >
                  <ChevronUp className="h-3.5 w-3.5" /> Up
                </button>
              )}
              {browseQuick && browseQuick !== browsePath && (
                <button
                  type="button"
                  onClick={() => loadDirectory(browseQuick)}
                  disabled={browseLoading}
                  className="sb-btn-secondary px-3 py-1 text-xs"
                >
                  Users / Home
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              {browseLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-sb-fgMuted">
                  <Spinner className="h-4 w-4" /> Loading folders from {activeDevice.name}...
                </div>
              ) : browseError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                  {browseError}
                </div>
              ) : browseDirs.length === 0 ? (
                <div className="py-10 text-center text-sm text-sb-fgMuted">
                  No subfolders inside this directory. You can still select this folder below.
                </div>
              ) : (
                <div className="divide-y divide-sb-border rounded-lg border border-sb-border">
                  {browseDirs.map((dirPath) => (
                    <button
                      key={dirPath}
                      type="button"
                      onClick={() => loadDirectory(dirPath)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-sb-fg transition-colors hover:bg-sb-bgAlt"
                    >
                      <FolderOpen className="h-4 w-4 shrink-0 text-sb-brandText" />
                      <span className="truncate font-mono">{dirPath}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-sb-border bg-sb-bgAlt px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="break-all font-mono text-xs text-sb-fgLight">
                Selected: <strong className="text-sb-fg">{browsePath || "Open a folder above"}</strong>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:flex">
                <button type="button" onClick={() => setBrowseOpen(false)} className="sb-btn-secondary w-full sm:w-auto">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmBrowseSelection}
                  disabled={!browsePath || browseLoading}
                  className="sb-btn-primary w-full sm:w-auto"
                >
                  Use this folder
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Reinstall Confirmation Modal */}
      {deleteConfirmOpen && activeDevice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="sb-card-elevated max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6">
            <h3 id="delete-modal-title" className="text-lg font-semibold text-sb-fg">
              Remove {activeDevice.name}?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-sb-fgLight">
              This removes the device registration and history from your dashboard so you can install
              a fresh agent. Encrypted snapshots already stored in your Backblaze B2 bucket are not deleted.
            </p>
            <div className="mt-6 grid grid-cols-1 gap-2 sm:flex sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="sb-btn-secondary w-full sm:w-auto"
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteDevice}
                disabled={deleting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-red-300 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 sm:w-auto"
              >
                {deleting && <Spinner className="h-4 w-4" />}
                {deleting ? "Removing" : "Remove device"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Quick Start Modal */}
      {quickStartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quickstart-modal-title"
        >
          <div className="sb-card-elevated max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6">
            <h3 id="quickstart-modal-title" className="text-lg font-semibold text-sb-fg">
              Quick Start (Browser Backup)
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-sb-fgLight">
              Create a device to start encrypting and uploading files directly from this browser.
              No agent installation required.
            </p>
            <input
              type="text"
              value={quickStartName}
              onChange={(e) => setQuickStartName(e.target.value)}
              placeholder="Device name (e.g., My Laptop, Office PC)"
              className="sb-input mt-4"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && quickStartName.trim() && confirmQuickStart(quickStartName.trim())}
            />
            <div className="mt-6 grid grid-cols-1 gap-2 sm:flex sm:justify-end">
              <button
                type="button"
                onClick={() => { setQuickStartOpen(false); setQuickStartName(""); }}
                className="sb-btn-secondary w-full sm:w-auto"
                disabled={generatingCode}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { if (quickStartName.trim()) confirmQuickStart(quickStartName.trim()); }}
                disabled={generatingCode || !quickStartName.trim()}
                className="sb-btn-primary w-full sm:w-auto"
              >
                {generatingCode && <Spinner className="h-4 w-4" />}
                {generatingCode ? "Creating" : "Create Device"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Hidden file inputs for native folder picker fallback */}
    <input
      ref={folderPickerRef}
      type="file"
      webkitdirectory="webkitdirectory"
      multiple
      style={{ display: "none" }}
      onChange={(e) => handleWebkitDirectoryPick("folder", e)}
    />
    <input
      ref={localPickerRef}
      type="file"
      webkitdirectory="webkitdirectory"
      multiple
      style={{ display: "none" }}
      onChange={(e) => handleWebkitDirectoryPick("local", e)}
    />
  </div>
  );
}
