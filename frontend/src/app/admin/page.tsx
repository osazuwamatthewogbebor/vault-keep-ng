"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Lock } from "lucide-react";
import Navbar from "@/components/Navbar";
import { DashboardSkeleton, Spinner } from "@/components/Loading";
import { supabase, apiCall } from "@/lib/supabase";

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
  suspended: boolean;
  seen: string;
}

interface Run {
  id: number;
  at: string;
  kind: string;
  ok: boolean;
  detail: string;
}

interface Audit {
  id: number;
  at: string;
  user_id: string | null;
  what: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [tenants, setTenants] = useState<Profile[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [audits, setAudits] = useState<Audit[]>([]);
  const [toggling, setToggling] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

    if (!prof?.admin) {
      router.push("/dashboard");
      return;
    }
    setMe(prof);

    const [tRes, dRes, rRes, aRes] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("devices").select("*").order("seen", { ascending: false }),
      supabase.from("runs").select("*").order("id", { ascending: false }).limit(30),
      supabase.from("audit").select("*").order("id", { ascending: false }).limit(30),
    ]);

    setTenants((tRes.data || []) as Profile[]);
    setDevices((dRes.data || []) as Device[]);
    setRuns((rRes.data || []) as Run[]);
    setAudits((aRes.data || []) as Audit[]);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    loadAll();
    const ch = supabase
      .channel("vk-admin-stream")
      .on("postgres_changes", { event: "*", schema: "public", table: "devices" }, loadAll)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "runs" }, loadAll)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit" }, loadAll)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  async function toggleSuspend(deviceId: string) {
    setToggling(deviceId);
    try {
      await apiCall("/api/suspend", { device: deviceId });
      await loadAll();
    } finally {
      setToggling(null);
    }
  }

  if (loading) {
    return <DashboardSkeleton admin />;
  }

  const staleCutoff = Date.now() - 24 * 60 * 60 * 1000;
  const staleCount = devices.filter((d) => new Date(d.seen).getTime() < staleCutoff).length;
  const tenantNames = new Map(tenants.map((t) => [t.id, t.org || t.id.slice(0, 8)]));

  return (
    <div className="min-h-screen bg-white text-vk-ink">
      <Navbar orgName={me?.org || "Admin"} isAdmin loggedIn />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 sm:px-6">
        {/* Zero-Knowledge Notice */}
        <div className="flex items-center justify-between rounded-2xl bg-vk-stone px-5 py-3 text-xs text-vk-muted">
          <span className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-vk-teal" />
            Metadata only — client encryption keys and file contents never reach VaultKeep.
          </span>
          <span className="font-semibold text-vk-teal">Live</span>
        </div>

        {/* 3 Clean Metric Cards */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-card bg-vk-teal p-6 text-white">
            <div className="text-xs text-white/75">Businesses</div>
            <div className="mt-2 text-3xl font-bold">{tenants.length}</div>
          </div>
          <div className="rounded-card bg-vk-sage p-6 text-vk-ink">
            <div className="text-xs text-vk-ink/70">Enrolled Devices</div>
            <div className="mt-2 text-3xl font-bold">{devices.length}</div>
          </div>
          <div className="rounded-card bg-vk-stone p-6 text-vk-ink">
            <div className="text-xs text-vk-muted">Silent &gt; 24h</div>
            <div className="mt-2 text-3xl font-bold">{staleCount}</div>
          </div>
        </section>

        {/* Tenant Devices Table */}
        <section className="overflow-hidden rounded-card border border-vk-border bg-white">
          <div className="border-b border-vk-border bg-vk-stone px-6 py-3.5 text-xs font-semibold text-vk-muted">
            All Tenant Devices
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-vk-border text-vk-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Business</th>
                  <th className="px-5 py-3 font-medium">Device</th>
                  <th className="px-5 py-3 font-medium">OS</th>
                  <th className="px-5 py-3 font-medium">Last Ping</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vk-border">
                {devices.map((d) => {
                  const stale = new Date(d.seen).getTime() < staleCutoff;
                  return (
                    <tr key={d.id}>
                      <td className="px-5 py-3.5 font-semibold">
                        {tenantNames.get(d.user_id) || "Workspace"}
                      </td>
                      <td className="px-5 py-3.5">{d.name}</td>
                      <td className="px-5 py-3.5 text-vk-muted">{d.os}</td>
                      <td className="px-5 py-3.5 text-vk-muted">
                        {new Date(d.seen).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5">
                        {d.suspended ? (
                          <span className="rounded-pill bg-red-50 px-2.5 py-0.5 font-semibold text-vk-err">
                            Suspended
                          </span>
                        ) : stale ? (
                          <span className="rounded-pill bg-amber-50 px-2.5 py-0.5 font-semibold text-vk-warn">
                            Silent
                          </span>
                        ) : (
                          <span className="rounded-pill bg-vk-sage px-2.5 py-0.5 font-semibold text-vk-teal">
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => toggleSuspend(d.id)}
                          disabled={toggling === d.id}
                          className="vk-btn-outline py-1 px-3 text-xs"
                        >
                          {toggling === d.id && <Spinner />}
                          {d.suspended ? "Reactivate" : "Suspend"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Global Runs & Audit Trail */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="overflow-hidden rounded-card border border-vk-border bg-white">
            <div className="border-b border-vk-border bg-vk-stone px-6 py-3.5 text-xs font-semibold text-vk-muted">
              Recent Runs
            </div>
            <div className="divide-y divide-vk-border text-xs">
              {runs.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    {r.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-vk-ok" />
                    ) : (
                      <XCircle className="h-4 w-4 text-vk-err" />
                    )}
                    <span className="font-medium capitalize">{r.kind}</span>
                    <span className="text-vk-muted">{r.detail}</span>
                  </div>
                  <span className="text-vk-muted">{new Date(r.at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-card border border-vk-border bg-white">
            <div className="border-b border-vk-border bg-vk-stone px-6 py-3.5 text-xs font-semibold text-vk-muted">
              Audit Log
            </div>
            <div className="divide-y divide-vk-border text-xs">
              {audits.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-5 py-3">
                  <span>{a.what}</span>
                  <span className="text-vk-muted">{new Date(a.at).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
