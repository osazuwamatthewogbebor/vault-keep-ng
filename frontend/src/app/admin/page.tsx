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
    <div className="min-h-screen bg-sb-bgAlt text-sb-fg">
      <Navbar orgName={me?.org || "Admin"} isAdmin loggedIn />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-16 sm:px-6">
        <div className="sb-card flex items-center justify-between px-5 py-3.5 text-sm text-sb-fgLight">
          <span className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-sb-brandText" />
            Metadata only: client encryption keys and file contents never reach VaultKeep.
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-sb-brandText">
            <span className="h-2 w-2 rounded-full bg-sb-brand" />
            Live
          </span>
        </div>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="sb-card p-6">
            <div className="text-sm font-medium text-sb-fgMuted">Businesses</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-sb-fg sm:text-4xl">{tenants.length}</div>
          </div>
          <div className="sb-card p-6">
            <div className="text-sm font-medium text-sb-fgMuted">Enrolled Devices</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-sb-fg sm:text-4xl">{devices.length}</div>
          </div>
          <div className="sb-card p-6">
            <div className="text-sm font-medium text-sb-fgMuted">Silent &gt; 24h</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-sb-fg sm:text-4xl">{staleCount}</div>
          </div>
        </section>

        <section className="sb-card overflow-hidden">
          <div className="border-b border-sb-border bg-sb-bgAlt px-6 py-3.5 text-sm font-semibold text-sb-fgLight">
            All Tenant Devices
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-sb-border text-sb-fgMuted">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Business</th>
                  <th className="px-5 py-3.5 font-medium">Device</th>
                  <th className="px-5 py-3.5 font-medium">OS</th>
                  <th className="px-5 py-3.5 font-medium">Last Ping</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sb-border">
                {devices.map((d) => {
                  const stale = new Date(d.seen).getTime() < staleCutoff;
                  return (
                    <tr key={d.id} className="hover:bg-sb-bgAlt/80">
                      <td className="px-5 py-3.5 font-semibold text-sb-fg">
                        {tenantNames.get(d.user_id) || "Workspace"}
                      </td>
                      <td className="px-5 py-3.5 text-sb-fgLight">{d.name}</td>
                      <td className="px-5 py-3.5 text-sb-fgMuted">{d.os}</td>
                      <td className="px-5 py-3.5 text-sb-fgMuted">
                        {new Date(d.seen).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5">
                        {d.suspended ? (
                          <span className="rounded-pill border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                            Suspended
                          </span>
                        ) : stale ? (
                          <span className="rounded-pill border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                            Silent
                          </span>
                        ) : (
                          <span className="rounded-pill border border-sb-brandBorder bg-sb-brandSurface px-2.5 py-0.5 text-xs font-semibold text-sb-brandText">
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => toggleSuspend(d.id)}
                          disabled={toggling === d.id}
                          className="sb-btn-secondary px-3.5 py-1.5 text-sm"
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

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="sb-card overflow-hidden">
            <div className="border-b border-sb-border bg-sb-bgAlt px-6 py-3.5 text-sm font-semibold text-sb-fgLight">
              Recent Runs
            </div>
            <div className="divide-y divide-sb-border text-sm">
              {runs.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    {r.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-sb-brandText" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-sb-err" />
                    )}
                    <span className="font-medium capitalize text-sb-fg">{r.kind}</span>
                    <span className="text-sb-fgLight">{r.detail}</span>
                  </div>
                  <span className="shrink-0 text-sb-fgMuted">
                    {new Date(r.at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="sb-card overflow-hidden">
            <div className="border-b border-sb-border bg-sb-bgAlt px-6 py-3.5 text-sm font-semibold text-sb-fgLight">
              Audit Log
            </div>
            <div className="divide-y divide-sb-border text-sm">
              {audits.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <span className="text-sb-fgLight">{a.what}</span>
                  <span className="shrink-0 text-sb-fgMuted">
                    {new Date(a.at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
