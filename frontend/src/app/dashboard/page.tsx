"use client";

import { useEffect, useState, useCallback } from "react";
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
} from "lucide-react";
import Navbar from "@/components/Navbar";
import { DashboardSkeleton, Spinner } from "@/components/Loading";
import { supabase, apiCall, API_URL } from "@/lib/supabase";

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
  suspended: boolean;
  seen: string;
}

interface Run {
  id: number;
  device_id: string;
  at: string;
  kind: "backup" | "verify" | "restore";
  ok: boolean;
  snapshot: string;
  ms: number;
  detail: string;
}

export default function ClientDashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");

  const [folderInput, setFolderInput] = useState("");
  const [localInput, setLocalInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);

  const [enrollData, setEnrollData] = useState<{
    code: string;
    base: string;
    isRecovery: boolean;
    deviceName?: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const flash = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    setTimeout(() => setNotice(null), 4500);
  };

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
        return active.id;
      });

      const { data: runRows } = await supabase
        .from("runs")
        .select("*")
        .in(
          "device_id",
          list.map((d) => d.id)
        )
        .order("id", { ascending: false })
        .limit(30);

      setRuns((runRows || []) as Run[]);
    } else {
      setRuns([]);
    }
    setLoading(false);
  }, [router]);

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
      : 100;

  function pickDevice(d: Device) {
    setSelectedId(d.id);
    setFolderInput(d.folder || "");
    setLocalInput(d.local || "");
  }

  async function generateCode(recoveryDevice?: Device) {
    setGeneratingCode(true);
    try {
      const res = await apiCall("/api/code", recoveryDevice ? { device: recoveryDevice.id } : {});
      setEnrollData({
        code: res.code,
        base: res.base || API_URL,
        isRecovery: !!recoveryDevice,
        deviceName: recoveryDevice?.name,
      });
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Failed to generate code");
    } finally {
      setGeneratingCode(false);
    }
  }

  async function savePaths(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDevice) return;
    setSaving(true);
    try {
      await apiCall("/api/settings", {
        device: activeDevice.id,
        folder: folderInput.trim(),
        local: localInput.trim(),
      });
      flash(true, "Paths saved");
      loadAll();
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function runCmd(kind: "backup" | "verify" | "restore", snapshot = "") {
    if (!activeDevice) return;
    setBusy(true);
    try {
      await apiCall("/api/command", { device: activeDevice.id, kind, snapshot });
      flash(true, `${kind} queued`);
    } catch (e: unknown) {
      flash(false, e instanceof Error ? e.message : "Command failed");
    } finally {
      setBusy(false);
    }
  }

  const isOnline = (seen: string) => Date.now() - new Date(seen).getTime() < 3 * 60 * 1000;
  const unixCmd = enrollData
    ? `curl -fsSL ${enrollData.base}/install.sh?code=${enrollData.code} | sudo sh`
    : "";

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="min-h-screen bg-white text-vk-ink">
      <Navbar orgName={profile?.org} isAdmin={profile?.admin} loggedIn />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 sm:px-6">
        {notice && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-medium ${
              notice.ok ? "bg-vk-sage text-vk-ink" : "bg-red-50 text-vk-err"
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Top Summary Strip matching Netgo Card Aesthetic */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-card bg-vk-teal p-6 text-white">
            <div className="text-xs text-white/75">Recovery Confidence</div>
            <div className="mt-2 text-3xl font-bold">{confidence}%</div>
            <div className="mt-1 text-xs text-vk-lime">
              {verifyRuns.length === 0
                ? "Ready for first SHA-256 check"
                : `${verifyRuns.filter((r) => r.ok).length}/${verifyRuns.length} verified`}
            </div>
          </div>

          <div className="rounded-card bg-vk-sage p-6 text-vk-ink">
            <div className="text-xs text-vk-ink/70">Protected Devices</div>
            <div className="mt-2 text-3xl font-bold">{devices.length}</div>
            <div className="mt-1 text-xs text-vk-ink/75">
              {devices.filter((d) => isOnline(d.seen)).length} online now
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-card bg-vk-stone p-6">
            <div className="text-xs text-vk-muted">New Endpoint</div>
            <button onClick={() => generateCode()} disabled={generatingCode} className="vk-btn-lime mt-3 w-full">
              {generatingCode ? <Spinner /> : <Plus className="h-4 w-4" />}
              {generatingCode ? "Generating code" : "Protect a computer"}
            </button>
          </div>
        </section>

        {/* Enrollment Drawer */}
        {enrollData && (
          <section className="rounded-card bg-vk-stone p-6">
            <div className="flex items-center justify-between">
              <div>
                <span className="vk-pill-badge bg-white text-vk-teal">
                  {enrollData.isRecovery ? "RECOVERY CODE" : "INSTALL CODE"}
                </span>
                <div className="mt-2 font-mono text-lg font-bold text-vk-ink">
                  {enrollData.code}
                </div>
              </div>
              <button onClick={() => setEnrollData(null)} className="vk-btn-outline">
                Close
              </button>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl bg-white p-5">
                <div className="text-sm font-bold">Windows</div>
                <p className="mt-1 text-xs text-vk-muted">
                  Download and run the installer. It enrolls automatically.
                </p>
                <a
                  href={`${enrollData.base}/download?code=${enrollData.code}`}
                  className="vk-btn-lime mt-4"
                >
                  <Download className="h-4 w-4" /> Download .exe
                </a>
              </div>

              <div className="rounded-2xl bg-white p-5">
                <div className="text-sm font-bold">macOS / Linux</div>
                <p className="mt-1 text-xs text-vk-muted">Run once in Terminal.</p>
                <div className="mt-4 flex items-center gap-2">
                  <code className="flex-1 overflow-x-auto rounded-xl bg-vk-stone px-3 py-2 font-mono text-xs">
                    {unixCmd}
                  </code>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(unixCmd);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="vk-btn-outline px-3"
                  >
                    {copied ? <Check className="h-4 w-4 text-vk-ok" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Devices & Operations */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Left Device Selector */}
          <div className="space-y-2.5 lg:col-span-4">
            <div className="px-1 text-xs font-semibold text-vk-muted">Devices</div>
            {devices.length === 0 ? (
              <div className="rounded-card bg-vk-stone p-6 text-xs text-vk-muted">
                No computers enrolled yet.
              </div>
            ) : (
              devices.map((d) => {
                const active = d.id === activeDevice?.id;
                const online = isOnline(d.seen);
                return (
                  <button
                    key={d.id}
                    onClick={() => pickDevice(d)}
                    className={`w-full rounded-2xl p-4 text-left transition-colors ${
                      active
                        ? "bg-vk-teal text-white"
                        : "bg-vk-stone text-vk-ink hover:bg-vk-sage/50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-sm font-bold">
                        <Laptop className="h-4 w-4" /> {d.name || "Device"}
                      </span>
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                          d.suspended
                            ? "bg-red-500/20 text-red-200"
                            : online
                            ? active
                              ? "bg-vk-lime text-vk-ink"
                              : "bg-vk-sage text-vk-teal"
                            : "bg-black/10 opacity-70"
                        }`}
                      >
                        {d.suspended ? "Suspended" : online ? "Online" : "Offline"}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 truncate text-xs ${
                        active ? "text-white/75" : "text-vk-muted"
                      }`}
                    >
                      {d.folder || "No folder selected"}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Device Controls & Runs */}
          <div className="space-y-6 lg:col-span-8">
            {activeDevice ? (
              <>
                <div className="rounded-card bg-vk-stone p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold">{activeDevice.name}</h2>
                      <p className="text-xs text-vk-muted">
                        {activeDevice.os} • Last ping{" "}
                        {new Date(activeDevice.seen).toLocaleTimeString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => runCmd("backup")}
                        disabled={busy || activeDevice.suspended}
                        className="vk-btn-lime"
                      >
                        {busy ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
                        {busy ? "Working" : "Back up now"}
                      </button>
                      <button
                        onClick={() => runCmd("verify")}
                        disabled={busy || activeDevice.suspended}
                        className="vk-btn-outline"
                      >
                        {busy ? <Spinner className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5 text-vk-teal" />}
                        {busy ? "Working" : "Verify SHA-256"}
                      </button>
                      <button
                        onClick={() => generateCode(activeDevice)}
                        className="vk-btn-outline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Recover
                      </button>
                    </div>
                  </div>

                  <form onSubmit={savePaths} className="mt-5 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-vk-muted">Protected folder</label>
                      <input
                        type="text"
                        value={folderInput}
                        onChange={(e) => setFolderInput(e.target.value)}
                        placeholder="C:\ClinicRecords"
                        className="vk-input font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-vk-muted">
                        Local backup drive (optional)
                      </label>
                      <input
                        type="text"
                        value={localInput}
                        onChange={(e) => setLocalInput(e.target.value)}
                        placeholder="E:\VaultKeep"
                        className="vk-input font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button type="submit" disabled={saving} className="vk-btn-outline">
                        {saving && <Spinner />}
                        {saving ? "Saving" : "Save paths"}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Snapshots & Verification History */}
                <div className="overflow-hidden rounded-card border border-vk-border bg-white">
                  <div className="border-b border-vk-border bg-vk-stone px-6 py-3.5 text-xs font-semibold text-vk-muted">
                    Backup &amp; Verification History
                  </div>
                  {deviceRuns.length === 0 ? (
                    <div className="p-8 text-center text-xs text-vk-muted">
                      No snapshots yet. Click Back up now to create your first snapshot.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-vk-border text-vk-muted">
                          <tr>
                            <th className="px-5 py-3 font-medium">Status</th>
                            <th className="px-5 py-3 font-medium">Type</th>
                            <th className="px-5 py-3 font-medium">Detail</th>
                            <th className="px-5 py-3 font-medium">Time</th>
                            <th className="px-5 py-3 text-right font-medium">Restore</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-vk-border">
                          {deviceRuns.map((r) => (
                            <tr key={r.id}>
                              <td className="px-5 py-3.5">
                                {r.ok ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-vk-ok">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-vk-err">
                                    <XCircle className="h-3.5 w-3.5" /> Failed
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 capitalize font-medium">{r.kind}</td>
                              <td className="px-5 py-3.5 text-vk-muted">{r.detail || r.snapshot}</td>
                              <td className="px-5 py-3.5 text-vk-muted">
                                {new Date(r.at).toLocaleTimeString()}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                {r.kind === "backup" && r.ok && r.snapshot && (
                                  <button
                                    onClick={() => runCmd("restore", r.snapshot)}
                                    disabled={busy || activeDevice.suspended}
                                    className="vk-btn-lime py-1 px-3 text-xs"
                                  >
                                    Restore
                                  </button>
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
              <div className="rounded-card bg-vk-stone p-12 text-center text-sm text-vk-muted">
                Enroll a computer to start protecting your records.
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
