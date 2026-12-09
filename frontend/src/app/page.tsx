import Link from "next/link";
import {
  ShieldCheck,
  Lock,
  HardDrive,
  RefreshCw,
  Check,
  ChevronRight,
  Terminal,
  Cloud,
  KeyRound,
  Activity,
  FileCheck2,
  ArrowUpRight,
} from "lucide-react";
import Navbar, { BrandMark } from "@/components/Navbar";

const pillars = [
  {
    icon: HardDrive,
    title: "Automated Endpoint Agent",
    desc: "Lightweight Go binary for Windows, macOS, and Linux. Polls outbound over HTTPS on configurable schedules without opening inbound firewall ports.",
    tag: "Cross-platform",
  },
  {
    icon: KeyRound,
    title: "Client-Side AES-256 Encryption",
    desc: "Generates a 24-byte random recovery key locally via crypto/rand. Plaintext files and encryption keys stay on your endpoint.",
    tag: "Client-side keys",
  },
  {
    icon: FileCheck2,
    title: "SHA-256 Restore Verification",
    desc: "Records a SHA-256 manifest on every backup and re-hashes restored files during verification and recovery runs to detect corruption.",
    tag: "Hash checked",
  },
  {
    icon: Cloud,
    title: "Backblaze B2 S3 Replication",
    desc: "Ships deduplicated encrypted Restic packs to per-device repositories on Backblaze B2 over S3-compatible HTTPS.",
    tag: "Offsite storage",
  },
  {
    icon: RefreshCw,
    title: "Local + Cloud Dual Copies",
    desc: "Write snapshots to both a local drive and Backblaze B2, and pick your protected folder and backup interval straight from the dashboard.",
    tag: "Dual destination",
  },
  {
    icon: Activity,
    title: "Live Fleet Console",
    desc: "Monitor endpoint heartbeats, browse folders remotely, trigger backup, verify, restore, or restart runs, and inspect NDPA 2023 audit logs.",
    tag: "Real-time console",
  },
];

const workflowSteps = [
  {
    step: "01",
    title: "Compute SHA-256 Manifest",
    desc: "Before data is uploaded, the agent walks your selected folder and records each file's SHA-256 digest into manifest.json.",
  },
  {
    step: "02",
    title: "Encrypt Locally with AES-256",
    desc: "Restic chunks, deduplicates, and encrypts files plus the manifest using your local recovery key (AES-256-CTR + Poly1305-AES).",
  },
  {
    step: "03",
    title: "Replicate to Local Drive & Backblaze B2",
    desc: "Encrypted blobs are pushed to your configured local drive (optional) and your Backblaze B2 S3 bucket namespace.",
  },
  {
    step: "04",
    title: "Verify & Restore Hash-for-Hash",
    desc: "On-demand Verify and Restore runs pull the snapshot, run restic check (--read-data-subset=5%), and compare every file's SHA-256 digest against manifest.json.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-sb-bg text-sb-fg">
      <Navbar />

      <main>
        {/* 1. Hero Section: Supabase Light Grid + Soft Emerald Wash */}
        <section className="relative overflow-hidden border-b border-sb-border bg-sb-bg">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 sb-grid-bg [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_82%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(62,207,142,0.16),transparent_68%)] blur-2xl"
          />

          <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <Link href="#workflow" className="sb-badge group border-sb-brandBorder bg-sb-brandSurface text-sb-brandText hover:border-sb-brand">
                <span className="h-2 w-2 rounded-full bg-sb-brand" />
                <span>Encrypted Backups &amp; Backblaze B2 Storage</span>
                <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>

              <h1 className="mt-7 text-4xl font-semibold tracking-[-0.03em] text-sb-fg sm:text-6xl sm:leading-[1.08]">
                Encrypted backups with
                <span className="block text-sb-brandText">SHA-256 restore checks</span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-sb-fgLight sm:text-lg">
                VaultKeep NG encrypts endpoint folders locally with AES-256, replicates snapshots to
                local drives and Backblaze B2 on your chosen schedule, and verifies restores against
                recorded SHA-256 manifests.
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                <Link href="/login?mode=signup" className="sb-btn-primary px-5 py-2.5">
                  Start protecting <ChevronRight className="h-4 w-4" />
                </Link>
                <Link href="/login" className="sb-btn-secondary px-5 py-2.5">
                  Open console
                </Link>
              </div>
            </div>

            {/* Supabase-style Split Preview Window */}
            <div
              className="sb-card-elevated mx-auto mt-14 max-w-5xl overflow-hidden"
              aria-label="VaultKeep verification workflow preview"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sb-border bg-sb-bgAlt px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sb-borderStrong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-sb-borderStrong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-sb-borderStrong" />
                  <span className="ml-2 inline-flex items-center gap-1.5 font-mono text-xs text-sb-fgLight">
                    <Terminal className="h-3.5 w-3.5 text-sb-brandText" />
                    vaultkeep-agent: verify --snapshot vk-1765238400
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-sb-brandBorder bg-sb-brandSurface px-2.5 py-0.5 font-mono text-xs font-semibold text-sb-brandText">
                  <span className="h-1.5 w-1.5 rounded-full bg-sb-brand" />
                  SHA-256 VERIFIED
                </span>
              </div>

              <div className="grid lg:grid-cols-12">
                <div className="border-b border-sb-border bg-[#171717] p-5 font-mono text-xs leading-6 text-[#d4d4d4] sm:p-6 lg:col-span-7 lg:border-b-0 lg:border-r">
                  <div className="text-[#898989]">$ restic -r s3:https://s3.us-west-004.backblazeb2.com/vaultkeep/8f2a...</div>
                  <div className="mt-2">
                    <span className="text-[#3ecf8e]">→</span> Restoring encrypted snapshot{" "}
                    <span className="text-white">vk-1765238400</span> into temp sandbox
                  </div>
                  <div>
                    <span className="text-[#3ecf8e]">→</span> Decrypting with local key{" "}
                    <span className="text-[#a1a1aa]">[AES-256-CTR + Poly1305]</span>
                  </div>
                  <div>
                    <span className="text-[#3ecf8e]">→</span> Running{" "}
                    <span className="text-white">restic check --read-data-subset=5%</span>
                  </div>
                  <div>
                    <span className="text-[#3ecf8e]">→</span> Comparing{" "}
                    <span className="text-white">manifest.json</span> SHA-256 digests
                  </div>
                  <div className="mt-3 rounded-md border border-[#3ecf8e]/35 bg-[#0b291d] px-3 py-2 text-[#3ecf8e]">
                    ✓ Sample output: cloud: 1,482 of 1,482 match SHA-256
                  </div>
                </div>

                <div className="flex flex-col justify-between bg-sb-surface100 p-5 sm:p-6 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-sb-fgMuted">
                        Verification Check
                      </span>
                      <ShieldCheck className="h-5 w-5 text-sb-brandText" />
                    </div>
                    <div className="mt-3 flex items-baseline gap-2.5">
                      <span className="text-3xl font-semibold tracking-tight text-sb-fg">SHA-256</span>
                      <span className="text-xs font-semibold text-sb-brandText">Per-file manifest</span>
                    </div>
                    <p className="mt-3 text-sm text-sb-fgLight">
                      Every backup hashes all files before encryption and re-checks them on test
                      restores.
                    </p>
                  </div>

                  <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-sb-border pt-5 text-xs">
                    <div>
                      <dt className="text-sb-fgMuted">Copy A (Optional)</dt>
                      <dd className="mt-1 font-mono font-medium text-sb-fg">Local Drive</dd>
                    </div>
                    <div>
                      <dt className="text-sb-fgMuted">Copy B (Cloud)</dt>
                      <dd className="mt-1 font-mono font-medium text-sb-fg">Backblaze B2 S3</dd>
                    </div>
                    <div>
                      <dt className="text-sb-fgMuted">Key Custody</dt>
                      <dd className="mt-1 font-medium text-sb-fg">Endpoint only</dd>
                    </div>
                    <div>
                      <dt className="text-sb-fgMuted">Audit Trail</dt>
                      <dd className="mt-1 font-medium text-sb-fg">Metadata logged</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Capabilities Strip (matches actual codebase features) */}
        <section className="border-b border-sb-border bg-sb-bgAlt">
          <div className="mx-auto grid max-w-6xl divide-y divide-sb-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            <div className="px-6 py-8">
              <div className="text-3xl font-semibold tracking-tight text-sb-fg">SHA-256</div>
              <div className="mt-1.5 text-sm text-sb-fgLight">File-level manifest checks on restore</div>
            </div>
            <div className="px-6 py-8">
              <div className="text-3xl font-semibold tracking-tight text-sb-fg">AES-256</div>
              <div className="mt-1.5 text-sm text-sb-fgLight">Client-side encryption via Restic</div>
            </div>
            <div className="px-6 py-8">
              <div className="text-3xl font-semibold tracking-tight text-sb-fg">Local + B2</div>
              <div className="mt-1.5 text-sm text-sb-fgLight">Optional local drive + Backblaze B2</div>
            </div>
            <div className="px-6 py-8">
              <div className="text-3xl font-semibold tracking-tight text-sb-fg">Flexible</div>
              <div className="mt-1.5 text-sm text-sb-fgLight">Hourly, daily, weekly, or manual schedules</div>
            </div>
          </div>
        </section>

        {/* 3. Core Platform Pillars Bento Grid */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
          <div className="max-w-2xl">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-sb-brandText">
              Platform Architecture
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-sb-fg sm:text-4xl">
              Practical endpoint backup and recovery tools
            </h2>
            <p className="mt-4 text-base leading-relaxed text-sb-fgLight">
              Built for teams that want straightforward enrollment, remote folder selection, and
              verifiable restores without complex server setup.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="sb-card-interactive flex flex-col justify-between p-6">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-mono text-xs font-medium text-sb-fgMuted">{item.tag}</span>
                    </div>
                    <h3 className="mt-5 text-lg font-semibold tracking-tight text-sb-fg">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-sb-fgLight">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Cryptographic Verification & Storage Workflow */}
        <section id="workflow" className="border-y border-sb-border bg-sb-bgAlt">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-sb-brandText">
                Verification Pipeline
              </span>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-sb-fg sm:text-4xl">
                Files are hashed before encryption and re-checked on restore
              </h2>
              <p className="mt-4 text-base leading-relaxed text-sb-fgLight">
                Instead of assuming backups are intact, VaultKeep lets you run SHA-256 verification
                checks against your stored snapshots at any time.
              </p>

              <div className="mt-8 space-y-5">
                {workflowSteps.map((s) => (
                  <div key={s.step} className="flex gap-4">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sb-brandBorder bg-sb-brandSurface font-mono text-xs font-semibold text-sb-brandText">
                      {s.step}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-sb-fg">{s.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-sb-fgLight">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="sb-card-elevated overflow-hidden">
                <div className="flex items-center justify-between border-b border-sb-border bg-sb-bgAlt px-4 py-2.5">
                  <span className="font-mono text-xs text-sb-fgLight">
                    manifest.json &amp; Backblaze B2 Target
                  </span>
                  <span className="rounded-pill border border-sb-brandBorder bg-sb-brandSurface px-2 py-0.5 font-mono text-xs font-semibold text-sb-brandText">
                    SHA-256
                  </span>
                </div>
                <pre className="overflow-x-auto bg-[#171717] p-5 font-mono text-xs leading-6 text-[#e5e7eb]">
{`{
  "Folder": "C:\\\\ClinicRecords",
  "Files": {
    "patients/2026-ledger.xlsx": "e3b0c44298fc1c149afbf4c8996fb924...",
    "payroll/nov-2026.pdf":      "8f434346648f6b96df89dda901c5176b...",
    "invoices/q4-receipts.zip":  "2c26b46b68ffc68ff99b453c1d304134..."
  }
}`}
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Client-Side Encryption Design (honest security posture, no absolute guarantees) */}
        <section id="security" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
          <div className="sb-card-elevated grid items-center gap-10 p-8 sm:p-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="sb-badge border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
                <Lock className="h-3.5 w-3.5" />
                Client-Side Key Custody
              </span>
              <h2 className="mt-4 text-3xl font-semibold tracking-[-0.025em] text-sb-fg sm:text-4xl">
                Recovery keys stay on your machines
              </h2>
              <p className="mt-4 text-base leading-relaxed text-sb-fgLight">
                Encryption keys are generated on your endpoint and never transmitted to VaultKeep
                servers. Keep a printed or offline copy of your recovery key: no software system can
                guarantee absolute security if an endpoint itself is compromised or a recovery key is
                lost.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/login?mode=signup" className="sb-btn-primary px-5 py-2.5">
                  Create workspace <ChevronRight className="h-4 w-4" />
                </Link>
                <Link href="/dashboard" className="sb-btn-secondary px-5 py-2.5">
                  View dashboard
                </Link>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
              {[
                { label: "Key Custody", value: "Generated on endpoint" },
                { label: "Network Model", value: "Outbound HTTPS polling" },
                { label: "Enrollment Codes", value: "Single-use, 30m expiry" },
                { label: "Audit Log", value: "NDPA 2023 metadata" },
              ].map((stat) => (
                <div key={stat.label} className="sb-card bg-sb-bgAlt p-4">
                  <div className="text-xs text-sb-fgMuted">{stat.label}</div>
                  <div className="mt-1.5 text-sm font-semibold text-sb-fg">{stat.value}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Pricing Tiers */}
        <section id="plans" className="border-t border-sb-border bg-sb-bgAlt">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
            <div className="mx-auto max-w-xl text-center">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-sb-brandText">
                Deployment Options
              </span>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-sb-fg sm:text-4xl">
                Choose how you run VaultKeep
              </h2>
              <p className="mt-3 text-base text-sb-fgLight">
                Self-serve workspace deployment or managed onboarding for small teams.
              </p>
            </div>

            <div className="mx-auto mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
              <div className="sb-card flex flex-col justify-between p-8">
                <div>
                  <div className="text-sm font-semibold text-sb-fg">Self-Serve Agent</div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight text-sb-fg">₦45,000</span>
                    <span className="text-sm text-sb-fgMuted">/ month</span>
                  </div>
                  <p className="mt-1.5 text-sm text-sb-fgLight">Up to 3 workstations</p>

                  <ul className="mt-7 space-y-3 border-t border-sb-border pt-6 text-sm text-sb-fgLight">
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> Client-side AES-256 encryption
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> Configurable Backblaze B2 schedule
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> On-demand SHA-256 restore checks
                    </li>
                  </ul>
                </div>

                <Link href="/login?mode=signup" className="sb-btn-secondary mt-8 w-full py-2.5">
                  Start pilot <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-lg border border-sb-brand bg-sb-surface100 p-8 shadow-sb-glow">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-sb-fg">Managed SME Vault</span>
                    <span className="rounded-pill border border-sb-brandBorder bg-sb-brandSurface px-2.5 py-0.5 text-xs font-semibold text-sb-brandText">
                      Recommended
                    </span>
                  </div>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-4xl font-semibold tracking-tight text-sb-fg">₦150,000</span>
                    <span className="text-sm text-sb-fgMuted">/ month</span>
                  </div>
                  <p className="mt-1.5 text-sm text-sb-fgLight">5 endpoints + 1 local server</p>

                  <ul className="mt-7 space-y-3 border-t border-sb-border pt-6 text-sm text-sb-fgLight">
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> Local drive + Backblaze B2 copies
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> Remote folder picker &amp; fleet controls
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 shrink-0 text-sb-brandText" /> NDPA 2023 metadata audit trail
                    </li>
                  </ul>
                </div>

                <Link href="/login?mode=signup" className="sb-btn-primary mt-8 w-full py-2.5">
                  Onboard business <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Bottom Final CTA */}
        <section className="border-t border-sb-border bg-sb-bg">
          <div className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6">
            <h2 className="text-3xl font-semibold tracking-[-0.025em] text-sb-fg sm:text-4xl">
              Set up your endpoint backup workspace
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-base text-sb-fgLight">
              Enroll your computer, choose your protected folder and backup schedule, and test your
              Backblaze B2 connection directly from the dashboard.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/login?mode=signup" className="sb-btn-primary px-5 py-2.5">
                Start protecting <ChevronRight className="h-4 w-4" />
              </Link>
              <Link href="/login" className="sb-btn-secondary px-5 py-2.5">
                Sign in to console
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-sb-border bg-sb-bgAlt text-sb-fgLight">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <BrandMark />
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-sb-fgMuted">
            <span className="inline-flex items-center gap-2 font-medium text-sb-fg">
              <span className="h-2 w-2 rounded-full bg-sb-brand" />
              VaultKeep NG
            </span>
            <span>Client-Side AES-256 • SHA-256 Manifest Checks • Backblaze B2</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
