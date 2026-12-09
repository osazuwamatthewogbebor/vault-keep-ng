"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Shield, Settings } from "lucide-react";
import { supabase } from "@/lib/supabase";
import ProfileModal from "@/components/ProfileModal";

interface NavbarProps {
  orgName?: string | null;
  isAdmin?: boolean;
  loggedIn?: boolean;
  onProfileUpdated?: (org: string) => void;
}

export function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex h-7 w-7 items-center justify-center rounded-md border border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
        <Shield className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="text-base font-semibold tracking-tight text-sb-fg">
        VaultKeep<span className="text-sb-brandText">.ng</span>
      </span>
    </span>
  );
}

export default function Navbar({ orgName, isAdmin, loggedIn, onProfileUpdated }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sessionLoggedIn, setSessionLoggedIn] = useState(Boolean(loggedIn));
  const [sessionOrg, setSessionOrg] = useState<string | null>(orgName ?? null);
  const [sessionAdmin, setSessionAdmin] = useState(Boolean(isAdmin));
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    if (loggedIn !== undefined) {
      setSessionLoggedIn(loggedIn);
      setSessionOrg(orgName ?? null);
      setSessionAdmin(Boolean(isAdmin));
      return;
    }

    let active = true;
    async function syncSession(userId: string | null) {
      if (!active) return;
      if (!userId) {
        setSessionLoggedIn(false);
        setSessionOrg(null);
        setSessionAdmin(false);
        return;
      }
      setSessionLoggedIn(true);
      const { data } = await supabase
        .from("profiles")
        .select("org, admin")
        .eq("id", userId)
        .single();
      if (!active) return;
      if (data) {
        setSessionOrg(data.org ?? null);
        setSessionAdmin(Boolean(data.admin));
      }
    }

    supabase.auth.getSession().then(({ data }) => {
      syncSession(data.session?.user?.id ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSession(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loggedIn, orgName, isAdmin]);

  const effectiveLoggedIn = loggedIn ?? sessionLoggedIn;
  const effectiveOrg = sessionOrg ?? orgName ?? null;
  const effectiveAdmin = isAdmin ?? sessionAdmin;
  const isHome = pathname === "/";

  async function signOut() {
    await supabase.auth.signOut();
    setSessionLoggedIn(false);
    setSessionOrg(null);
    setSessionAdmin(false);
    router.push("/");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-sb-border bg-sb-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="rounded-md py-1">
            <BrandMark />
          </Link>

          {isHome ? (
            <>
              <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm font-medium text-sb-fgLight md:flex">
                <a href="#features" className="transition-colors hover:text-sb-fg">
                  Features
                </a>
                <a href="#workflow" className="transition-colors hover:text-sb-fg">
                  Verification
                </a>
                <a href="#security" className="transition-colors hover:text-sb-fg">
                  Security
                </a>
                <a href="#plans" className="transition-colors hover:text-sb-fg">
                  Pricing
                </a>
              </nav>

              {effectiveLoggedIn ? (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setProfileOpen(true)}
                    className="hidden items-center gap-1.5 rounded-pill border border-sb-border bg-sb-bgAlt px-3 py-1.5 text-sm font-medium text-sb-fgLight hover:border-sb-borderStrong hover:text-sb-fg lg:inline-flex"
                    title="Profile settings"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    {effectiveOrg || "Profile"}
                  </button>
                  {effectiveAdmin && (
                    <Link href="/admin" className="sb-btn-secondary px-3.5 py-2 text-sm">
                      Admin
                    </Link>
                  )}
                  <Link href="/dashboard" className="sb-btn-primary px-4 py-2 text-sm">
                    Dashboard
                  </Link>
                  <button onClick={signOut} className="sb-btn-secondary px-3.5 py-2 text-sm">
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2.5">
                  <Link href="/login" className="sb-btn-secondary px-4 py-2 text-sm">
                    Sign in
                  </Link>
                  <Link href="/login?mode=signup" className="sb-btn-primary px-4 py-2 text-sm">
                    Start protecting
                  </Link>
                </div>
              )}
            </>
          ) : !effectiveLoggedIn ? (
            <div className="flex items-center gap-2.5">
              <Link href="/login" className="sb-btn-secondary px-4 py-2 text-sm">
                Sign in
              </Link>
              <Link href="/login?mode=signup" className="sb-btn-primary px-4 py-2 text-sm">
                Start protecting
              </Link>
            </div>
          ) : (
            <>
              <nav aria-label="Workspace navigation" className="flex items-center gap-1.5">
                <Link
                  href="/dashboard"
                  className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    pathname === "/dashboard"
                      ? "border border-sb-borderStrong bg-sb-surface200 text-sb-fg"
                      : "text-sb-fgLight hover:bg-sb-surface200/60 hover:text-sb-fg"
                  }`}
                >
                  Dashboard
                </Link>
                {effectiveAdmin && (
                  <Link
                    href="/admin"
                    className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                      pathname === "/admin"
                        ? "border border-sb-borderStrong bg-sb-surface200 text-sb-fg"
                        : "text-sb-fgLight hover:bg-sb-surface200/60 hover:text-sb-fg"
                    }`}
                  >
                    Admin
                  </Link>
                )}
              </nav>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-pill border border-sb-border bg-sb-bgAlt px-3 py-1.5 text-sm font-medium text-sb-fgLight transition-colors hover:border-sb-borderStrong hover:text-sb-fg"
                  title="Profile settings"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{effectiveOrg || "Profile"}</span>
                </button>
                <button onClick={signOut} className="sb-btn-secondary px-4 py-2 text-sm">
                  Sign out
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialOrg={effectiveOrg}
        onUpdated={(org) => {
          setSessionOrg(org);
          onProfileUpdated?.(org);
        }}
      />
    </>
  );
}
