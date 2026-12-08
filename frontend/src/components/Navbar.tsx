"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface NavbarProps {
  orgName?: string | null;
  isAdmin?: boolean;
  loggedIn?: boolean;
}

export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="8" height="8" rx="2" fill={light ? "#C7E619" : "#0B4D54"} />
        <rect x="13" y="3" width="8" height="8" rx="2" fill={light ? "#FFFFFF" : "#12616A"} />
        <rect x="3" y="13" width="8" height="8" rx="2" fill={light ? "#FFFFFF" : "#12616A"} />
        <rect x="13" y="13" width="8" height="8" rx="2" fill={light ? "#C7E619" : "#0B4D54"} />
      </svg>
      <span className={`text-lg font-bold tracking-tight ${light ? "text-white" : "text-vk-ink"}`}>
        VaultKeep
      </span>
    </span>
  );
}

export default function Navbar({ orgName, isAdmin, loggedIn }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await supabase.auth.signOut();
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-vk-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <Link href="/">
          <BrandMark />
        </Link>

        {!loggedIn ? (
          <>
            <nav className="hidden items-center gap-8 text-sm text-vk-muted md:flex">
              <a href="#features" className="hover:text-vk-ink">
                Protection
              </a>
              <a href="#security" className="hover:text-vk-ink">
                Verification
              </a>
              <a href="#plans" className="hover:text-vk-ink">
                Plans
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              <Link href="/login" className="vk-btn-outline">
                Login
              </Link>
              <Link href="/login?mode=signup" className="vk-btn-lime">
                Get Started
              </Link>
            </div>
          </>
        ) : (
          <>
            <nav className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className={`rounded-pill px-4 py-1.5 text-sm font-medium transition-colors ${
                  pathname === "/dashboard"
                    ? "bg-vk-teal text-white"
                    : "text-vk-muted hover:text-vk-ink"
                }`}
              >
                Dashboard
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  className={`rounded-pill px-4 py-1.5 text-sm font-medium transition-colors ${
                    pathname === "/admin"
                      ? "bg-vk-teal text-white"
                      : "text-vk-muted hover:text-vk-ink"
                  }`}
                >
                  Admin
                </Link>
              )}
            </nav>

            <div className="flex items-center gap-3">
              {orgName && (
                <span className="hidden text-sm font-medium text-vk-muted sm:inline">
                  {orgName}
                </span>
              )}
              <button onClick={signOut} className="vk-btn-outline">
                Sign out
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
