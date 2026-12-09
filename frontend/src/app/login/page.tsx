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
          setNotice(
            `Check your inbox (${email}) for a confirmation link to activate your workspace.`,
          );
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
      setError(
        /email rate limit exceeded|over_email_send_rate_limit/i.test(message)
          ? "Too many confirmation emails were requested recently. Please wait a few minutes and try again."
          : message,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-12">
      <div className="sb-card-elevated flex flex-col justify-between bg-sb-bgAlt p-8 md:col-span-5">
        <div>
          <span className="sb-badge border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
            <span className="h-2 w-2 rounded-full bg-sb-brand" />
            ZERO-KNOWLEDGE VAULT
          </span>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-sb-fg sm:text-3xl">
            Verified backups in minutes.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-sb-fgLight">
            Client-side AES-256 encryption keeps keys on your machines. Every restore is verified
            automatically via SHA-256.
          </p>
        </div>

        <div className="mt-10 space-y-3 border-t border-sb-border pt-5 text-sm font-medium text-sb-fgLight">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-sb-brandText" />
            <span>Automatic SHA-256 restore checks</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-sb-brandText" />
            <span>NDPA 2023 compliant metadata trail</span>
          </div>
        </div>
      </div>

      <div className="sb-card-elevated flex flex-col justify-center p-8 md:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 inline-flex rounded-lg border border-sb-border bg-sb-bgAlt p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
                mode === "login"
                  ? "border border-sb-borderStrong bg-sb-surface100 text-sb-fg shadow-sm"
                  : "text-sb-fgMuted hover:text-sb-fg"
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
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
                mode === "signup"
                  ? "border border-sb-borderStrong bg-sb-surface100 text-sb-fg shadow-sm"
                  : "text-sb-fgMuted hover:text-sb-fg"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label htmlFor="org-input" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                  Business name
                </label>
                <input
                  id="org-input"
                  type="text"
                  required
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="Sunrise Clinic"
                  className="sb-input"
                />
              </div>
            )}

            <div>
              <label htmlFor="email-input" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                Email
              </label>
              <input
                id="email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.ng"
                className="sb-input"
              />
            </div>

            <div>
              <label htmlFor="password-input" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
                Password
              </label>
              <input
                id="password-input"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="sb-input"
              />
            </div>

            {mode === "signup" && (
              <label className="flex items-start gap-2.5 rounded-lg border border-sb-border bg-sb-bgAlt p-3.5 text-sm text-sb-fgLight">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 accent-[#006239]"
                />
                <span>
                  I authorize VaultKeep NG to process backup metadata under the{" "}
                  <strong className="text-sb-fg">NDPA 2023</strong>. Encryption keys remain solely
                  on our devices.
                </span>
              </label>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-md border border-sb-brandBorder bg-sb-brandSurface px-3.5 py-2.5 text-sm font-medium text-sb-brandText"
              >
                {notice}
              </div>
            )}

            <button type="submit" disabled={loading} className="sb-btn-primary w-full py-2.5">
              {loading ? (
                <>
                  <Spinner />
                  {mode === "login" ? "Signing in" : "Creating workspace"}
                </>
              ) : mode === "login" ? (
                "Sign in"
              ) : (
                "Create workspace"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-sb-bg text-sb-fg">
      <header className="border-b border-sb-border bg-sb-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandMark />
          </Link>
          <Link href="/" className="text-sm font-medium text-sb-fgLight hover:text-sb-fg">
            Back to home
          </Link>
        </div>
      </header>
      <Suspense
        fallback={
          <div
            className="mx-auto grid max-w-5xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-12"
            aria-label="Loading sign in form"
          >
            <Skeleton className="h-72 md:col-span-5" />
            <div className="sb-card space-y-4 p-8 md:col-span-7">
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
