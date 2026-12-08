import Link from "next/link";
import { ShieldCheck, Lock, HardDrive, RefreshCw, Check, ChevronRight } from "lucide-react";
import Navbar, { BrandMark } from "@/components/Navbar";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-vk-ink">
      <Navbar />

      <main className="mx-auto max-w-6xl space-y-16 px-4 pb-16 sm:px-6">
        <section className="relative -mx-4 overflow-hidden border-y border-emerald-200 bg-[#eaf7f0] px-4 py-14 text-vk-ink sm:-mx-6 sm:px-6 sm:py-16">
          <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="vk-pill-badge border border-emerald-800/20 bg-white text-vk-teal">
                VERIFIED ENDPOINT BACKUPS
              </span>
              <h1 className="mt-6 text-5xl font-semibold leading-tight sm:text-6xl">
                VaultKeep NG
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-vk-ink">
                Backups you can prove recover. Encrypted endpoint protection with automated
                SHA-256 restore checks for teams that cannot afford data loss.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/login?mode=signup" className="vk-btn-lime">
                  Create workspace <ChevronRight className="h-4 w-4" />
                </Link>
                <Link href="/login" className="vk-btn-outline">
                  Open console
                </Link>
              </div>
              <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 border-t border-vk-border pt-5 text-sm font-medium text-vk-ink">
                <span className="inline-flex items-center gap-2"><Lock className="h-4 w-4 text-vk-teal" /> Keys stay on your machines</span>
                <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-vk-teal" /> Restores hash-verified</span>
              </div>
            </div>

            <div className="vk-gloss-surface p-5 sm:p-6 lg:col-span-5" aria-label="VaultKeep verification status preview">
              <div className="flex items-center justify-between border-b border-vk-border pb-4">
                <span className="text-sm font-semibold text-vk-ink">Recovery health</span>
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-vk-teal">
                  <span className="h-2 w-2 rounded-full bg-[#3ecf8e]" /> All systems ready
                </span>
              </div>
              <div className="py-7">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-vk-muted">Verified snapshots</div>
                    <div className="mt-2 text-5xl font-semibold text-vk-ink">100%</div>
                  </div>
                  <ShieldCheck className="mb-1 h-10 w-10 text-[#68e0a7]" />
                </div>
                <div className="mt-6 h-2 overflow-hidden rounded-full bg-vk-sage">
                  <div className="h-full w-full rounded-full bg-[#3ecf8e]" />
                </div>
              </div>
              <div className="grid grid-cols-2 border-t border-vk-border pt-4 text-sm">
                <div className="border-r border-vk-border pr-4">
                  <div className="text-vk-muted">Copies monitored</div>
                  <div className="mt-1 font-semibold text-vk-ink">Local + cloud</div>
                </div>
                <div className="pl-4">
                  <div className="text-vk-muted">Last integrity check</div>
                  <div className="mt-1 font-semibold text-vk-ink">Passed</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Three Key Metrics Strip */}
        <section className="grid gap-8 py-2 text-center sm:grid-cols-3">
          <div>
            <div className="text-4xl font-bold tracking-tight text-vk-ink">100%</div>
            <div className="mt-1 text-xs text-vk-muted">SHA-256 restore verified</div>
          </div>
          <div>
            <div className="text-4xl font-bold tracking-tight text-vk-ink">3-2-1</div>
            <div className="mt-1 text-xs text-vk-muted">Local &amp; offsite encrypted copies</div>
          </div>
          <div>
            <div className="text-4xl font-bold tracking-tight text-vk-ink">&lt; 8 hrs</div>
            <div className="mt-1 text-xs text-vk-muted">Target recovery time (RTO)</div>
          </div>
        </section>

        {/* 3. Warm Stone Section: 3 Cards (White / Deep Teal / Soft Sage) */}
        <section id="features" className="rounded-hero bg-vk-stone px-6 py-14 sm:px-12">
          <div className="mx-auto max-w-xl text-center">
            <span className="vk-pill-badge border border-vk-border bg-white text-vk-muted">
              PLATFORM
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-vk-ink">
              Built for zero-trust recovery
            </h2>
            <p className="mt-2 text-sm text-vk-muted">
              Simple deployment for non-technical teams. Full cryptographic proof underneath.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {/* Card 1: White */}
            <div className="flex flex-col justify-between rounded-card bg-white p-7">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-vk-lime/30 text-vk-teal">
                  <HardDrive className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-bold text-vk-ink">Automated Backups</h3>
                <p className="mt-2 text-sm leading-relaxed text-vk-muted">
                  One-click agent encrypts files locally and pushes to USB and cloud storage.
                </p>
              </div>
              <Link
                href="/login?mode=signup"
                className="mt-6 inline-block text-xs font-semibold text-vk-ink underline underline-offset-4"
              >
                Protect a device
              </Link>
            </div>

            {/* Card 2: Integrity verification */}
            <div className="vk-panel flex flex-col justify-between bg-white p-7 text-vk-ink">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-vk-sage text-vk-teal">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-bold">SHA-256 Verification</h3>
                <p className="mt-2 text-sm leading-relaxed text-vk-muted">
                  Scheduled test restores re-hash files automatically to prove zero corruption.
                </p>
              </div>
              <Link
                href="/dashboard"
                className="mt-6 inline-block text-xs font-semibold text-vk-teal underline underline-offset-4"
              >
                View confidence score
              </Link>
            </div>

            {/* Card 3: Soft Sage */}
            <div className="flex flex-col justify-between rounded-card bg-vk-sage p-7 text-vk-ink">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-vk-teal/10 text-vk-teal">
                  <RefreshCw className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-bold">Instant Recovery</h3>
                <p className="mt-2 text-sm leading-relaxed text-vk-ink/75">
                  Restore clean snapshots after ransomware or migrate onto a replacement PC.
                </p>
              </div>
              <Link
                href="/login"
                className="mt-6 inline-block text-xs font-semibold text-vk-ink underline underline-offset-4"
              >
                Launch recovery
              </Link>
            </div>
          </div>
        </section>

        {/* 4. Two-Column Security Split */}
        <section id="security" className="grid items-center gap-10 px-2 md:grid-cols-2">
          <div>
            <span className="vk-pill-badge border border-vk-border bg-vk-stone text-vk-muted">
              SECURITY
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-vk-ink">
              Zero-knowledge encryption built in
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-vk-muted">
              Keys stay on your machine. Outbound-only connections mean zero open ports, and
              NDPA 2023 compliance is logged from day one.
            </p>
            <div className="mt-6">
              <Link href="/login?mode=signup" className="vk-btn-lime">
                Start protecting
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-center rounded-hero bg-vk-stone p-10">
            <svg viewBox="0 0 280 200" className="w-64" fill="none">
              <polygon points="140,70 230,115 140,160 50,115" fill="#0B4D54" />
              <polygon points="50,115 140,160 140,174 50,129" fill="#083B41" />
              <polygon points="230,115 140,160 140,174 230,129" fill="#12616A" />
              <ellipse cx="140" cy="112" rx="56" ry="26" fill="#C7E619" fillOpacity="0.45" />
              <path
                d="M140 34 L176 48 V86 C176 112 140 128 140 128 C140 128 104 112 104 86 V48 L140 34 Z"
                fill="#0B4D54"
              />
              <path
                d="M126 82 L136 92 L156 72"
                stroke="#C7E619"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </section>

        {/* 5. Two-Column Pricing Cards (Deep Teal + Soft Sage) */}
        <section id="plans" className="rounded-hero bg-vk-stone px-6 py-14 sm:px-12">
          <div className="mx-auto max-w-xl text-center">
            <span className="vk-pill-badge border border-vk-border bg-white text-vk-muted">
              PLANS
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-vk-ink">
              Choose your protection tier
            </h2>
            <p className="mt-2 text-sm text-vk-muted">
              Predictable monthly protection for Nigerian SMEs.
            </p>
          </div>

          <div className="mx-auto mt-10 grid max-w-3xl gap-6 md:grid-cols-2">
            {/* Self-Serve SaaS */}
            <div className="vk-panel flex flex-col justify-between bg-white p-8 text-vk-ink">
              <div>
                <div className="text-sm font-semibold text-vk-ink">Self-Serve Agent</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">₦45,000</span>
                  <span className="text-xs text-vk-muted">/ month</span>
                </div>
                <p className="mt-1 text-xs text-vk-muted">Up to 3 workstations</p>

                <ul className="mt-6 space-y-3 border-t border-vk-border pt-5 text-xs text-vk-ink">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> Client-side AES-256 encryption
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> Automated daily cloud snapshots
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> Weekly SHA-256 test restores
                  </li>
                </ul>
              </div>

              <Link
                href="/login?mode=signup"
                className="mt-7 inline-block text-xs font-semibold text-vk-teal underline underline-offset-4"
              >
                Start pilot
              </Link>
            </div>

            {/* Managed SME Package */}
            <div className="flex flex-col justify-between rounded-card bg-vk-sage p-8 text-vk-ink">
              <div>
                <div className="text-sm font-semibold">Managed SME Vault</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-bold">₦150,000</span>
                  <span className="text-xs text-vk-muted">/ month</span>
                </div>
                <p className="mt-1 text-xs text-vk-muted">5 endpoints + 1 local server</p>

                <ul className="mt-6 space-y-3 border-t border-vk-ink/10 pt-5 text-xs text-vk-ink/85">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> Local Copy A + immutable Copy B
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> Assisted onboarding &amp; recovery drills
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-vk-teal" /> NDPA 2023 compliance audit trail
                  </li>
                </ul>
              </div>

              <Link
                href="/login?mode=signup"
                className="mt-7 inline-block text-xs font-semibold text-vk-ink underline underline-offset-4"
              >
                Onboard business
              </Link>
            </div>
          </div>
        </section>

        {/* 6. Bottom CTA Banner */}
        <section className="rounded-hero bg-vk-stone px-6 py-14 text-center">
          <div className="mx-auto flex justify-center">
            <BrandMark />
          </div>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-vk-ink">
            Protect your records today
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-vk-muted">
            Deploy the agent in under two minutes and verify your first snapshot live.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/login?mode=signup" className="vk-btn-lime">
              Get started <ChevronRight className="h-4 w-4" />
            </Link>
            <Link href="/login" className="vk-btn-outline">
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-vk-border bg-white text-vk-ink">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 sm:flex-row">
          <BrandMark />
          <div className="flex items-center gap-2 text-xs text-vk-muted">
            <Lock className="h-3.5 w-3.5 text-vk-teal" />
            <span>Zero-Knowledge Backup &amp; SHA-256 Verification • NDPA 2023 Ready</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
