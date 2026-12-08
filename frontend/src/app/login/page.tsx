"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Lock } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { BrandMark } from "@/components/Navbar";
import { Skeleton, Spinner } from "@/components/Loading";

function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [org, setOrg] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (params.get("mode") === "signup") setMode("signup");
  }, [params]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === "signup") {
        if (!agreed) throw new Error("Accept the NDPA 2023 agreement to continue.");
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { org: org.trim() || "SME Workspace" } },
        });
        if (signUpErr) throw signUpErr;
        if (signUpData.user && !signUpData.session) {
          setNotice(`Confirmation email requested for ${email}. Supabase's built-in sender is limited to 2 emails per hour and only delivers to project team addresses. Configure custom SMTP in Supabase Authentication settings for regular signups.`);
          return;
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) throw signInErr;
      }

      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("admin")
          .eq("id", userData.user.id)
          .single();

        router.push(profile?.admin ? "/admin" : "/dashboard");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Authentication failed";
      setError(/email rate limit exceeded|over_email_send_rate_limit/i.test(message)
        ? "Supabase's built-in email sender is limited to 2 messages per hour. Wait for the limit to reset, or configure custom SMTP in Supabase Dashboard > Authentication > SMTP Settings. The built-in sender only delivers to project team members."
        : message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-6 py-10 md:grid-cols-12">
      <div className="flex flex-col justify-between rounded-hero border border-emerald-200 bg-[#eaf7f0] p-8 text-vk-ink md:col-span-5">
        <div>
          <span className="vk-pill-badge border border-emerald-800/20 bg-white text-vk-teal">
            ZERO-KNOWLEDGE VAULT
          </span>
          <h1 className="mt-5 text-2xl font-bold tracking-tight sm:text-3xl">
            Verified backups in minutes.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-vk-ink">
            Client-side encryption keeps your keys on your machines. Every restore is
            verified via SHA-256.
          </p>
        </div>

        <div className="mt-10 space-y-2.5 border-t border-emerald-900/15 pt-5 text-xs font-medium text-vk-ink">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-vk-teal" />
            <span>Automatic SHA-256 restore checks</span>
          </div>
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-vk-teal" />
            <span>NDPA 2023 compliant metadata trail</span>
          </div>
        </div>
      </div>

      {/* Right Clean White / Stone Form Card */}
      <div className="vk-panel flex flex-col justify-center p-8 md:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 inline-flex rounded-pill bg-white p-1 border border-vk-border">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-pill px-5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "login" ? "bg-vk-teal text-white" : "text-vk-muted hover:text-vk-ink"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-pill px-5 py-1.5 text-xs font-semibold transition-colors ${
                mode === "signup" ? "bg-vk-teal text-white" : "text-vk-muted hover:text-vk-ink"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-vk-muted">
                  Business name
                </label>
                <input
                  type="text"
                  required
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="Sunrise Clinic"
                  className="vk-input"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-vk-muted">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.ng"
                className="vk-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-vk-muted">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="vk-input"
              />
            </div>

            {mode === "signup" && (
              <label className="flex items-start gap-2.5 rounded-xl bg-white p-3.5 text-xs text-vk-muted border border-vk-border">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 accent-[#163b2b]"
                />
                <span>
                  I authorize VaultKeep NG to process backup metadata under the{" "}
                  <strong className="text-vk-ink">NDPA 2023</strong>. Encryption keys remain
                  solely on our devices.
                </span>
              </label>
            )}

            {error && (
              <div role="alert" className="rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900">
                {error}
                {/email rate limit exceeded|over_email_send_rate_limit/i.test(error) && (
                  <a
                    className="mt-2 block font-semibold underline underline-offset-2"
                    href="https://supabase.com/docs/guides/auth/auth-smtp"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Supabase custom SMTP setup
                  </a>
                )}
              </div>
            )}

            {notice && (
              <div role="status" className="rounded-md border border-emerald-700 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-950">
                {notice}
              </div>
            )}
                  className="mt-0.5 accent-[#237a57]"

            <button type="submit" disabled={loading} className="vk-btn-lime w-full py-2.5">
              {loading ? (
                <>
                  <Spinner />
                  {mode === "login" ? "Signing in" : "Creating workspace"}
                </>
              ) : mode === "login" ? "Sign in" : "Create workspace"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/">
          <BrandMark />
        </Link>
        <Link href="/" className="text-xs font-medium text-vk-muted hover:text-vk-ink">
          Back to home
        </Link>
      </header>
      <Suspense
        fallback={
          <div className="mx-auto grid max-w-5xl gap-8 px-6 py-10 md:grid-cols-12" aria-label="Loading sign in form">
            <Skeleton className="h-72 md:col-span-5" />
            <div className="vk-panel space-y-4 p-8 md:col-span-7">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        }
      >
        <AuthForm />
      </Suspense>
    </div>
  );
}
